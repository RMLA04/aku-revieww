import { db } from "@/lib/db";
import {
  programs,
  reviewCycles,
  workflowStages,
  artifacts,
  emailEvents,
  milestones,
  users,
  cycleRoleAssignments,
  milestoneFeedback,
  stageNotes,
  scheduledEmails,
  notifications,
  milestoneSubtasks,
} from "@/lib/db/schema";
import { and, eq, asc, desc, inArray } from "drizzle-orm";
import { resolveReminderRecipients } from "@/lib/reminders/recipients";
import { MILESTONE_TEAM_OVERVIEW_EMAILS } from "@/lib/db/seed-data";

export async function getVisiblePrograms(role: string, region: string | null) {
  const all = await db.select().from(programs).orderBy(asc(programs.name));
  if (role === "ADMIN") return all;
  if (role === "QAA_REGIONAL" && region) {
    return all.filter((p) => p.region === region);
  }
  return all;
}

/**
 * Every programme, for anyone — per explicit instruction (2026-08-19):
 * browsing the full list is open to all users; only *managing* a
 * programme (editing responsible people, advancing stages, etc.) stays
 * region-scoped via canManageProgram. Do NOT use this for dashboard
 * "your work" computations (pending actions, overdue, etc.) — those must
 * stay scoped via getVisiblePrograms, which regular users explicitly
 * wanted kept personal.
 */
export async function getAllProgramsForBrowsing() {
  return db.select().from(programs).orderBy(asc(programs.name));
}

/**
 * The TRUE global count across all 50 real programmes, regardless of the
 * viewer's own region — per explicit instruction (2026-08-21), the
 * dashboard should show this alongside (not instead of) each user's
 * personalized, region-scoped portfolio stats.
 */
export async function getGlobalProgramBreakdown() {
  const allPrograms = await db.select().from(programs);
  const allCycles = await db.select().from(reviewCycles);

  const byRegion = { PK: 0, EA: 0, UK: 0 } as Record<string, number>;
  for (const p of allPrograms) {
    byRegion[p.region] = (byRegion[p.region] ?? 0) + 1;
  }

  // "Active"/"completed" describes each programme's most current cycle,
  // not literally every historical cycle on record.
  let activeCount = 0;
  let completedCount = 0;
  for (const p of allPrograms) {
    const cyclesForProgram = allCycles.filter((c) => c.programId === p.id);
    const current =
      cyclesForProgram.find((c) => c.status === "active") ??
      [...cyclesForProgram].sort((a, b) => b.cycleNumber - a.cycleNumber)[0];
    if (current?.status === "active") activeCount++;
    if (current?.status === "completed") completedCount++;
  }

  return { total: allPrograms.length, byRegion, active: activeCount, completed: completedCount };
}

/**
 * Programme table data for the Programmes page: current Programme
 * Director / Dean (from the most recent role assignment on the
 * programme's active — or most recent — cycle), and that cycle's status,
 * for the "completed/active" filter.
 */
export async function getProgramsTableData() {
  const allPrograms = await db.select().from(programs).orderBy(asc(programs.name));
  const allCycles = await db.select().from(reviewCycles);
  const allAssignments = await db.select().from(cycleRoleAssignments);
  const allUsers = await db.select().from(users);

  function latestFor(cycleId: string, role: string) {
    const matches = allAssignments
      .filter((a) => a.reviewCycleId === cycleId && a.role === role)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const latest = matches[0];
    if (!latest) return null;
    if (latest.userId) return allUsers.find((u) => u.id === latest.userId)?.name ?? null;
    return latest.externalName;
  }

  return allPrograms.map((p) => {
    const cyclesForProgram = allCycles.filter((c) => c.programId === p.id);
    const activeCycle =
      cyclesForProgram.find((c) => c.status === "active") ??
      [...cyclesForProgram].sort((a, b) => b.cycleNumber - a.cycleNumber)[0];

    return {
      ...p,
      activeCycleId: activeCycle?.id ?? null,
      activeCycleStatus: activeCycle?.status ?? null,
      programDirector: activeCycle ? latestFor(activeCycle.id, "PROGRAMME_DIRECTOR") : null,
      dean: activeCycle ? latestFor(activeCycle.id, "DEAN_OR_ENTITY_HEAD") : null,
    };
  });
}

