// Fixed UTC offsets for the three timezones this system currently
// supports. Deliberately simple (no DST handling) since Pakistan and East
// Africa don't observe DST; UK does (BST in summer), so this is an
// approximation for UK — flagged here rather than silently wrong.
export const TIMEZONE_UTC_OFFSETS: Record<"PK" | "EA" | "UK", number> = {
  PK: 5, // Pakistan Standard Time, UTC+5, no DST
  EA: 3, // East Africa Time, UTC+3, no DST
  UK: 1, // British Summer Time UTC+1 in summer / GMT UTC+0 in winter — approximated as +1 year-round
};

export const TIMEZONE_LABELS: Record<"PK" | "EA" | "UK", string> = {
  PK: "Pakistan Time",
  EA: "East Africa Time",
  UK: "UK Time",
};

export function localDateTimeToUtc(
  dateLocal: string, // "YYYY-MM-DD"
  timeLocal: string, // "HH:MM"
  zone: "PK" | "EA" | "UK"
): Date {
  const offset = TIMEZONE_UTC_OFFSETS[zone];
  const [year, month, day] = dateLocal.split("-").map(Number);
  const [hour, minute] = timeLocal.split(":").map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour - offset, minute));
}

/** Equivalent local time in each of the three supported zones, for display
 * so the person scheduling can see "sender side" and "recipient side" at
 * a glance without a server round-trip. */
export function computeTimezoneEquivalents(
  dateLocal: string,
  timeLocal: string,
  fromZone: "PK" | "EA" | "UK"
): Record<"PK" | "EA" | "UK", string> {
  const utcInstant = localDateTimeToUtc(dateLocal, timeLocal, fromZone);
  const result = {} as Record<"PK" | "EA" | "UK", string>;
  for (const zone of ["PK", "EA", "UK"] as const) {
    const localMs = utcInstant.getTime() + TIMEZONE_UTC_OFFSETS[zone] * 60 * 60 * 1000;
    const d = new Date(localMs);
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    result[zone] = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
      d.getUTCDate()
    ).padStart(2, "0")} ${hh}:${mm}`;
  }
  return result;
}
