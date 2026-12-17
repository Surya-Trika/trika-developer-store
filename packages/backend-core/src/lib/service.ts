import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { env, portFor, type ServiceName } from './env';
import { HttpError } from './errors';

/** Header every internal call carries when INTERNAL_API_TOKEN is set. */
export const INTERNAL_TOKEN_HEADER = 'x-internal-token';

/**
 * A Fastify app with the conventions every service shares: JSON errors,
 * /health, and (when INTERNAL_API_TOKEN is set) a shared-token check so only
 * the gateway and the other services can call it.
 */
export function createService(name: ServiceName): FastifyInstance {
  const app = Fastify({
    logger: { level: env('LOG_LEVEL', 'info') as string, base: { service: name } },
    bodyLimit: 2 * 1024 * 1024,
  });

  const token = name === 'gateway' ? undefined : env('INTERNAL_API_TOKEN');
  app.addHook('onRequest', async (request, reply) => {
    if (!token || request.url === '/health') return;
    if (request.headers[INTERNAL_TOKEN_HEADER] !== token) {
      await reply.code(401).send({ error: 'Missing or wrong internal token' });
    }
  });

  app.get('/health', async () => ({ service: name, ok: true }));

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.status).send({ error: error.message, ...(error.errorName ? { name: error.errorName } : {}) });
    }
    if (error instanceof ZodError) return reply.code(400).send({ error: error.issues[0]?.message ?? 'Invalid request' });
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (error as Error).message });
    request.log.error(error);
    return reply.code(500).send({ error: (error as Error).message || 'Internal error' });
  });

  return app;
}

/** Starts the service and closes it cleanly (with the given cleanup) on Ctrl+C or a stop signal. */
export async function startService(app: FastifyInstance, name: ServiceName, onClose?: () => Promise<void>): Promise<void> {
  const shutdown = async () => {
    await app.close().catch(() => undefined);
    await onClose?.().catch(() => undefined);
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  // Localhost unless HOST says otherwise (set HOST=0.0.0.0 in containers): the services trust each other's calls.
  await app.listen({ port: portFor(name), host: env('HOST', '127.0.0.1') });
}
