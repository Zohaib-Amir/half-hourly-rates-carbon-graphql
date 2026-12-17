// Periods are half-open [from, to) in UTC. Nothing here reads the system clock.
export interface Period { from: Date; to: Date }

const HALF_HOUR_MS = 30 * 60_000;
const LONDON = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', timeZoneName: 'longOffset' });

/** 2026-03-29T00:00:00Z: the format both upstream APIs and this schema use. */
export const iso = (instant: Date) => instant.toISOString().replace('.000Z', 'Z');

export function isCalendarDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) && iso(parsed).startsWith(value);
}

/** Offset of Europe/London from UTC in ms. The formatter gives "GMT" or "GMT+01:00". */
function londonOffsetMs(instant: Date): number {
  const name = LONDON.formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value ?? '';
  const [, sign, hours, minutes] = /GMT([+-])(\d{2}):(\d{2})/.exec(name) ?? [];
  return sign ? (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000 : 0;
}

/** Midnight in London. UK clocks change at 01:00 UTC, so midnight is never inside a change. */
function londonMidnight(date: string): Date {
  const utcMidnight = new Date(`${date}T00:00:00Z`);
  return new Date(utcMidnight.getTime() - londonOffsetMs(utcMidnight));
}

/** A Europe/London calendar day: 23 hours when clocks go forward, 25 when they go back. */
export function londonDay(date: string): Period {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { from: londonMidnight(date), to: londonMidnight(next) };
}

export function halfHoursIn({ from, to }: Period): Period[] {
  const slots: Period[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += HALF_HOUR_MS) {
    slots.push({ from: new Date(t), to: new Date(t + HALF_HOUR_MS) });
  }
  return slots;
}
