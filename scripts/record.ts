// Re-records fixtures/ by running the queries the tests use against the live public APIs.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { graphql } from 'graphql';
import { createContext } from '../src/context';
import * as fixtures from '../src/fixtures';
import type { Fetch } from '../src/http';
import { schema } from '../src/schema';

const { DAY_QUERY, FIXTURE_DATES, FIXTURE_NOW, FIXTURE_PRODUCT, FIXTURES_DIR, UNKNOWN_PRODUCT } = fixtures;
const responses: fixtures.Manifest['responses'] = {};

const recordingFetch: Fetch = async (url, init) => {
  const response = await fetch(url, init);
  const body = await response.text();
  const { hostname, pathname, search } = new URL(url);
  const folder = hostname.split('.')[1];
  const name = (pathname + search)
    .replace(/\/v1\/|electricity-tariffs\/|standard-unit-rates\/|period_(from|to)=/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_|_$/g, '');
  mkdirSync(new URL(`${folder}/`, FIXTURES_DIR), { recursive: true });
  writeFileSync(new URL(`${folder}/${name}.json`, FIXTURES_DIR), body);
  responses[url] = { status: response.status, file: `${folder}/${name}.json` };
  return new Response(body, { status: response.status });
};

async function run(source: string, variableValues: Record<string, unknown>, batching = true) {
  const contextValue = createContext({ fetch: recordingFetch, now: FIXTURE_NOW, batching });
  const result = await graphql({ schema, source, variableValues, contextValue });
  for (const error of result.errors ?? []) console.log(`${error.extensions.errorClass}: ${error.message}`);
}

rmSync(FIXTURES_DIR, { recursive: true, force: true });
for (const date of FIXTURE_DATES) await run(DAY_QUERY, { code: FIXTURE_PRODUCT, date });
// Per-region carbon responses, for `npm run calls` with batching off.
await run(DAY_QUERY, { code: FIXTURE_PRODUCT, date: FIXTURE_DATES[1] }, false);
await run('query ($code: String!) { product(code: $code) { code } }', { code: UNKNOWN_PRODUCT });

const about =
  'Responses recorded by scripts/record.ts from the public Octopus Energy REST API and the ' +
  'NESO Carbon Intensity API (CC BY 4.0). Historical sample data, not current prices.';
const manifest: fixtures.Manifest = { recordedAt: new Date().toISOString(), about, responses };
writeFileSync(new URL('manifest.json', FIXTURES_DIR), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Recorded ${Object.keys(responses).length} responses into fixtures/`);