export async function getProgramWithActiveCycle(programId: string, requestedCycleNumber?: number) {
  const [program] = await db
    .select()
    .from(programs)
    .where(eq(programs.id, programId))
    .limit(1);

  if (!program) return null;

  const allCyclesForProgram = await db
    .select()
    .from(reviewCycles)
    .where(eq(reviewCycles.programId, programId))
    .orderBy(asc(reviewCycles.cycleNumber));

  // Which cycle to actually display: an explicitly requested one (via the
  // Cycle 1 / Cycle 2 tabs), else the active cycle, else the most recent.
  let cycle = requestedCycleNumber
    ? allCyclesForProgram.find((c) => c.cycleNumber === requestedCycleNumber)
    : undefined;
  if (!cycle) {
    cycle = allCyclesForProgram.find((c) => c.status === "active") ?? allCyclesForProgram[allCyclesForProgram.length - 1];
  }

  if (!cycle) return { program, cycle: null, stages: [], artifacts: [], emails: [], allCycles: allCyclesForProgram };

  const stages = await db
    .select()
    .from(workflowStages)
    .where(eq(workflowStages.reviewCycleId, cycle.id))
    .orderBy(asc(workflowStages.sequenceNumber));

  const cycleArtifacts = await db
    .select()
    .from(artifacts)
    .where(eq(artifacts.reviewCycleId, cycle.id))
    .orderBy(desc(artifacts.createdAt));

  const emails = await db
    .select()
    .from(emailEvents)
    .where(eq(emailEvents.reviewCycleId, cycle.id))
    .orderBy(desc(emailEvents.createdAt));

  const roleAssignmentRows = await db
    .select()
    .from(cycleRoleAssignments)
    .where(eq(cycleRoleAssignments.reviewCycleId, cycle.id))
    .orderBy(desc(cycleRoleAssignments.createdAt));

  const stageIds = stages.map((s) => s.id);
  const cycleStageNotes = stageIds.length ? await db.select().from(stageNotes) : [];
  const relevantNotes = cycleStageNotes.filter((n) => stageIds.includes(n.workflowStageId));
  const notesUsers = await db.select().from(users);
  const notesWithAuthor = relevantNotes.map((n) => ({
    ...n,
    authorName: notesUsers.find((u) => u.id === n.authorUserId)?.name ?? "Unknown",
  }));

  const scheduledEmailRows = await db
    .select()
    .from(scheduledEmails)
    .where(eq(scheduledEmails.reviewCycleId, cycle.id))
    .orderBy(desc(scheduledEmails.scheduledForUtc));

  return {
    program,
    cycle,
    stages,
    artifacts: cycleArtifacts,
    emails,
    roleAssignments: roleAssignmentRows,
    stageNotes: notesWithAuthor,
    scheduledEmails: scheduledEmailRows,
    allCycles: allCyclesForProgram,
  };
}

export { resolveCurrentAssignment } from "@/lib/utils/assignments";

const OWNER_LABELS: Record<string, string> = {
  DEAN_OR_ENTITY_HEAD: "Dean / Entity Head",
  PROGRAMME_DIRECTOR: "Programme Director",
  SAR_CHAIR: "SAR Chair",
  SA_GROUP_MEMBER: "Self-Assessment Group",
  QARC_MEMBER: "QARC",
  EXTERNAL_REVIEWER: "External Peer Reviewer",
  REVIEW_TEAM_CHAIR: "Review Team Chair",
  QAI_TEAM: "QAI Team (Farah Naz / Angelus)",
  PROVOST: "Provost",
};

