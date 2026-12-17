import { describe, expect, it } from 'vitest';
import { CARBON_API } from '../src/carbon';
import { countingFetch, DAY_QUERY, FIXTURE_PRODUCT, fixtureFetch, UNKNOWN_PRODUCT } from '../src/fixtures';
import type { Fetch } from '../src/http';
import { execute } from './helpers';

// Error shape from octopus-energy/public-conventions, conventions/graphql.md.
// Tests check extensions and paths only: message text is not meant to be parsed.

const dayQuery = (date: string, minutes: number) => `{
  product(code: "${FIXTURE_PRODUCT}") {
    regions(gspGroups: [_A]) {
      day(date: "${date}") { cheapestWindow(minutes: ${minutes}) { from } }
    }
  }
}`;

describe('errors', () => {
  it('returns a null product with NOT_FOUND for an unknown product code', async () => {
    const { data, errors } = await execute('query ($code: String!) { product(code: $code) { code } }', {
      code: UNKNOWN_PRODUCT,
    });

    expect(data.product).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors![0].path).toEqual(['product']);
    expect(errors![0].extensions).toEqual({ errorClass: 'NOT_FOUND' });
  });

  it('still returns prices when the carbon upstream fails, with SERVICE_AVAILABILITY errors', async () => {
    const recorded = fixtureFetch();
    const carbonDown: Fetch = async (url, init) =>
      url.startsWith(CARBON_API) ? new Response('Service Unavailable', { status: 503 }) : recorded(url, init);

    const { data, errors } = await execute(
      DAY_QUERY,
      { code: FIXTURE_PRODUCT, date: '2026-03-29', gspGroups: ['_A'] },
      { fetch: carbonDown },
    );

    const { halfHours, cheapestWindow } = data.product.regions[0].day;
    expect(halfHours).toHaveLength(46);
    for (const halfHour of halfHours) {
      expect(halfHour.unitRateIncVat).toEqual(expect.any(Number));
      expect(halfHour.carbonIntensity).toBeNull();
    }
    expect(cheapestWindow.averageUnitRateIncVat).toEqual(expect.any(Number));
    expect(errors).toHaveLength(46);
    for (const error of errors!) {
      expect(error.extensions).toEqual({ errorClass: 'SERVICE_AVAILABILITY' });
      expect(error.path.at(-1)).toBe('carbonIntensity');
    }
  });

  it('rejects minutes=45 with VALIDATION and inputPath ["minutes"] before calling upstream', async () => {
    const { fetch, counts } = countingFetch(fixtureFetch());

    const { data, errors } = await execute(dayQuery('2026-03-29', 45), {}, { fetch });

    expect(data.product.regions[0].day.cheapestWindow).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors![0].path).toEqual(['product', 'regions', 0, 'day', 'cheapestWindow']);
    expect(errors![0].extensions.errorClass).toBe('VALIDATION');
    expect(errors![0].extensions.validationErrors).toEqual([
      { inputPath: ['minutes'], message: expect.any(String) },
    ]);
    expect(counts['Octopus standard-unit-rates']).toBeUndefined();
  });

  it.each(['2026-02-30', '2026-13-01', '29/03/2026'])('rejects date %s with VALIDATION and inputPath ["date"]', async (date) => {
    const { data, errors } = await execute(dayQuery(date, 60));

    expect(data.product.regions[0].day).toBeNull();
    expect(errors![0].extensions.errorClass).toBe('VALIDATION');
    expect(errors![0].extensions.validationErrors[0].inputPath).toEqual(['date']);
  });
});
