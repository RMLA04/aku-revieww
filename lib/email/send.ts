import { Resend } from "resend";
import { db } from "@/lib/db";
import { emailEvents } from "@/lib/db/schema";

export type SendEmailInput = {
  to: string[];
  cc?: string[];
  subject: string;
  body: string; // plain text; rendered into a simple HTML wrapper below
  reviewCycleId?: string;
  templateId?: string;
  triggeredByStageId?: string;
  triggeredByUserId?: string;
  attachments?: { filename: string; contentBase64: string }[];
};

export type SendEmailResult = {
  status: "sent" | "failed" | "pending";
  failureReason?: string;
};

/**
 * Sends an email via Resend and logs the attempt (success or failure) to the
 * email_events table. Never silently swallows a failure, and never reports
 * "sent" unless Resend actually confirmed the send.
 */
export async function sendTrackedEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "AKU Quality Assurance <onboarding@resend.dev>";

  let status: SendEmailResult["status"] = "pending";
  let failureReason: string | undefined;

  if (!apiKey) {
    status = "failed";
    failureReason =
      "RESEND_API_KEY is not configured. Email was logged but NOT sent. Add a key to .env.local to enable real sending.";
  } else {
    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send({
        from,
        to: input.to,
        cc: input.cc,
        subject: input.subject,
        html: `<div style="font-family: Georgia, serif; white-space: pre-wrap; line-height: 1.6; color: #1a1a1a;">${escapeHtml(
          input.body
        )}</div>`,
        attachments: input.attachments?.map((a) => ({
          filename: a.filename,
          content: a.contentBase64,
        })),
      });

      if (error) {
        status = "failed";
        failureReason = error.message ?? "Unknown error from Resend.";
      } else {
        status = "sent";
      }
    } catch (err) {
      status = "failed";
      failureReason = err instanceof Error ? err.message : "Unknown error while sending.";
    }
  }

  await db.insert(emailEvents).values({
    reviewCycleId: input.reviewCycleId,
    templateId: input.templateId,
    triggeredByStageId: input.triggeredByStageId,
    triggeredByUserId: input.triggeredByUserId,
    recipients: input.to,
    cc: input.cc ?? [],
    subject: input.subject,
    body: input.body,
    sendStatus: status,
    failureReason,
    sentAt: status === "sent" ? new Date() : null,
  });

  return { status, failureReason };
}

function escapeHtml(str: string) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

/** Fills {{variable}} placeholders in a template string. */
export function renderTemplate(pattern: string, vars: Record<string, string>) {
  return pattern.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}
