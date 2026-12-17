import { describe, expect, it } from 'vitest';
import { CARBON_API } from '../src/carbon';
import { fixtureFetch } from '../src/fixtures';
import { OCTOPUS_API } from '../src/octopus';
import { GSP_GROUPS } from '../src/regions';

describe('GSP group to NESO region table', () => {
  it('maps all 14 GSP groups to distinct regions 1 to 14', () => {
    const regionIds = Object.values(GSP_GROUPS).map((region) => region.regionId);

    expect(regionIds).toHaveLength(14);
    expect(new Set(regionIds).size).toBe(14);
    expect([...regionIds].sort((a, b) => a - b)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
  });

  it('covers exactly the groups in the recorded grid-supply-points response', async () => {
    const response = await fixtureFetch()(`${OCTOPUS_API}/industry/grid-supply-points/`);

    const { results } = await response.json();

    expect(results.map((point: { group_id: string }) => point.group_id)).toEqual(Object.keys(GSP_GROUPS));
  });

  it("uses each region's shortname from the recorded NESO response", async () => {
    const response = await fixtureFetch()(`${CARBON_API}/regional/intensity/2026-03-29T00:00Z/2026-03-29T23:00Z`);

    const { data } = await response.json();

    const names = new Map(
      data[0].regions.map((region: { regionid: number; shortname: string }) => [region.regionid, region.shortname]),
    );
    for (const { regionId, name } of Object.values(GSP_GROUPS)) expect(names.get(regionId)).toBe(name);
  });
});
