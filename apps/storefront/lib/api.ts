import 'server-only';

/**
 * The storefront's only way to the backend: JSON over HTTP to the API gateway
 * (GATEWAY_URL), which routes /identity, /catalog, /cms and /studio to the
 * services. Server-side only: the gateway key never reaches the browser.
 */
const GATEWAY_URL = (process.env['GATEWAY_URL'] ?? 'http://localhost:4000').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env['GATEWAY_TIMEOUT_MS']) || 30_000;

/** A failed backend call. `name` is the backend's error name when it sent one (e.g. InvalidCredentialsError). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorName?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  const key = process.env['GATEWAY_API_KEY'];
  if (key) h['x-api-key'] = key;
  if (json) h['content-type'] = 'application/json';
  return h;
}

/** Raw request, for replies that are not JSON (the ZIP export). */
export async function apiFetch(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const json = init.body !== undefined;
  let res: Response;
  try {
    res = await fetch(`${GATEWAY_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: headers(json),
      body: json ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ApiError(503, `The backend is not reachable at ${GATEWAY_URL} (${(error as Error).message}). Start it with "pnpm dev:services".`);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string; name?: string } | null;
    throw new ApiError(res.status, body?.error ?? `Backend replied ${res.status}`, body?.name);
  }
  return res;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await apiFetch(path, { method, body });
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const api = {
  get: <T>(path: string) => call<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => call<T>('POST', path, body),
  put: <T>(path: string, body: unknown = {}) => call<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown = {}) => call<T>('PATCH', path, body),
  delete: <T>(path: string) => call<T>('DELETE', path),
};

/** Encodes one path segment (store ids, emails). */
export const seg = (value: string) => encodeURIComponent(value);

/** Returns null for a 404 instead of throwing. */
export async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
