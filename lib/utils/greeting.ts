import { lookupDirector } from "@/lib/db/seed-data";

/**
 * Derives a greeting name from a recipient email address, in priority order:
 * 1. Real director/dean directory (title-aware — "Dear Dr Damji")
 * 2. Known internal system user (first name — "Dear Farah")
 * 3. Parsed from the email's local-part (best-effort — "Dear Dean")
 * This is a best-effort convenience, not a guarantee of correctness — the
 * composer always shows the result before sending so it can be corrected.
 */
export function deriveGreetingName(
  email: string,
  knownUsers: { email: string; name: string }[] = []
): string {
  const normalized = email.trim().toLowerCase();

  const director = lookupDirector(normalized);
  if (director) {
    return `${director.title} ${director.lastName}`;
  }

  const known = knownUsers.find((u) => u.email.toLowerCase() === normalized);
  if (known) {
    return known.name.split(" ")[0];
  }

  const localPart = normalized.split("@")[0] ?? "";
  const firstToken = localPart.split(/[._+-]/)[0] ?? "";
  if (!firstToken) return "Colleague";

  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1);
}

export function buildGreeting(email: string, knownUsers: { email: string; name: string }[] = []): string {
  return `Dear ${deriveGreetingName(email, knownUsers)},`;
}
