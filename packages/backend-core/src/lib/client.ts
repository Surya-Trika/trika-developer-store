import { env, SERVICES, type ServiceName } from './env';
import { HttpError } from './errors';
import { INTERNAL_TOKEN_HEADER } from './service';

export interface ServiceClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}

/** JSON client for calling another service directly (not through the gateway). */
export function serviceClient(service: ServiceName): ServiceClient {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const headers: Record<string, string> = {};
    const token = env('INTERNAL_API_TOKEN');
    if (token) headers[INTERNAL_TOKEN_HEADER] = token;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${SERVICES[service].url()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(Number(env('SERVICE_TIMEOUT_MS', '30000'))),
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      const body = data as { error?: string; name?: string } | null;
      throw new HttpError(res.status, body?.error ?? `${service} replied ${res.status}`, body?.name);
    }
    return data as T;
  };
  return {
    get: (path) => call('GET', path),
    post: (path, body) => call('POST', path, body ?? {}),
    put: (path, body) => call('PUT', path, body ?? {}),
    patch: (path, body) => call('PATCH', path, body ?? {}),
    delete: (path) => call('DELETE', path),
  };
}
