import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  getMilestonesForUser,
  canViewAllMilestones,
  getMilestoneFeedback,
  getMilestoneOverviewByUser,
  getSubtasksForMilestones,
} from "@/lib/db/queries";
import { createMilestone } from "@/lib/actions/milestones";
import { MilestoneStatusButton } from "@/components/milestone-status-button";
import { MilestoneFeedbackThread } from "@/components/milestone-feedback-thread";
import { MilestoneProgress } from "@/components/milestone-progress";
import { AdminMilestoneUserCard } from "@/components/admin-milestone-user-card";

import { formatDate as formatDateUTC } from "@/lib/utils/format";
function formatDate(d: Date | string | null) {
  if (!d) return "No deadline";
  return formatDateUTC(d);
}

function isOverdue(m: { deadline: Date | string | null; status: string }) {
  return !!m.deadline && m.status !== "completed" && new Date(m.deadline) < new Date();
}

export default async function MilestonesPage() {
  const session = await auth();
  const user = session!.user as { id: string; name?: string | null; role: string };
  const canSeeAll = canViewAllMilestones(user.role);

  const myMilestones = await getMilestonesForUser(user.id);
  const myMilestoneFeedback = new Map(
    await Promise.all(
      myMilestones.map(async (m) => [m.id, await getMilestoneFeedback(m.id, user.id, user.role)] as const)
    )
  );
  const grouped = canSeeAll ? await getMilestoneOverviewByUser() : [];
  const allUsers = canSeeAll ? await db.select().from(users) : [];

  const myMilestoneIds = myMilestones.map((m) => m.id);
  const mySubtasks = await getSubtasksForMilestones(myMilestoneIds);
  const allTeamMilestoneIds = grouped.flatMap((g) => g.items.map((m) => m.id));
  const teamSubtasks = canSeeAll ? await getSubtasksForMilestones(allTeamMilestoneIds) : [];

  // Pre-fetch feedback for every team milestone up front, so the
  // per-person cards below can be a plain client component (no async
  // work needed once expanded — just a fast local state toggle).
  const teamFeedbackByMilestone = canSeeAll
    ? new Map(
        await Promise.all(
          allTeamMilestoneIds.map(async (id) => [id, await getMilestoneFeedback(id, user.id, user.role)] as const)
        )
      )
    : new Map();

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-paper-dim">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10">
          <h1 className="font-display text-page-title text-ink mb-1">Milestones</h1>
          <p className="text-ink-soft mb-8">
            Annual goals — distinct from workflow tasks, which follow the official review process.
          </p>

          <section className="mb-10">
            <div className="bg-white rounded-sm border border-line shadow-sm p-6 mb-6">
              <h2 className="font-display text-lg text-navy-900 mb-4">Add a milestone</h2>
              <form action={createMilestone} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  name="title"
                  placeholder="Milestone title"
                  required
                  className="sm:col-span-2 border border-line rounded-sm px-3 py-2 text-sm"
                />
                <textarea
                  name="description"
                  placeholder="Description (optional)"
                  className="sm:col-span-2 border border-line rounded-sm px-3 py-2 text-sm"
                  rows={2}
                />
                <div>
                  <label className="block text-xs text-ink-soft mb-1">Deadline</label>
                  <input
                    name="deadline"
                    type="date"
                    className="w-full border border-line rounded-sm px-3 py-2 text-sm"
                  />
                </div>
                {canSeeAll ? (
                  <div>
                    <label className="block text-xs text-ink-soft mb-1">Assign to</label>
                    <select name="ownerUserId" className="w-full border border-line rounded-sm px-3 py-2 text-sm">
                      <option value={user.id}>Myself ({user.name})</option>
                      {allUsers
                        .filter((u) => u.id !== user.id)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div />
                )}
                <textarea
                  name="notes"
                  placeholder="Notes (optional)"
                  className="sm:col-span-2 border border-line rounded-sm px-3 py-2 text-sm"
                  rows={2}
                />
                <button
                  type="submit"
                  className="sm:col-span-2 bg-maroon-700 hover:bg-maroon-800 text-white text-sm font-medium rounded-sm py-2"
                >
                  Add milestone
                </button>
              </form>
            </div>

            <h2 className="font-display text-lg text-navy-900 mb-3">Your milestones</h2>
            <div className="bg-white rounded-sm border border-line shadow-sm">
              {myMilestones.length === 0 ? (
                <p className="px-5 py-6 text-sm text-ink-soft">No milestones yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {myMilestones.map((m) => (
                    <li key={m.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-medium text-ink">{m.title}</p>
                          {m.description && <p className="text-sm text-ink-soft mt-0.5">{m.description}</p>}
                          <p className={`text-xs mt-1 ${isOverdue(m) ? "text-danger font-medium" : "text-ink-soft"}`}>
                            {isOverdue(m) ? "Overdue — " : ""}
                            {formatDate(m.deadline)}
                          </p>
                        </div>
                        <MilestoneStatusButton milestoneId={m.id} status={m.status} />
                      </div>
                      <MilestoneProgress
                        milestoneId={m.id}
                        status={m.status}
                        subtasks={mySubtasks.filter((s) => s.milestoneId === m.id)}
                        canEdit={true}
                      />
                      <MilestoneFeedbackThread
                        milestoneId={m.id}
                        feedback={myMilestoneFeedback.get(m.id) ?? []}
                        canAddFeedback={false}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {canSeeAll && (
            <section>
              <h2 className="font-display text-lg text-navy-900 mb-1">Team overview</h2>
              <p className="text-sm text-ink-soft mb-3">
                Every user, including anyone with no milestones set yet. Click a name to see their milestones.
              </p>
              <div className="space-y-3">
                {grouped.map(({ owner, items, summary }) => (
                  <AdminMilestoneUserCard
                    key={owner.id}
                    ownerName={owner.name}
                    ownerEmail={owner.email}
                    summary={summary}
                    items={items.map((m) => ({
                      id: m.id,
                      title: m.title,
                      status: m.status,
                      deadline: m.deadline,
                      feedback: teamFeedbackByMilestone.get(m.id) ?? [],
                      subtasks: teamSubtasks.filter((s) => s.milestoneId === m.id),
                    }))}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
