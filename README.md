# half-hourly-rates-carbon-graphql

A GraphQL server (graphql-js, DataLoader, TypeScript) that joins half-hourly unit rates from the public [Octopus Energy REST API](https://developer.oegb-kraken.energy/guides/rest/api-endpoints/) with [NESO Carbon Intensity](https://carbon-intensity.github.io/api-definitions/) regional forecasts per GSP group, plus `cheapestWindow(minutes)`, in `src/schema.ts`.

It is a schema-design exercise over public REST sources, not a replacement for Kraken's [GraphQL API](https://developer.oegb-kraken.energy/graphql/reference/queries), which has `applicableRates` and `getProjectedRegionalCarbonIntensity`, nor a claim about how it works.

Errors follow [public-conventions graphql.md](https://github.com/octopus-energy/public-conventions/blob/main/conventions/graphql.md) (`extensions.errorClass`), not the public API guide's `errorType`. It scopes `VALIDATION` to mutations; using it for bad query arguments is my call. Periods are `[from, to)` in UTC, and "now" is injected.

## Run

```sh
npm install && npm test   # offline, no keys
npm run calls
LIVE=1 npm start          # GraphiQL on localhost:4000, live APIs
```

## Output of `npm run calls`

```
Query: AGILE-24-10-01, 2026-10-25 (Europe/London), halfHours + cheapestWindow(minutes: 120)
Result: 14 regions x 50 half-hours

Upstream requests                 DataLoader off   DataLoader on
Octopus products                               1               1
Octopus grid-supply-points                     1               1
Octopus standard-unit-rates                   28              14
NESO regional carbon intensity                14               1

Same response data from both runs: yes
```

Batching merges carbon requests; caching dedupes rate requests shared by `halfHours` and `cheapestWindow`.

## Data

`fixtures/` holds responses recorded on 2026-12-16 (UTC) from [/v1/products/AGILE-24-10-01/](https://api.octopus.energy/v1/products/AGILE-24-10-01/), its `standard-unit-rates/`, [/v1/industry/grid-supply-points/](https://api.octopus.energy/v1/industry/grid-supply-points/) and NESO `/regional/intensity/`. `fixtures/manifest.json` lists every URL. Prices are historical sample data for the 2026 clock-change days, not current prices. Carbon data: NESO, CC BY 4.0. `npm run record` re-records.

The GSP group to NESO region table (`src/regions.ts`) is this project's own, matched by DNO licence area, not an official mapping.

## Rough edges

- A carbon outage yields one error per half-hour.
- NESO returns a period before `from` and an undocumented region 18 (both dropped); live data may drift from the recordings.
- Next: cache published rates across requests; GSP group lookup by postcode.
