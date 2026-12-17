import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAY_QUERY, FIXTURE_PRODUCT } from '../src/fixtures';
import { halfHoursIn, iso, londonDay } from '../src/time';
import { execute } from './helpers';

const HALF_HOUR_MS = 30 * 60_000;

describe('Europe/London days on the 2026 clock-change dates', () => {
  it.each([
    { date: '2026-03-29', count: 46, from: '2026-03-29T00:00:00Z', to: '2026-03-29T23:00:00Z' },
    { date: '2026-10-25', count: 50, from: '2026-10-24T23:00:00Z', to: '2026-10-26T00:00:00Z' },
  ])('$date has $count half-hours in every region', async ({ date, count, from, to }) => {
    const { data, errors } = await execute(DAY_QUERY, { code: FIXTURE_PRODUCT, date });

    expect(errors).toBeUndefined();
    expect(data.product.regions).toHaveLength(14);
    for (const { day } of data.product.regions) {
      expect([day.from, day.to]).toEqual([from, to]);
      expect(day.halfHours).toHaveLength(count);
      expect(day.halfHours[0].from).toBe(from);
      expect(day.halfHours.at(-1).to).toBe(to);
      for (const halfHour of day.halfHours) {
        expect(halfHour.unitRateIncVat).toEqual(expect.any(Number));
        expect(halfHour.carbonIntensity).toEqual(expect.any(Number));
      }
    }
  });

  it('returns contiguous half-open [from, to) periods in UTC', async () => {
    const { data } = await execute(DAY_QUERY, { code: FIXTURE_PRODUCT, date: '2026-10-25', gspGroups: ['_C'] });

    const { halfHours } = data.product.regions[0].day;
    halfHours.forEach((halfHour: { from: string; to: string }, index: number) => {
      expect(halfHour.from).toMatch(/Z$/);
      expect(Date.parse(halfHour.to) - Date.parse(halfHour.from)).toBe(HALF_HOUR_MS);
      if (index > 0) expect(halfHour.from).toBe(halfHours[index - 1].to);
    });
  });

  it('has 48 half-hours on an ordinary summer day', () => {
    const day = londonDay('2026-06-01');

    expect([iso(day.from), iso(day.to)]).toEqual(['2026-05-31T23:00:00Z', '2026-06-01T23:00:00Z']);
    expect(halfHoursIn(day)).toHaveLength(48);
  });
});

describe('injected request time', () => {
  it('only offers cheapest windows that start at or after "now"', async () => {
    const now = new Date('2026-10-25T18:00:00Z');

    const { data } = await execute(
      DAY_QUERY,
      { code: FIXTURE_PRODUCT, date: '2026-10-25', gspGroups: ['_C'] },
      { now },
    );

    const { halfHours, cheapestWindow } = data.product.regions[0].day;
    const rates = halfHours
      .filter((halfHour: { from: string }) => Date.parse(halfHour.from) >= now.getTime())
      .map((halfHour: { unitRateIncVat: number }) => halfHour.unitRateIncVat);
    const averages = rates.slice(0, -3).map((_: number, i: number) => (rates[i] + rates[i + 1] + rates[i + 2] + rates[i + 3]) / 4);
    expect(Date.parse(cheapestWindow.from)).toBeGreaterThanOrEqual(now.getTime());
    expect(Date.parse(cheapestWindow.to) - Date.parse(cheapestWindow.from)).toBe(4 * HALF_HOUR_MS);
    expect(cheapestWindow.averageUnitRateIncVat).toBeCloseTo(Math.min(...averages), 9);
  });

  it('is never read from the system clock outside the server entry point', () => {
    const domainFiles = readdirSync(new URL('../src/', import.meta.url)).filter(
      (file) => file.endsWith('.ts') && file !== 'server.ts',
    );

    for (const file of domainFiles) {
      const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/Date\.now\(|new Date\(\)/);
    }
  });
});
