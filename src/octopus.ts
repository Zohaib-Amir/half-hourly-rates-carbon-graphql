import { apiError, getJson, type Fetch } from './http';
import { iso, type Period } from './time';

// Public, unauthenticated endpoints of the Octopus Energy REST API.
export const OCTOPUS_API = 'https://api.octopus.energy/v1';
export const MAX_PAGES = 10;

export interface UnitRate { value_inc_vat: number; valid_from: string; valid_to: string | null }

export interface Product {
  code: string;
  display_name: string;
  /** Keyed by GSP group (_A to _P), then by payment method. */
  single_register_electricity_tariffs?: Record<string, Record<string, { code: string }>>;
}

export function octopusClient(fetchFn: Fetch, timeoutMs: number) {
  /** Follows `next` links to the last page, and gives up after MAX_PAGES. */
  async function allPages<T>(url: string): Promise<T[]> {
    const results: T[] = [];
    let next: string | null = url;
    for (let page = 1; next; page++) {
      if (page > MAX_PAGES) throw apiError('SERVICE_AVAILABILITY', `Stopped after ${MAX_PAGES} pages of ${url}`);
      const body: { next: string | null; results: T[] } = await getJson(fetchFn, next, timeoutMs);
      results.push(...body.results);
      next = body.next;
    }
    return results;
  }
  const segment = encodeURIComponent;

  return {
    product: (code: string) => getJson<Product>(fetchFn, `${OCTOPUS_API}/products/${segment(code)}/`, timeoutMs),

    gspGroups: async () =>
      (await allPages<{ group_id: string }>(`${OCTOPUS_API}/industry/grid-supply-points/`)).map((p) => p.group_id),

    /** Newest first, as the API returns them. */
    unitRates: (productCode: string, tariffCode: string, { from, to }: Period) =>
      allPages<UnitRate>(
        `${OCTOPUS_API}/products/${segment(productCode)}/electricity-tariffs/${segment(tariffCode)}` +
          `/standard-unit-rates/?period_from=${iso(from)}&period_to=${iso(to)}`,
      ),
  };
}
