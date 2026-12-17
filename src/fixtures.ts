import { readFileSync } from 'node:fs';
import { CARBON_API } from './carbon';
import type { Fetch } from './http';

// Responses recorded from the live public APIs by scripts/record.ts. Historical sample data.
export const FIXTURES_DIR = new URL('../fixtures/', import.meta.url);
export const FIXTURE_PRODUCT = 'AGILE-24-10-01';
export const UNKNOWN_PRODUCT = 'NOT-A-PRODUCT';
/** The two UK clock-change days of 2026. */
export const FIXTURE_DATES = ['2026-03-29', '2026-10-25'] as const;
/** Request time used offline, so both recorded days are still ahead of "now". */
export const FIXTURE_NOW = new Date('2026-03-28T12:00:00Z');

export const DAY_QUERY = /* GraphQL */ `
  query Day($code: String!, $date: String!, $gspGroups: [GspGroup!]) {
    product(code: $code) {
      regions(gspGroups: $gspGroups) {
        gspGroup
        day(date: $date) {
          from to
          halfHours { from to unitRateIncVat carbonIntensity }
          cheapestWindow(minutes: 120) { from to averageUnitRateIncVat }
        }
      }
    }
  }`;

export interface Manifest { recordedAt: string; about: string; responses: Record<string, { status: number; file: string }> }

/** Serves recorded responses by exact URL. Never touches the network. */
export function fixtureFetch(): Fetch {
  const { responses }: Manifest = JSON.parse(readFileSync(new URL('manifest.json', FIXTURES_DIR), 'utf8'));
  return async (url) => {
    const recording = responses[url];
    if (!recording) throw new Error(`No recorded response for ${url}`);
    const body = readFileSync(new URL(recording.file, FIXTURES_DIR), 'utf8');
    return new Response(body, { status: recording.status });
  };
}

/** Which upstream endpoint a URL belongs to, for request counts. */
export function sourceOf(url: string): string {
  if (url.startsWith(CARBON_API)) return 'NESO regional carbon intensity';
  if (url.includes('/standard-unit-rates/')) return 'Octopus standard-unit-rates';
  if (url.includes('/grid-supply-points/')) return 'Octopus grid-supply-points';
  return 'Octopus products';
}

/** Wraps a fetch and counts requests per upstream endpoint. */
export function countingFetch(inner: Fetch) {
  const counts: Record<string, number> = {};
  const fetchFn: Fetch = (url, init) => {
    counts[sourceOf(url)] = (counts[sourceOf(url)] ?? 0) + 1;
    return inner(url, init);
  };
  return { fetch: fetchFn, counts };
}
