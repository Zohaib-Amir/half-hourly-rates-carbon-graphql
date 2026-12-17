import { GraphQLError } from 'graphql';

/** Error classes from octopus-energy/public-conventions, conventions/graphql.md. */
export type ErrorClass = 'NOT_FOUND' | 'SERVICE_AVAILABILITY' | 'VALIDATION';

export const apiError = (errorClass: ErrorClass, message: string, extra: object = {}) =>
  new GraphQLError(message, { extensions: { errorClass, ...extra } });

export const validationError = (inputPath: string[], message: string) =>
  apiError('VALIDATION', 'Invalid inputs', { validationErrors: [{ inputPath, message }] });

/** The subset of `fetch` the clients use, so tests can pass a stub. */
export type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** GET JSON. Failures are classified by status code only, never by message text. */
export async function getJson<T>(fetchFn: Fetch, url: string, timeoutMs: number): Promise<T> {
  const { host, pathname } = new URL(url);
  let response: Response;
  try {
    response = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw apiError('SERVICE_AVAILABILITY', `${host} failed or took over ${timeoutMs} ms`);
  }
  if (response.status === 404) throw apiError('NOT_FOUND', `${pathname} was not found on ${host}`);
  if (!response.ok) throw apiError('SERVICE_AVAILABILITY', `${host} returned ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch {
    throw apiError('SERVICE_AVAILABILITY', `${host} returned an unreadable body`);
  }
}
