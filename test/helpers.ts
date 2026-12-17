import { graphql } from 'graphql';
import { createContext, type ContextOptions } from '../src/context';
import { FIXTURE_NOW, fixtureFetch } from '../src/fixtures';
import { schema } from '../src/schema';

// Loosely typed on purpose: tests assert on the JSON a client would receive.
export interface JsonResult {
  data?: any;
  errors?: any[];
}

/** Runs a query offline against the recorded responses and returns the response JSON. */
export async function execute(
  source: string,
  variableValues: Record<string, unknown> = {},
  options: Partial<ContextOptions> = {},
): Promise<JsonResult> {
  const contextValue = createContext({ fetch: fixtureFetch(), now: FIXTURE_NOW, ...options });
  const result = await graphql({ schema, source, variableValues, contextValue });
  return JSON.parse(JSON.stringify(result));
}
