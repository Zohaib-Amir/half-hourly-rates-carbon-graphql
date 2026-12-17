import { buildSchema, type GraphQLObjectType } from 'graphql';
import type { Forecasts } from './carbon';
import type { Context } from './context';
import { apiError, validationError } from './http';
import type { Product, UnitRate } from './octopus';
import { GSP_GROUPS, isGspGroup, type GspGroup } from './regions';
import { halfHoursIn, isCalendarDate, iso, londonDay, type Period } from './time';

export const typeDefs = /* GraphQL */ `
  type Query {
    "An Octopus Energy product by code, such as AGILE-24-10-01."
    product(code: String!): Product
  }

  type Product {
    code: String!
    displayName: String!
    "Defaults to every group listed by /v1/industry/grid-supply-points/."
    regions(gspGroups: [GspGroup!]): [Region!]
  }

  "Grid supply point group, as listed by /v1/industry/grid-supply-points/."
  enum GspGroup { ${Object.keys(GSP_GROUPS).join(' ')} }

  type Region {
    gspGroup: GspGroup!
    "Single-register electricity tariff for this group."
    tariffCode: String
    "NESO Carbon Intensity region for this group. This project's own mapping."
    carbonRegion: CarbonRegion!
    "One Europe/London calendar date, as YYYY-MM-DD."
    day(date: String!): Day
  }

  type CarbonRegion { id: Int!, name: String! }

  """
  A Europe/London day as a half-open UTC period [from, to).
  It has 46 half-hours when the clocks go forward and 50 when they go back.
  """
  type Day {
    date: String!
    from: String!
    to: String!
    halfHours: [HalfHour!]
    """
    The run of half-hours with the lowest mean unit rate that starts at or after the request
    time. minutes must be a positive multiple of 30. Null if no run of that length fits.
    """
    cheapestWindow(minutes: Int!): Window
  }

  "A half-open UTC period [from, to)."
  type HalfHour {
    from: String!
    to: String!
    "Pence per kWh including VAT. Null if the tariff has no rate for this half-hour."
    unitRateIncVat: Float
    "NESO regional forecast in gCO2/kWh. Null, with an error, if NESO is unavailable."
    carbonIntensity: Int
  }

  "A half-open UTC period [from, to)."
  type Window {
    from: String!
    to: String!
    averageUnitRateIncVat: Float!
    "Mean NESO forecast over the window. Only fetched when asked for."
    averageCarbonIntensity: Float
  }
`;

interface RegionSource { gspGroup: GspGroup; productCode: string; tariffCode: string | null }
interface DaySource extends Period { date: string; region: RegionSource & { tariffCode: string } }
interface HalfHourSource extends Period { unitRateIncVat: number | null; carbon: Forecasts | Error }
interface WindowSource extends Period { averageUnitRateIncVat: number; day: DaySource }
type Resolver = (source: any, args: any, ctx: Context) => unknown;

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const periodFields = { from: (p: Period) => iso(p.from), to: (p: Period) => iso(p.to) };

const ratesFor = (day: DaySource, ctx: Context) =>
  ctx.rates.load({ productCode: day.region.productCode, tariffCode: day.region.tariffCode, period: day });

const carbonFor = (day: DaySource, ctx: Context) =>
  ctx.carbon.load({ regionId: GSP_GROUPS[day.region.gspGroup].regionId, period: day });

/** The rate covering a whole half-hour. Works for half-hourly and open-ended rates alike. */
const rateAt = (rates: UnitRate[], { from, to }: Period) =>
  rates.find((r) => Date.parse(r.valid_from) <= +from && (r.valid_to === null || Date.parse(r.valid_to) >= +to))
    ?.value_inc_vat ?? null;