/**
 * The operational command-center data behind the dashboard. Every number
 * here is computed from real rows — nothing is hardcoded or fabricated.
 * "Overdue" is derived (dueAt < now AND not completed), never a manually
 * set label, per the requirement that delay status must always be
 * traceable to an actual deadline comparison.
 *
 * `upcomingWindowDays` is configurable (not hardcoded to 7/14) — callers
 * can pass whatever window makes sense; the dashboard page below defaults
 * to 14 but this is a parameter, not a constant baked into the query.
 */
export async function getCommandCenterData(
  role: string,
  region: string | null,
  upcomingWindowDays: number = 14,
  currentUserId: string | null = null
) {
  const visiblePrograms = await getVisiblePrograms(role, region);
  const programIds = visiblePrograms.map((p) => p.id);
  const programById = new Map(visiblePrograms.map((p) => [p.id, p]));

  if (programIds.length === 0) {
    return {
      overdue: [],
      upcoming: [],
      pendingActions: [],
      activeCycles: [],
      bottlenecks: [],
      portfolio: {
        totalPrograms: 0,
        activeCycles: 0,
        pendingActions: 0,
        upcoming: 0,
        overdue: 0,
        completedCycles: 0,
      },
    };
  }

  const allCycles = await db.select().from(reviewCycles);
  const relevantCycles = allCycles.filter((c) => programIds.includes(c.programId));
  const cycleById = new Map(relevantCycles.map((c) => [c.id, c]));
  const relevantCycleIds = relevantCycles.map((c) => c.id);

  const allStages = await db.select().from(workflowStages);
  const relevantStages = allStages.filter((s) => relevantCycleIds.includes(s.reviewCycleId));

  // Loaded once, upfront, so every row (not just the personalized-filter
  // pass below) can resolve and display who's actually responsible —
  // this is what lets admins see "who is doing what" at a glance.
  const allAssignmentsForResolution = await db
    .select()
    .from(cycleRoleAssignments)
    .where(inArray(cycleRoleAssignments.reviewCycleId, relevantCycleIds));
  const allUsersForResolution = await db.select().from(users);

  function resolveResponsible(cycleId: string, ownerRole: string | null, region: string) {
    if (!ownerRole) return { name: null as string | null, email: null as string | null };
    const matches = allAssignmentsForResolution
      .filter((a) => a.reviewCycleId === cycleId && a.role === ownerRole)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const latest = matches[0];

    if (latest?.userId) {
      const u = allUsersForResolution.find((u) => u.id === latest.userId);
      return { name: u?.name ?? null, email: u?.email ?? null };
    }
    if (latest?.externalName) {
      return { name: latest.externalName, email: latest.externalEmail };
    }
    const standIn = resolveReminderRecipients(region);
    return { name: null, email: standIn.to[0] ?? null };
  }

  const now = new Date();
  const windowEnd = new Date(now.getTime() + upcomingWindowDays * 24 * 60 * 60 * 1000);

  function toRow(stage: (typeof relevantStages)[number]) {
    const cycle = cycleById.get(stage.reviewCycleId)!;
    const program = programById.get(cycle.programId)!;
    const daysUntilDue = stage.dueAt
      ? Math.ceil((new Date(stage.dueAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      : null;
    return {
      stageId: stage.id,
      programId: program.id,
      programName: program.name,
      entityShortCode: program.entityShortCode,
      region: program.region,
      stageTitle: stage.title,
      sequenceNumber: stage.sequenceNumber,
      ownerRole: stage.ownerRole,
      ownerLabel: stage.ownerRole ? OWNER_LABELS[stage.ownerRole] ?? stage.ownerRole : null,
      responsibleName: resolveResponsible(cycle.id, stage.ownerRole, program.region).name,
      responsibleEmail: resolveResponsible(cycle.id, stage.ownerRole, program.region).email,
      dueAt: stage.dueAt,
      daysUntilDue,
      status: stage.status,
      reviewCycleId: cycle.id,
    };
  }

  const cycleById2 = new Map(relevantCycles.map((c) => [c.id, c]));

  // A stage only counts toward overdue/pending/upcoming if: its cycle is
  // still active (a completed cycle's stray old target dates aren't
  // "overdue," they're just history), the stage has actually been reached
  // (sequenceNumber <= the cycle's current position — a not-yet-reached
  // future stage with a stale historical target date isn't a real
  // deadline yet), and it hasn't been manually dismissed.
  function isOperationallyRelevant(s: (typeof relevantStages)[number]) {
    const c = cycleById2.get(s.reviewCycleId);
    if (!c || c.status !== "active") return false;
    if (s.sequenceNumber > c.currentStageSequence) return false;
    if (s.overdueDismissedAt) return false;
    return true;
  }

  const overdue = relevantStages
    .filter((s) => s.status !== "completed" && s.dueAt && new Date(s.dueAt) < now && isOperationallyRelevant(s))
    .map(toRow)
    .sort((a, b) => (a.daysUntilDue ?? 0) - (b.daysUntilDue ?? 0)); // most overdue first

  const upcoming = relevantStages
    .filter(
      (s) =>
        s.status !== "completed" &&
        s.dueAt &&
        new Date(s.dueAt) >= now &&
        new Date(s.dueAt) <= windowEnd &&
        isOperationallyRelevant(s)
    )
    .map(toRow)
    .sort((a, b) => (a.daysUntilDue ?? 0) - (b.daysUntilDue ?? 0));

  // "Pending actions" = the current (in_progress) stage of every active
  // cycle in scope — this is what the logged-in operator (admin or
  // regional QAA) needs to move forward next, not a per-person assignment
  // (the app's users operate the workflow on behalf of deans/SAR
  // chairs/etc., who are not themselves system users — see cycleRoleAssignments
  // for named external stakeholders once those are populated).
  const pendingActions = relevantStages.filter((s) => s.status === "in_progress").map(toRow);

  // Personalize: regular users only see pending actions actually
  // resolved to them (an explicit assignment, or being the regional
  // stand-in contact); admins/QAI_NET_DIRECTOR see everyone's, since they
  // need the full operational picture.
  let scopedPendingActions = pendingActions;
  if (!canViewAllMilestones(role) && currentUserId) {
    const [currentUser] = await db.select().from(users).where(eq(users.id, currentUserId)).limit(1);
    const currentUserEmail = currentUser?.email;

    if (currentUserEmail) {
      // Reuse the same resolver used to populate responsibleEmail on every
      // row above — one source of truth for "who does this resolve to."
      scopedPendingActions = pendingActions.filter((p) => p.responsibleEmail === currentUserEmail);
    }
  }

  const activeCycles = relevantCycles
    .filter((c) => c.status === "active")
    .map((cycle) => {
      const program = programById.get(cycle.programId)!;
      const stages = relevantStages.filter((s) => s.reviewCycleId === cycle.id);
      const completedCount = stages.filter((s) => s.status === "completed").length;
      const current = stages.find((s) => s.status === "in_progress");
      return {
        cycleId: cycle.id,
        programId: program.id,
        programName: program.name,
        entityShortCode: program.entityShortCode,
        region: program.region,
        totalStages: stages.length,
        completedStages: completedCount,
        currentStageTitle: current?.title ?? null,
        currentStageOwner: current?.ownerRole ? OWNER_LABELS[current.ownerRole] ?? current.ownerRole : null,
        currentStageDueAt: current?.dueAt ?? null,
      };
    });

  return {
    overdue,
    upcoming,
    pendingActions: scopedPendingActions,
    activeCycles,
    bottlenecks: computeBottlenecks(scopedPendingActions, overdue),
    portfolio: {
      totalPrograms: visiblePrograms.length,
      activeCycles: relevantCycles.filter((c) => c.status === "active").length,
      pendingActions: scopedPendingActions.length,
      upcoming: upcoming.length,
      overdue: overdue.length,
      completedCycles: relevantCycles.filter((c) => c.status === "completed").length,
    },
  };
}

/**
 * Surfaces where multiple programmes are stuck on the same thing — only
 * reported when it's actually true of 2+ programmes, never invented.
 */
function computeBottlenecks(
  pendingActions: { stageTitle: string }[],
  overdue: { ownerLabel: string | null }[]
) {
  const bottlenecks: string[] = [];

  const byStageTitle = new Map<string, number>();
  for (const p of pendingActions) {
    byStageTitle.set(p.stageTitle, (byStageTitle.get(p.stageTitle) ?? 0) + 1);
  }
  for (const [title, count] of byStageTitle) {
    if (count > 1) bottlenecks.push(`${count} programmes waiting on: ${title}`);
  }

  const byOwner = new Map<string, number>();
  for (const o of overdue) {
    if (!o.ownerLabel) continue;
    byOwner.set(o.ownerLabel, (byOwner.get(o.ownerLabel) ?? 0) + 1);
  }
  for (const [owner, count] of byOwner) {
    if (count > 1) bottlenecks.push(`${count} overdue actions assigned to: ${owner}`);
  }

  return bottlenecks;
}

// ---------------------------------------------------------------------------
// MILESTONES
// ---------------------------------------------------------------------------

const CROSS_USER_MILESTONE_ROLES = ["ADMIN", "QAI_NET_DIRECTOR"];

/**
 * Full team milestone overview for admins/Faisal: EVERY user, not just
 * ones who already have a milestone — so the admin can see who has zero
 * milestones set (and prompt them), not only track existing ones. Each
 * user comes with a computed status summary.
 */
export async function getMilestoneOverviewByUser() {
  const allUsers = await db.select().from(users);
  const teamUsers = allUsers.filter((u) => MILESTONE_TEAM_OVERVIEW_EMAILS.includes(u.email));
  const allMilestones = await db.select().from(milestones);

  return teamUsers
    .map((owner) => {
      const items = allMilestones.filter((m) => m.ownerUserId === owner.id);
      const now = new Date();
      const overdueCount = items.filter(
        (m) => m.deadline && m.status !== "completed" && new Date(m.deadline) < now
      ).length;
      const completedCount = items.filter((m) => m.status === "completed").length;
      const inProgressCount = items.filter((m) => m.status === "in_progress").length;
      const notStartedCount = items.filter((m) => m.status === "not_started").length;

      return {
        owner,
        items,
        summary: {
          total: items.length,
          overdue: overdueCount,
          completed: completedCount,
          inProgress: inProgressCount,
          notStarted: notStartedCount,
        },
      };
    })
    .sort((a, b) => a.owner.name.localeCompare(b.owner.name));
}

/**
 * Per-user operational summary for the admin Users page: how many
 * programmes they're responsible for (region-scoped for regional
 * coordinators, all for admins), and their milestone status breakdown —
 * ties users, programmes, and milestones together in one view.
 */
export async function getUserOperationalSummaries() {
  const allUsers = await db.select().from(users);
  const allPrograms = await db.select().from(programs);
  const allMilestones = await db.select().from(milestones);
  const now = new Date();

  return allUsers.map((u) => {
    let programCount = 0;
    if (u.persistentRole === "ADMIN") {
      programCount = allPrograms.length;
    } else if (u.persistentRole === "QAA_REGIONAL" && u.region) {
      programCount = allPrograms.filter((p) => p.region === u.region).length;
    }

    const items = allMilestones.filter((m) => m.ownerUserId === u.id);
    const overdueCount = items.filter(
      (m) => m.deadline && m.status !== "completed" && new Date(m.deadline) < now
    ).length;
    const completedCount = items.filter((m) => m.status === "completed").length;
    const inProgressCount = items.filter((m) => m.status === "in_progress").length;

    return {
      user: u,
      programCount,
      milestoneSummary: {
        total: items.length,
        overdue: overdueCount,
        completed: completedCount,
        inProgress: inProgressCount,
      },
    };
  });
}

export async function getSubtasksForMilestones(milestoneIds: string[]) {
  if (milestoneIds.length === 0) return [];
  const rows = await db
    .select()
    .from(milestoneSubtasks)
    .where(inArray(milestoneSubtasks.milestoneId, milestoneIds));
  return rows.sort((a, b) => {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
}

/**
 * Progress percentage for a milestone: based on subtask completion when
 * subtasks exist (real, granular progress); falls back to a coarse
 * status-based estimate when there are none, so the bar is never blank.
 */
export function computeMilestoneProgress(
  status: string,
  subtasks: { completed: boolean }[]
): number {
  if (subtasks.length > 0) {
    return Math.round((subtasks.filter((s) => s.completed).length / subtasks.length) * 100);
  }
  if (status === "completed") return 100;
  if (status === "in_progress") return 50;
  return 0;
}

export async function getMilestonesForUser(userId: string) {
  const rows = await db
    .select()
    .from(milestones)
    .where(eq(milestones.ownerUserId, userId));

  return rows.sort((a, b) => {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
}

/**
 * Cross-user milestone overview, grouped by owner. Only ever call this for
 * a user whose role is actually authorized (ADMIN or QAI_NET_DIRECTOR) —
 * this function itself does not re-check the caller's role, the page/action
 * calling it must.
 */
export async function getAllMilestonesGroupedByOwner() {
  const allMilestones = await db.select().from(milestones);
  const allUsers = await db.select().from(users);
  const userById = new Map(allUsers.map((u) => [u.id, u]));

  const grouped = new Map<string, { owner: (typeof allUsers)[number]; items: (typeof allMilestones) }>();
  for (const m of allMilestones) {
    const owner = userById.get(m.ownerUserId);
    if (!owner) continue;
    if (!grouped.has(owner.id)) grouped.set(owner.id, { owner, items: [] });
    grouped.get(owner.id)!.items.push(m);
  }

  return Array.from(grouped.values());
}

export function canViewAllMilestones(role: string) {
  return CROSS_USER_MILESTONE_ROLES.includes(role);
}

/**
 * Feedback on a milestone — access-checked here, not just in the UI.
 * Returns [] rather than throwing if the caller isn't authorized, since
 * this is meant to be called defensively from render paths.
 */
export async function getMilestoneFeedback(
  milestoneId: string,
  requestingUserId: string,
  requestingUserRole: string
) {
  const [milestone] = await db.select().from(milestones).where(eq(milestones.id, milestoneId)).limit(1);
  if (!milestone) return [];

  const isOwner = milestone.ownerUserId === requestingUserId;
  const isCrossVisible = canViewAllMilestones(requestingUserRole);
  if (!isOwner && !isCrossVisible) return [];

  const feedback = await db
    .select()
    .from(milestoneFeedback)
    .where(eq(milestoneFeedback.milestoneId, milestoneId))
    .orderBy(desc(milestoneFeedback.createdAt));

  const allUsers = await db.select().from(users);
  return feedback.map((f) => ({
    ...f,
    authorName: allUsers.find((u) => u.id === f.authorUserId)?.name ?? "Unknown",
  }));
}

export async function getStageNotes(workflowStageId: string) {
  const notes = await db
    .select()
    .from(stageNotes)
    .where(eq(stageNotes.workflowStageId, workflowStageId))
    .orderBy(desc(stageNotes.createdAt));

  const allUsers = await db.select().from(users);
  return notes.map((n) => ({
    ...n,
    authorName: allUsers.find((u) => u.id === n.authorUserId)?.name ?? "Unknown",
  }));
}

export async function getUnreadNotifications(userId: string) {
  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)))
    .orderBy(desc(notifications.createdAt));
  return rows;
}

export async function getDueYearBreakdown(role: string, region: string | null) {
  const visiblePrograms = await getVisiblePrograms(role, region);
  const programIds = visiblePrograms.map((p) => p.id);
  if (programIds.length === 0) return { thisYear: [], nextYear: [], unscheduled: [] };

  const allCycles = await db.select().from(reviewCycles);
  const relevantCycles = allCycles.filter((c) => programIds.includes(c.programId) && c.status === "active");

  const allStages = await db.select().from(workflowStages);

  const currentYear = new Date().getFullYear();
  const thisYear: { programId: string; programName: string; dueDate: Date; reviewType: string | null; precise: boolean }[] = [];
  const nextYear: { programId: string; programName: string; dueDate: Date; reviewType: string | null; precise: boolean }[] = [];
  const unscheduled: { programId: string; programName: string }[] = [];

  for (const cycle of relevantCycles) {
    const program = visiblePrograms.find((p) => p.id === cycle.programId)!;

    // "Review due" resolution, most authoritative first:
    // 1. Real institutional schedule (Annexure 2) — year + SAR/PAR/UR type
    // 2. Cycle target-completion date, if explicitly set
    // 3. Earliest stage deadline manually set in-app
    // 4. Unscheduled — shown honestly, not guessed
    let dueDate: Date | null = null;
    let reviewType: string | null = null;
    let precise = true;

    if (cycle.scheduledReviewYear) {
      dueDate = new Date(cycle.scheduledReviewYear, 11, 31); // year-only source; Dec 31 used purely for year-bucketing, not a real date
      reviewType = cycle.scheduledReviewType;
      precise = false;
    } else if (cycle.targetCompletionDate) {
      dueDate = new Date(cycle.targetCompletionDate);
    } else {
      const cycleStages = allStages.filter((s) => s.reviewCycleId === cycle.id && s.dueAt);
      const earliest = cycleStages
        .map((s) => new Date(s.dueAt!))
        .sort((a, b) => a.getTime() - b.getTime())[0];
      dueDate = earliest ?? null;
    }

    if (!dueDate) {
      unscheduled.push({ programId: program.id, programName: program.name });
      continue;
    }

    const entry = { programId: program.id, programName: program.name, dueDate, reviewType, precise };
    if (dueDate.getFullYear() === currentYear) thisYear.push(entry);
    else if (dueDate.getFullYear() === currentYear + 1) nextYear.push(entry);
  }

  return { thisYear, nextYear, unscheduled };
}

export async function getDashboardSummary(role: string, region: string | null) {
  const visiblePrograms = await getVisiblePrograms(role, region);
  const programIds = visiblePrograms.map((p) => p.id);

  if (programIds.length === 0) {
    return {
      totalPrograms: 0,
      activeCycles: 0,
      overdueStages: 0,
      programs: [],
    };
  }

  const allCycles = await db.select().from(reviewCycles);
  const relevantCycles = allCycles.filter((c) => programIds.includes(c.programId));
  const activeCycles = relevantCycles.filter((c) => c.status === "active");

  const allStages = await db.select().from(workflowStages);
  const now = new Date();
  const overdueStages = allStages.filter(
    (s) =>
      s.status !== "completed" &&
      s.dueAt &&
      new Date(s.dueAt) < now &&
      relevantCycles.some((c) => c.id === s.reviewCycleId)
  );

  const programSummaries = visiblePrograms.map((p) => {
    const cycle = relevantCycles.find((c) => c.programId === p.id && c.status === "active");
    const stages = cycle ? allStages.filter((s) => s.reviewCycleId === cycle.id) : [];
    const currentStage = stages.find((s) => s.status === "in_progress") ?? stages[0];
    return {
      program: p,
      cycle,
      currentStage,
      totalStages: stages.length,
      completedStages: stages.filter((s) => s.status === "completed").length,
    };
  });

  return {
    totalPrograms: visiblePrograms.length,
    activeCycles: activeCycles.length,
    overdueStages: overdueStages.length,
    programs: programSummaries,
  };
}
