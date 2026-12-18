export type Language = 'th' | 'en';

function localeTag(language: string): string {
  return language.startsWith('th') ? 'th-TH-u-nu-latn' : 'en-GB';
}

/** A date-only string "YYYY-MM-DD" (Bangkok calendar date). */
export function formatDateOnly(value: string | null | undefined, language: string, style: 'medium' | 'short' = 'medium'): string {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(language), {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: style === 'short' ? 'short' : 'short',
    year: 'numeric',
  }).format(date);
}

/** A UTC DATETIME string from the API ("YYYY-MM-DD HH:MM:SS"). */
export function formatDateTime(value: string | null | undefined, language: string): string {
  if (!value) return '—';
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(language), {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(value: string | null | undefined, language: string): string {
  if (!value) return '—';
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(language), {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatPrice(value: number | null | undefined, language: string): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat(localeTag(language), {
    style: 'currency',
    currency: 'THB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(value: number | null | undefined, language: string): string {
  return new Intl.NumberFormat(localeTag(language)).format(Number(value ?? 0));
}

/** Today's Bangkok date as YYYY-MM-DD. */
export function bangkokToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function daysBetween(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