/** Lowest mean rate over `length` consecutive slots. A slot without a rate breaks a run. */
function cheapestRun(slots: (Period & { rate: number | null })[], length: number) {
  let best: (Period & { average: number }) | null = null;
  for (let start = 0; start + length <= slots.length; start++) {
    const run = slots.slice(start, start + length);
    if (run.some((slot) => slot.rate === null)) continue;
    const average = mean(run.map((slot) => slot.rate as number));
    if (!best || average < best.average) best = { from: run[0].from, to: run[length - 1].to, average };
  }
  return best;
}

const resolvers: Record<string, Record<string, Resolver>> = {
  Query: {
    product: (_root, { code }: { code: string }, ctx) => ctx.octopus.product(code),
  },
  Product: {
    displayName: (product: Product) => product.display_name,
    regions: async (product: Product, args: { gspGroups?: GspGroup[] | null }, ctx) => {
      const groups = args.gspGroups ?? (await ctx.octopus.gspGroups()).filter(isGspGroup);
      return groups.map((gspGroup): RegionSource => {
        const tariffs = product.single_register_electricity_tariffs?.[gspGroup];
        const tariff = tariffs && (tariffs.direct_debit_monthly ?? Object.values(tariffs)[0]);
        return { gspGroup, productCode: product.code, tariffCode: tariff?.code ?? null };
      });
    },
  },
  Region: {
    carbonRegion: ({ gspGroup }: RegionSource) => ({ id: GSP_GROUPS[gspGroup].regionId, name: GSP_GROUPS[gspGroup].name }),
    day: (region: RegionSource, { date }: { date: string }): DaySource => {
      if (!isCalendarDate(date)) throw validationError(['date'], 'Must be a date as YYYY-MM-DD');
      const { tariffCode } = region;
      if (!tariffCode) throw apiError('NOT_FOUND', `${region.productCode} has no tariff for ${region.gspGroup}`);
      return { date, ...londonDay(date), region: { ...region, tariffCode } };
    },
  },
  Day: {
    ...periodFields,
    halfHours: async (day: DaySource, _args, ctx): Promise<HalfHourSource[]> => {
      // A carbon outage must not hide prices: keep its error and raise it on carbon fields only.
      const [rates, carbon] = await Promise.all([
        ratesFor(day, ctx),
        carbonFor(day, ctx).catch((error: Error) => error),
      ]);
      return halfHoursIn(day).map((slot) => ({ ...slot, unitRateIncVat: rateAt(rates, slot), carbon }));
    },
    cheapestWindow: async (day: DaySource, { minutes }: { minutes: number }, ctx): Promise<WindowSource | null> => {
      if (minutes <= 0 || minutes % 30 !== 0) throw validationError(['minutes'], 'Must be a positive multiple of 30');
      const rates = await ratesFor(day, ctx);
      const slots = halfHoursIn(day)
        .filter((slot) => slot.from.getTime() >= ctx.now.getTime())
        .map((slot) => ({ ...slot, rate: rateAt(rates, slot) }));
      const best = cheapestRun(slots, minutes / 30);
      return best && { from: best.from, to: best.to, averageUnitRateIncVat: best.average, day };
    },
  },
  HalfHour: {
    ...periodFields,
    carbonIntensity: (slot: HalfHourSource) => {
      if (slot.carbon instanceof Error) throw slot.carbon;
      return slot.carbon.get(slot.from.getTime()) ?? null;
    },
  },
  Window: {
    ...periodFields,
    averageCarbonIntensity: async (window: WindowSource, _args, ctx) => {
      const forecasts = await carbonFor(window.day, ctx);
      const values = halfHoursIn(window).map((slot) => forecasts.get(slot.from.getTime()));
      return values.every((value) => value !== undefined) ? mean(values as number[]) : null;
    },
  },
};

export const schema = buildSchema(typeDefs);
for (const [typeName, fields] of Object.entries(resolvers)) {
  const type = schema.getType(typeName) as GraphQLObjectType;
  for (const [fieldName, resolve] of Object.entries(fields)) type.getFields()[fieldName].resolve = resolve;
}
