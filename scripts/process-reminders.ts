import "../lib/load-env";
import { db } from "../lib/db";
import {
  workflowStages,
  reviewCycles,
  programs,
  reminderRules,
  reminderLog,
  emailTemplates,
  cycleRoleAssignments,
  users,
} from "../lib/db/schema";
import { eq, and, ne, isNotNull } from "drizzle-orm";
import { sendTrackedEmail, renderTemplate } from "../lib/email/send";
import { resolveReminderRecipients } from "../lib/reminders/recipients";
import { ADMIN_REMINDER_CC } from "../lib/db/seed-data";

/**
 * Run this on a schedule (e.g. once a day via Render Cron Job:
 * `npx tsx scripts/process-reminders.ts`). It is safe to run repeatedly —
 * every reminder it sends is logged in reminder_log, and it checks that
 * log before sending anything, so re-running never causes duplicates.
 *
 * A reminder is due when: now >= (deadline - offsetDays), the stage is not
 * completed, and no log entry already exists for that
 * (stage, rule) pair — regardless of whether the previous attempt
 * succeeded or failed, to avoid spamming on repeated failures.
 */
/**
 * Resolves reminder recipients for a stage: a real, explicitly-assigned
 * responsible person takes priority (most recent cycleRoleAssignments row
 * for that role); falls back to the regional stand-in only when nobody
 * has been assigned yet.
 */
function resolveRecipientsForStage(
  stage: { ownerRole: string | null; reviewCycleId: string },
  cycleId: string,
  region: string,
  allAssignments: {
    role: string;
    reviewCycleId: string;
    userId: string | null;
    externalName: string | null;
    externalEmail: string | null;
    createdAt: Date;
  }[],
  allUsers: { id: string; email: string }[]
): { to: string[]; cc: string[] } {
  if (stage.ownerRole) {
    const matches = allAssignments.filter(
      (a) => a.role === stage.ownerRole && a.reviewCycleId === cycleId
    );
    if (matches.length > 0) {
      const latest = matches.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
      const email = latest.userId
        ? allUsers.find((u) => u.id === latest.userId)?.email
        : latest.externalEmail;
      if (email) {
        return { to: [email], cc: [ADMIN_REMINDER_CC] };
      }
    }
  }
  return resolveReminderRecipients(region);
}

async function main() {
  const now = new Date();
  console.log(`[${now.toISOString()}] Checking for due reminders...`);

  const activeStages = await db
    .select()
    .from(workflowStages)
    .where(and(isNotNull(workflowStages.dueAt), ne(workflowStages.status, "completed")));

  if (activeStages.length === 0) {
    console.log("No stages with a due date and incomplete status. Nothing to check.");
    process.exit(0);
  }

  const allRules = await db.select().from(reminderRules).where(eq(reminderRules.active, true));
  const allCycles = await db.select().from(reviewCycles);
  const allPrograms = await db.select().from(programs);
  const allTemplates = await db.select().from(emailTemplates);
  const allAssignments = await db.select().from(cycleRoleAssignments);
  const allUsers = await db.select().from(users);

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const stage of activeStages) {
    const cycle = allCycles.find((c) => c.id === stage.reviewCycleId);
    if (!cycle) continue;
    const program = allPrograms.find((p) => p.id === cycle.programId);
    if (!program) continue;

    const rulesForStage = allRules.filter((r) => r.stageCode === stage.stageCode);
    const dueAt = new Date(stage.dueAt!);

    for (const rule of rulesForStage) {
      const scheduledFor = new Date(dueAt);
      if (rule.timing === "before") {
        scheduledFor.setDate(scheduledFor.getDate() - rule.offsetDays);
      } else if (rule.timing === "after") {
        scheduledFor.setDate(scheduledFor.getDate() + rule.offsetDays);
      }
      // "on" timing: scheduledFor stays as dueAt.

      if (now < scheduledFor) {
        continue; // not due yet
      }

      const [existingLog] = await db
        .select()
        .from(reminderLog)
        .where(
          and(eq(reminderLog.workflowStageId, stage.id), eq(reminderLog.reminderRuleId, rule.id))
        )
        .limit(1);

      if (existingLog) {
        skippedCount++;
        continue; // already processed — never resend
      }

      const template = allTemplates.find((t) => t.templateCode === rule.templateCode);
      if (!template) {
        console.warn(`  No template found for code ${rule.templateCode}, skipping rule ${rule.label}`);
        continue;
      }

      const { to, cc } = resolveRecipientsForStage(stage, cycle.id, program.region, allAssignments, allUsers);
      if (to.length === 0) {
        console.warn(`  No recipient resolvable for region ${program.region}, skipping.`);
        continue;
      }

      const vars = { program_name: program.name, entity_name: program.entityName };
      const subject = renderTemplate(`[Reminder] ${template.subjectPattern}`, vars);
      const body = renderTemplate(template.bodyPattern, vars);

      const result = await sendTrackedEmail({
        to,
        cc,
        subject,
        body,
        reviewCycleId: cycle.id,
        templateId: template.id,
        triggeredByStageId: stage.id,
      });

      await db.insert(reminderLog).values({
        workflowStageId: stage.id,
        reminderRuleId: rule.id,
        scheduledFor,
        sentAt: result.status === "sent" ? new Date() : null,
        recipientEmail: to.join(", "),
        status: result.status,
        failureReason: result.failureReason,
      });

      if (result.status === "sent") {
        sentCount++;
        console.log(`  SENT: ${rule.label} — ${program.name} — to ${to.join(", ")}`);
      } else {
        failedCount++;
        console.log(`  FAILED: ${rule.label} — ${program.name} — ${result.failureReason}`);
      }
    }
  }

  console.log(`Done. Sent: ${sentCount}, Failed: ${failedCount}, Already processed (skipped): ${skippedCount}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Reminder processing failed:", err);
  process.exit(1);
});
