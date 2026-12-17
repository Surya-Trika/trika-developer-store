import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from '@trika/backend-core';

/**
 * Deployer settings, all from the environment. Defaults suit local
 * development: tenants answer on <store>.localhost through Traefik on :8088.
 */
const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

export const config = {
  /** Every tenant is reachable at <store-id>.<base domain> straight away. */
  baseDomain: (env('TENANT_BASE_DOMAIN', 'localhost') as string).toLowerCase().replace(/^\.+|\.+$/g, ''),
  /** What a client's own domain must point to: a CNAME target and/or the tenant host's public IPs. */
  cnameTarget: env('TENANT_CNAME_TARGET')?.toLowerCase().replace(/\.$/, ''),
  publicIps: list(env('TENANT_PUBLIC_IPS')),
  /** HTTPS through Traefik's Let's Encrypt resolver (production). Off: plain HTTP (local). */
  tls: env('TENANT_TLS') === 'on',
  certResolver: env('TENANT_CERT_RESOLVER', 'le') as string,
  /** The port Traefik answers on, for the links shown to clients (8088 locally; 80/443 in production). */
  publicPort: env('TENANT_PUBLIC_PORT', env('TENANT_TLS') === 'on' ? '443' : '8088') as string,
  /** The Docker network Traefik and the tenant containers share. Platform services are not on it. */
  network: env('TENANT_NETWORK', 'trika-tenants') as string,
  memory: env('TENANT_MEMORY', '512m') as string,
  cpus: env('TENANT_CPUS', '0.5') as string,
  /** Built-in demo stores get containers too only when this is on. */
  deployDemoStores: env('DEPLOY_DEMO_STORES') === 'on',
  /** Images kept per tenant (the newest), for quick restarts and inspection. */
  keepImages: Math.max(1, Number(env('DEPLOY_KEEP_IMAGES', '5')) || 5),
  /** Builds that may run at once. Each `next build` uses about one CPU. */
  concurrency: Math.max(1, Number(env('DEPLOY_CONCURRENCY', '2')) || 2),
  /** How long a new container may take to report healthy before the deploy fails. */
  healthTimeoutMs: Math.max(10_000, Number(env('DEPLOY_HEALTH_TIMEOUT_MS', '120000')) || 120_000),
  /** Re-checks every store against what is running, so a missed event is caught up. */
  reconcileEveryMs: Math.max(30_000, Number(env('DEPLOY_RECONCILE_MS', '300000')) || 300_000),
  workDir: env('DEPLOYER_WORK_DIR', path.join(tmpdir(), 'trika-deployer')) as string,
  /** Off: the API answers, but nothing is built or run (CI, or a host without Docker). */
  workerEnabled: env('DEPLOYER_WORKER') !== 'off',
};

/** Image and container names for a tenant. Store ids are [a-z0-9-], valid in both. */
export const imageRepo = (storeId: string) => `trika-tenant/${storeId}`;
export const imageTag = (storeId: string, version: number) => `${imageRepo(storeId)}:v${version}`;
export const defaultHost = (storeId: string) => `${storeId}.${config.baseDomain}`;
export const publicUrl = (host: string) => {
  const scheme = config.tls ? 'https' : 'http';
  const port = (config.tls && config.publicPort === '443') || (!config.tls && config.publicPort === '80') ? '' : `:${config.publicPort}`;
  return `${scheme}://${host}${port}`;
};
