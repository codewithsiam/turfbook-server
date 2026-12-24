// All booking dates are Bangladesh local time. Bangladesh is always UTC+6 (no DST),
// so a fixed offset is correct and works the same on any server.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export const MAX_DAYS_AHEAD = 30;

// Today's date in Dhaka as "YYYY-MM-DD".
export function today(now = new Date()) {
  return new Date(now.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// A slot is in the past once its start time has been reached.
export function isPastSlot(date, slot, now = new Date()) {
  const hour = String(slot).padStart(2, '0');
  return new Date(`${date}T${hour}:00:00+06:00`) <= now;
}
