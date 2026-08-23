// Server-rendered pages hydrate on the client, and .toLocaleDateString()
// without an explicit, fixed timezone falls back to whatever locale/
// timezone each environment happens to be running in — different on the
// server (Node's default) vs the browser (the visitor's own settings).
// That mismatch is exactly what breaks React hydration. Using explicit
// UTC components everywhere sidesteps this entirely: the output is
// identical no matter where or when it's rendered.

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = new Date(d);
  if (isNaN(date.getTime())) return "—";
  return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = new Date(d);
  if (isNaN(date.getTime())) return "—";
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes().toString().padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${displayHour}:${minutes} ${period} UTC`;
}
