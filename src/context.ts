import DataLoader from 'dataloader';
import { carbonClient, type Forecasts } from './carbon';
import type { Fetch } from './http';
import { octopusClient, type UnitRate } from './octopus';
import { iso, type Period } from './time';

export interface RatesKey { productCode: string; tariffCode: string; period: Period }
export interface CarbonKey { regionId: number; period: Period }
interface Loader<K, V> { load(key: K): Promise<V> }

export interface Context {
  /** The request time. Read from the clock by the caller, never by resolvers. */
  now: Date;
  octopus: ReturnType<typeof octopusClient>;
  rates: Loader<RatesKey, UnitRate[]>;
  carbon: Loader<CarbonKey, Forecasts>;
}

export interface ContextOptions {
  fetch: Fetch;
  now: Date;
  /** DataLoader batching and per-request caching. Turned off only to compare request counts. */
  batching?: boolean;
  timeoutMs?: number;
}

const periodKey = ({ from, to }: Period) => `${iso(from)}/${iso(to)}`;

/** One context per GraphQL request, so cached upstream data never outlives the request. */
export function createContext({ fetch, now, batching = true, timeoutMs = 10_000 }: ContextOptions): Context {
  const octopus = octopusClient(fetch, timeoutMs);
  const carbon = carbonClient(fetch, timeoutMs);
  const loadRates = (key: RatesKey) => octopus.unitRates(key.productCode, key.tariffCode, key.period);

  if (!batching) {
    // Every resolver call goes upstream, and each region asks NESO for its own data.
    const loadRegion = (key: CarbonKey) => carbon.region(key.regionId, key.period);
    return { now, octopus, rates: { load: loadRates }, carbon: { load: loadRegion } };
  }

  // Octopus has no multi-tariff endpoint, so this loader only removes duplicate requests.
  const rates = new DataLoader<RatesKey, UnitRate[], string>(
    (keys) => Promise.all(keys.map((key) => loadRates(key).catch((error: Error) => error))),
    { cacheKeyFn: (key) => `${key.productCode} ${key.tariffCode} ${periodKey(key.period)}` },
  );

  // One all-regions request per period, shared by every region that asks for it.
  const regionsByPeriod = (keys: readonly CarbonKey[]) => {
    const requests = new Map<string, Promise<Map<number, Forecasts>>>();
    return Promise.all(
      keys.map((key) => {
        const period = periodKey(key.period);
        if (!requests.has(period)) requests.set(period, carbon.allRegions(key.period));
        return requests.get(period)!.then((byRegion) => byRegion.get(key.regionId) ?? new Map(), (error: Error) => error);
      }),
    );
  };
  const carbonLoader = new DataLoader<CarbonKey, Forecasts, string>(regionsByPeriod, {
    cacheKeyFn: (key) => `${key.regionId} ${periodKey(key.period)}`,
  });

  return { now, octopus, rates, carbon: carbonLoader };
}
