// Runs one 14-region query twice against the recorded responses, with DataLoader off and on,
// and prints how many upstream requests each run made per endpoint.
import { graphql } from 'graphql';
import { createContext } from '../src/context';
import { countingFetch, DAY_QUERY, FIXTURE_DATES, FIXTURE_NOW, FIXTURE_PRODUCT, fixtureFetch } from '../src/fixtures';
import { schema } from '../src/schema';

const date = FIXTURE_DATES[1];
const runs: { counts: Record<string, number>; data: string }[] = [];

for (const batching of [false, true]) {
  const { fetch, counts } = countingFetch(fixtureFetch());
  const contextValue = createContext({ fetch, now: FIXTURE_NOW, batching });
  const result = await graphql({ schema, source: DAY_QUERY, variableValues: { code: FIXTURE_PRODUCT, date }, contextValue });
  if (result.errors) throw new Error(JSON.stringify(result.errors, null, 2));
  runs.push({ counts, data: JSON.stringify(result.data) });
}

const [off, on] = runs;
const regions: { day: { halfHours: unknown[] } }[] = JSON.parse(on.data).product.regions;
const row = (cells: string[]) => console.log(cells[0].padEnd(32) + cells.slice(1).map((c) => c.padStart(16)).join(''));
console.log(`Query: ${FIXTURE_PRODUCT}, ${date} (Europe/London), halfHours + cheapestWindow(minutes: 120)`);
console.log(`Result: ${regions.length} regions x ${regions[0].day.halfHours.length} half-hours\n`);
row(['Upstream requests', 'DataLoader off', 'DataLoader on']);
for (const source of Object.keys(off.counts)) row([source, `${off.counts[source]}`, `${on.counts[source] ?? 0}`]);
console.log(`\nSame response data from both runs: ${off.data === on.data ? 'yes' : 'no'}`);
if (off.data !== on.data) process.exitCode = 1;
