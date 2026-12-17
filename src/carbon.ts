import { getJson, type Fetch } from './http';
import type { Period } from './time';

// NESO Carbon Intensity API, regional endpoints: https://carbon-intensity.github.io/api-definitions/
export const CARBON_API = 'https://api.carbonintensity.org.uk';

/** The docs list regions 1 to 17. The live API also returns 18 "GB", which is dropped. */
const LAST_DOCUMENTED_REGION = 17;

interface Intensity { intensity: { forecast: number } }
interface AllRegions { data: { from: string; regions: (Intensity & { regionid: number })[] }[] }
interface OneRegion { regionid: number; data: (Intensity & { from: string })[] }

/** Forecast gCO2/kWh keyed by the start of each half-hour (ms since epoch). */
export type Forecasts = Map<number, number>;

// Minute precision, as the API documents it: 2026-03-29T00:00Z
const stamp = (instant: Date) => `${instant.toISOString().slice(0, 16)}Z`;
const rangeUrl = ({ from, to }: Period) => `${CARBON_API}/regional/intensity/${stamp(from)}/${stamp(to)}`;

/** The live API also returns the half-hour that ends at `from`. Keep [from, to) only. */
const within = ({ from, to }: Period) => (half: { from: string }) =>
  Date.parse(half.from) >= from.getTime() && Date.parse(half.from) < to.getTime();

export function carbonClient(fetchFn: Fetch, timeoutMs: number) {
  return {
    /** Every documented region for one period, in a single request. */
    async allRegions(period: Period): Promise<Map<number, Forecasts>> {
      const body = await getJson<AllRegions>(fetchFn, rangeUrl(period), timeoutMs);
      const byRegion = new Map<number, Forecasts>();
      for (const half of body.data.filter(within(period))) {
        for (const { regionid, intensity } of half.regions) {
          if (regionid > LAST_DOCUMENTED_REGION) continue;
          if (!byRegion.has(regionid)) byRegion.set(regionid, new Map());
          byRegion.get(regionid)!.set(Date.parse(half.from), intensity.forecast);
        }
      }
      return byRegion;
    },

    /** One region for one period. */
    async region(regionId: number, period: Period): Promise<Forecasts> {
      const url = `${rangeUrl(period)}/regionid/${regionId}`;
      const body = await getJson<{ data: OneRegion | OneRegion[] }>(fetchFn, url, timeoutMs);
      // The docs show `data` as a one-item array; the live API returns the object itself.
      const region = Array.isArray(body.data) ? body.data[0] : body.data;
      return new Map(region.data.filter(within(period)).map((half) => [Date.parse(half.from), half.intensity.forecast]));
    },
  };
}
