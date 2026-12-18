// All "day" decisions for the library use Asia/Bangkok date boundaries.
export const LIBRARY_TIMEZONE = 'Asia/Bangkok';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: LIBRARY_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's calendar date in Bangkok as YYYY-MM-DD. */
export function libraryToday(now: Date = new Date()): string {
  return dateFormatter.format(now);
}

/** Convert a UTC DATETIME string from MariaDB ("YYYY-MM-DD HH:MM:SS") to a Bangkok date. */
export function utcDateTimeToLibraryDate(utcDateTime: string): string {
  const iso = `${utcDateTime.replace(' ', 'T')}Z`;
  return dateFormatter.format(new Date(iso));
}

export function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Whole days from dateA to dateB (both YYYY-MM-DD). Negative if dateB is before dateA. */
export function daysBetween(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export const LATE_FEE_PER_DAY = 25;

export interface LateFeeResult {
  lateDays: number;
  lateFee: number;
}

/** Late fee: 25 THB per full day past the due date, judged on the staff-confirmed return date. */
export function calculateLateFee(dueDate: string, confirmedReturnDate: string): LateFeeResult {
  const lateDays = Math.max(0, daysBetween(dueDate, confirmedReturnDate));
  return { lateDays, lateFee: lateDays * LATE_FEE_PER_DAY };
}
