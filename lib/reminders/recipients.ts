import { REGION_REMINDER_CONTACT, ADMIN_REMINDER_CC } from "@/lib/db/seed-data";

/**
 * Resolves who an automated reminder should go to. This is a stand-in
 * (regional QAA + admin cc) until real per-programme contacts (Dean, SAR
 * Chair, etc.) are populated — see seed-data.ts for the full rationale.
 */
export function resolveReminderRecipients(region: string): { to: string[]; cc: string[] } {
  const regional = REGION_REMINDER_CONTACT[region];
  const to = regional ? [regional] : [];
  const cc = [ADMIN_REMINDER_CC].filter((email) => !to.includes(email));
  return { to, cc };
}
