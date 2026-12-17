import { describe, expect, it } from 'vitest';
import { CARBON_API, carbonClient } from '../src/carbon';
import { fixtureFetch } from '../src/fixtures';
import type { Fetch } from '../src/http';
import { MAX_PAGES, octopusClient } from '../src/octopus';
import { londonDay } from '../src/time';

const serviceAvailability = { extensions: { errorClass: 'SERVICE_AVAILABILITY' } };

describe('Octopus client', () => {
  const period = londonDay('2026-03-29');
  const rate = (from: string) => ({ value_inc_vat: 10, valid_from: from, valid_to: null });

  it('follows `next` links to the last page', async () => {
    const requested: string[] = [];
    const twoPages: Fetch = async (url) => {
      requested.push(url);
      return url.endsWith('&page=2')
        ? Response.json({ next: null, results: [rate('2026-03-29T00:00:00Z')] })
        : Response.json({ next: `${url}&page=2`, results: [rate('2026-03-29T00:30:00Z')] });
    };

    const rates = await octopusClient(twoPages, 1000).unitRates('PRODUCT', 'TARIFF', period);

    expect(rates).toEqual([rate('2026-03-29T00:30:00Z'), rate('2026-03-29T00:00:00Z')]);
    expect(requested).toHaveLength(2);
  });

  it(`stops with SERVICE_AVAILABILITY after ${MAX_PAGES} pages`, async () => {
    let requests = 0;
    const endless: Fetch = async (url) => {
      requests += 1;
      return Response.json({ next: `${url}&more`, results: [] });
    };

    await expect(octopusClient(endless, 1000).unitRates('PRODUCT', 'TARIFF', period)).rejects.toMatchObject(
      serviceAvailability,
    );
    expect(requests).toBe(MAX_PAGES);
  });

  it('gives up with SERVICE_AVAILABILITY when a request exceeds the timeout', async () => {
    const hanging: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)));

    await expect(octopusClient(hanging, 20).product('AGILE-24-10-01')).rejects.toMatchObject(serviceAvailability);
  });
});

describe('NESO carbon client', () => {
  it('drops the half-hour before `from` and region 18 that the live API returns', async () => {
    const period = londonDay('2026-03-29');
    const recording = await fixtureFetch()(`${CARBON_API}/regional/intensity/2026-03-29T00:00Z/2026-03-29T23:00Z`);
    const raw = await recording.json();

    const byRegion = await carbonClient(fixtureFetch(), 1000).allRegions(period);

    // The recording contains both, so it is the client that removes them.
    expect(raw.data[0].from).toBe('2026-03-28T23:30Z');
    expect(raw.data[0].regions.map((region: { regionid: number }) => region.regionid)).toContain(18);
    expect([...byRegion.keys()].sort((a, b) => a - b)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1));
    for (const forecasts of byRegion.values()) {
      expect(forecasts.size).toBe(46);
      expect(Math.min(...forecasts.keys())).toBe(period.from.getTime());
    }
  });

  it('trims the single-region endpoint the same way', async () => {
    const period = londonDay('2026-10-25');

    const forecasts = await carbonClient(fixtureFetch(), 1000).region(10, period);

    expect(forecasts.size).toBe(50);
    expect(Math.min(...forecasts.keys())).toBe(period.from.getTime());
  });
});
