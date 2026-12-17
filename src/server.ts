// Interface layer: the only place that reads the clock or chooses live or recorded upstreams.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { graphql } from 'graphql';
import { createContext } from './context';
import { FIXTURE_NOW, fixtureFetch } from './fixtures';
import { schema } from './schema';

const live = process.env.LIVE === '1';
const port = Number(process.env.PORT ?? 4000);
const page = readFileSync(new URL('./graphiql.html', import.meta.url), 'utf8');
const upstream = live ? fetch : fixtureFetch();

createServer(async (request, response) => {
  if (request.method === 'GET') return response.writeHead(200, { 'content-type': 'text/html' }).end(page);
  let body = '';
  for await (const chunk of request) body += chunk;
  let params: { query?: string; variables?: Record<string, unknown>; operationName?: string } = {};
  try {
    params = JSON.parse(body);
  } catch {
    return response.writeHead(400).end('Expected a JSON body');
  }
  const result = await graphql({
    schema,
    source: params.query ?? '',
    variableValues: params.variables,
    operationName: params.operationName,
    contextValue: createContext({ fetch: upstream, now: live ? new Date() : FIXTURE_NOW }),
  });
  // Always 200 with a JSON body, errors included, as the conventions describe.
  response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
}).listen(port, () => {
  console.log(`GraphiQL on http://localhost:${port}/ using ${live ? 'the live public APIs' : 'recorded responses'}`);
});
