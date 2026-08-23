import "../lib/load-env";
import { db } from "../lib/db";
import { scheduledEmails, artifacts } from "../lib/db/schema";
import { eq, and, lte } from "drizzle-orm";
import { sendTrackedEmail } from "../lib/email/send";

/**
 * Run this on a schedule (Render Cron Job, same pattern as
 * process-reminders.ts) to actually send emails that were scheduled for
 * later. Safe to run repeatedly — only ever processes rows still marked
 * "pending", and flips them to "sent"/"failed" immediately so a re-run
 * never double-sends.
 */
async function main() {
  const now = new Date();
  console.log(`[${now.toISOString()}] Checking for due scheduled emails...`);

  const due = await db
    .select()
    .from(scheduledEmails)
    .where(and(eq(scheduledEmails.status, "pending"), lte(scheduledEmails.scheduledForUtc, now)));

  if (due.length === 0) {
    console.log("No scheduled emails are due.");
    process.exit(0);
  }

  for (const item of due) {
    let attachments: { filename: string; contentBase64: string }[] | undefined;
    const attachmentIds = (item.attachmentArtifactIds as string[]) ?? [];
    if (attachmentIds.length > 0) {
      const allDocs = await db.select().from(artifacts);
      attachments = allDocs
        .filter((d) => attachmentIds.includes(d.id) && d.fileContentBase64 && d.fileName)
        .map((d) => ({ filename: d.fileName!, contentBase64: d.fileContentBase64! }));
    }

    const result = await sendTrackedEmail({
      to: item.recipientTo as string[],
      cc: (item.recipientCc as string[]) ?? [],
      subject: item.subject,
      body: item.body,
      reviewCycleId: item.reviewCycleId,
      templateId: item.templateId ?? undefined,
      triggeredByStageId: item.workflowStageId ?? undefined,
      attachments,
    });

    await db
      .update(scheduledEmails)
      .set({
        status: result.status,
        sentAt: result.status === "sent" ? new Date() : null,
        failureReason: result.failureReason,
      })
      .where(eq(scheduledEmails.id, item.id));

    console.log(
      `  ${result.status.toUpperCase()}: "${item.subject}" to ${(item.recipientTo as string[]).join(", ")}${
        result.failureReason ? ` — ${result.failureReason}` : ""
      }`
    );
  }

  console.log(`Done. Processed ${due.length} scheduled email(s).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Scheduled email processing failed:", err);
  process.exit(1);
});
