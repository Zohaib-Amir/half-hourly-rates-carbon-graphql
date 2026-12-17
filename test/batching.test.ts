import { describe, expect, it } from 'vitest';
import { countingFetch, DAY_QUERY, FIXTURE_PRODUCT, fixtureFetch } from '../src/fixtures';
import { execute } from './helpers';

const CARBON = 'NESO regional carbon intensity';
const RATES = 'Octopus standard-unit-rates';

describe('upstream requests for one 14-region query', () => {
  // DAY_QUERY asks every region for halfHours and cheapestWindow, which both need the same rates.
  const variables = { code: FIXTURE_PRODUCT, date: '2026-10-25' };

  it('makes 1 carbon request with batching on and 14 with it off, with identical results', async () => {
    const off = countingFetch(fixtureFetch());
    const on = countingFetch(fixtureFetch());

    const resultOff = await execute(DAY_QUERY, variables, { fetch: off.fetch, batching: false });
    const resultOn = await execute(DAY_QUERY, variables, { fetch: on.fetch, batching: true });

    expect(on.counts[CARBON]).toBe(1);
    expect(off.counts[CARBON]).toBe(14);
    expect(resultOn.errors).toBeUndefined();
    expect(resultOn).toEqual(resultOff);
  });

  it('fetches rates once per tariff and period even when two fields need them', async () => {
    const off = countingFetch(fixtureFetch());
    const on = countingFetch(fixtureFetch());

    await execute(DAY_QUERY, variables, { fetch: off.fetch, batching: false });
    await execute(DAY_QUERY, variables, { fetch: on.fetch, batching: true });

    expect(on.counts[RATES]).toBe(14);
    expect(off.counts[RATES]).toBe(28);
  });

  it('makes one carbon request per distinct period', async () => {
    const { fetch, counts } = countingFetch(fixtureFetch());
    const twoDays = `{
      product(code: "${FIXTURE_PRODUCT}") {
        regions {
          spring: day(date: "2026-03-29") { halfHours { carbonIntensity } }
          autumn: day(date: "2026-10-25") { halfHours { carbonIntensity } }
        }
      }
    }`;

    const { errors } = await execute(twoDays, {}, { fetch });

    expect(errors).toBeUndefined();
    expect(counts[CARBON]).toBe(2);
    expect(counts[RATES]).toBe(28);
  });
});
