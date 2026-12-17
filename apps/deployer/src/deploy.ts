import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { env, getAdapterSettings, HttpError, INTERNAL_TOKEN_HEADER, SERVICES, serviceClient } from '@trika/backend-core';
import type { StoreConfig } from '@trika/page-schema';
import { config, defaultHost, imageRepo, imageTag } from './config';
import {
  docker,
  DockerError,
  ensureNetwork,
  healthOf,
  imageExists,
  listContainers,
  listImages,
  logsTail,
  removeContainer,
  removeImage,
} from './docker';
import { domains } from './domains';
import { forgetState, readState, recordDeploy, updateState } from './state';

/**
 * One tenant = one container. A deploy:
 *   1. fetches the store's export zip from studio (the same zip a client downloads),
 *   2. builds it into trika-tenant/<store>:v<site version> (skipped when that image exists),
 *   3. starts a new container with the store's platform settings and Traefik routing labels,
 *   4. waits for its health check, then removes the old container.
 * If the new container never turns healthy it is removed and the old one keeps serving.
 */

const LABEL_STORE = 'trika.store';
const LABEL_VERSION = 'trika.version';
const LABEL_MANAGED = 'trika.managed=deployer';
const BUILD_TIMEOUT_MS = 20 * 60_000;
/** Only the storefront's own settings reach the container: never the platform's internal tokens. */
const TENANT_ENV = /^(VTEX|KIBO)_[A-Z0-9_]+$/;

export const isDemoStore = (storeId: string) => ['atelier-demo', 'street-demo', 'vtex-demo', 'kibo-demo'].includes(storeId);

export class DeployError extends Error {
  constructor(
    message: string,
    readonly log: string | null = null,
  ) {
    super(message);
    this.name = 'DeployError';
  }
}

export async function getStore(storeId: string): Promise<StoreConfig | null> {
  try {
    // Straight from studio, not the Redis cache: a deploy must see the store as it is now.
    return await serviceClient('studio').get<StoreConfig>(`/stores/${encodeURIComponent(storeId)}`);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

export async function liveSiteVersion(storeId: string): Promise<number | null> {
  try {
    const site = await serviceClient('cms').get<{ version: number }>(`/stores/${encodeURIComponent(storeId)}/site`);
    return site.version;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/** The project zip and the site version it holds. */
async function fetchExport(storeId: string): Promise<{ zip: Uint8Array; version: number }> {
  const headers: Record<string, string> = {};
  const token = env('INTERNAL_API_TOKEN');
  if (token) headers[INTERNAL_TOKEN_HEADER] = token;
  const res = await fetch(`${SERVICES.studio.url()}/stores/${encodeURIComponent(storeId)}/export`, {
    headers,
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new DeployError(`Could not export the store: ${body?.error ?? `studio replied ${res.status}`}`);
  }
  const version = Number(res.headers.get('x-site-version'));
  if (!Number.isInteger(version) || version < 1) throw new DeployError('The store has no published site yet');
  return { zip: new Uint8Array(await res.arrayBuffer()), version };
}

/** Unpacks the zip (its single top folder dropped) into dir. Refuses entries that would land outside it. */
async function extract(zipBytes: Uint8Array, dir: string): Promise<void> {
  const zip = await JSZip.loadAsync(zipBytes);
  const root = path.resolve(dir);
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const relative = entry.name.split('/').slice(1).join('/');
    if (!relative) continue;
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep)) throw new DeployError(`Unsafe path in the export: ${entry.name}`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await entry.async('uint8array'));
  }
}

/** The useful part of a failed build: the compiler's error lines, then how it ended. */
export function buildLog(output: string): string {
  const lines = output.split(/\r?\n/).map((l) => l.replace(/^#\d+ [\d.]+ /, '').trimEnd()).filter(Boolean);
  const errors = lines.filter((l) => /error|failed|cannot find|not assignable/i.test(l) && !/^\s*\d+ \|/.test(l));
  return [...new Set([...errors.slice(0, 30), ...lines.slice(-6)])].join('\n');
}

async function buildImage(storeId: string, version: number, zip: Uint8Array): Promise<string> {
  const tag = imageTag(storeId, version);
  const dir = path.join(config.workDir, `build-${storeId}-${randomBytes(4).toString('hex')}`);
  try {
    await extract(zip, dir);
    await docker(
      [
        'build',
        '--pull=false',
        '--label', `${LABEL_STORE}=${storeId}`,
        '--label', `${LABEL_VERSION}=${version}`,
        '--label', LABEL_MANAGED,
        '--tag', tag,
        dir,
      ],
      { timeoutMs: BUILD_TIMEOUT_MS },
    );
    return tag;
  } catch (error) {
    if (error instanceof DockerError) throw new DeployError('The storefront image did not build', buildLog(error.output));
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Traefik routing for one container. Router and service are named after the container, so old and new never clash during a swap. */
function traefikLabels(name: string, hosts: string[]): string[] {
  const id = `t-${name}`;
  const rule = hosts.map((h) => `Host(\`${h}\`)`).join(' || ');
  const labels = [
    'traefik.enable=true',
    `traefik.docker.network=${config.network}`,
    `traefik.http.routers.${id}.rule=${rule}`,
    `traefik.http.services.${id}.loadbalancer.server.port=3000`,
  ];
  if (config.tls) {
    labels.push(`traefik.http.routers.${id}.entrypoints=websecure`, `traefik.http.routers.${id}.tls.certresolver=${config.certResolver}`);
  } else {
    labels.push(`traefik.http.routers.${id}.entrypoints=web`);
  }
  return labels;
}

async function hostsFor(storeId: string): Promise<string[]> {
  const own = (await domains().list(storeId)).filter((d) => d.verified).map((d) => d.domain);
  return [...new Set([defaultHost(storeId), ...own])];
}

async function startContainer(storeId: string, version: number, image: string, hosts: string[]): Promise<string> {
  const name = `trika-${storeId}-v${version}-${randomBytes(3).toString('hex')}`;
  const { settings } = await getAdapterSettings(storeId);
  const lines = Object.entries(settings)
    .filter(([k, v]) => TENANT_ENV.test(k) && v !== undefined && v !== '')
    // An env file holds one value per line: a newline in a value would smuggle in another variable.
    .map(([k, v]) => `${k}=${String(v).replace(/[\r\n]/g, '')}`);
  // Secrets reach the container through a short-lived file (mode 0600), never the command line or the image.
  await mkdir(config.workDir, { recursive: true });
  const envFile = path.join(config.workDir, `${name}.env`);
  await writeFile(envFile, `${lines.join('\n')}\n`, { mode: 0o600 });
  try {
    await docker([
      'run', '--detach',
      '--name', name,
      '--network', config.network,
      '--restart', 'unless-stopped',
      '--env-file', envFile,
      '--label', `${LABEL_STORE}=${storeId}`,
      '--label', `${LABEL_VERSION}=${version}`,
      '--label', LABEL_MANAGED,
      ...traefikLabels(name, hosts).flatMap((l) => ['--label', l]),
      // Hardening: read-only root, no privileges, capped resources.
      '--read-only',
      '--tmpfs', '/tmp',
      '--tmpfs', '/app/.next/cache:uid=1000,gid=1000',
      '--security-opt', 'no-new-privileges',
      '--cap-drop', 'ALL',
      '--memory', config.memory,
      '--cpus', config.cpus,
      '--pids-limit', '256',
      // Check every 2s while starting, so a swap takes seconds, then every 30s.
      '--health-start-period', '90s',
      '--health-start-interval', '2s',
      image,
    ]);
  } catch (error) {
    await removeContainer(name);
    if (error instanceof DockerError) throw new DeployError('The storefront container did not start', error.message);
    throw error;
  } finally {
    await rm(envFile, { force: true }).catch(() => undefined);
  }
  return name;
}

async function waitHealthy(name: string): Promise<void> {
  const deadline = Date.now() + config.healthTimeoutMs;
  while (Date.now() < deadline) {
    const health = await healthOf(name).catch(() => 'missing');
    if (health === 'healthy') return;
    if (['unhealthy', 'exited', 'dead', 'missing'].includes(health)) {
      throw new DeployError(`The new container is ${health}`, await logsTail(name));
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new DeployError(`The new container was not healthy after ${Math.round(config.healthTimeoutMs / 1000)}s`, await logsTail(name));
}

/** Keeps the newest images of a tenant, and always the one in use. */
async function pruneImages(storeId: string, inUse: string): Promise<void> {
  const images = await listImages(imageRepo(storeId));
  for (const image of images.slice(config.keepImages)) {
    if (image.ref !== inUse) await removeImage(image.ref);
  }
  // A rebuild of the same version (after a rename) leaves the previous image untagged.
  await docker(['image', 'prune', '--force', '--filter', `label=${LABEL_STORE}=${storeId}`]).catch(() => undefined);
}

export interface DeployOptions {
  /** Why: shown on the Hosting page and in the history. */
  reason: string;
  /** Build even when an image for the live site version exists. */
  rebuild?: boolean;
}

/** Brings the tenant's container up to its live site version, settings and domains. */
export async function deploy(storeId: string, options: DeployOptions): Promise<void> {
  const started = Date.now();
  const store = await getStore(storeId);
  if (!store) {
    await removeTenant(storeId);
    return;
  }
  if (isDemoStore(storeId) && !config.deployDemoStores) {
    await updateState(storeId, { status: 'idle', reason: 'Built-in demo stores are not deployed (DEPLOY_DEMO_STORES is off)' });
    return;
  }

  let target: number | null = await liveSiteVersion(storeId);
  await updateState(storeId, {
    status: 'building',
    targetVersion: target,
    reason: options.reason,
    startedAt: new Date(started).toISOString(),
    finishedAt: null,
    error: null,
    log: null,
  });
  try {
    await ensureNetwork(config.network);
    let image = target ? imageTag(storeId, target) : null;
    if (!image || options.rebuild || !(await imageExists(image))) {
      const { zip, version } = await fetchExport(storeId);
      target = version;
      await updateState(storeId, { targetVersion: version });
      image = await buildImage(storeId, version, zip);
    }
    const version = target as number;
    const hosts = await hostsFor(storeId);
    const old = await listContainers([`${LABEL_STORE}=${storeId}`, LABEL_MANAGED]);

    await updateState(storeId, { status: 'starting' });
    const name = await startContainer(storeId, version, image, hosts);
    try {
      await waitHealthy(name);
    } catch (error) {
      await removeContainer(name);
      throw error;
    }
    // Traefik now routes to both; removing the old one completes the swap.
    for (const c of old) await removeContainer(c.name);
    await pruneImages(storeId, image).catch(() => undefined);

    await recordDeploy(
      storeId,
      { version, outcome: 'live', reason: options.reason, at: new Date().toISOString(), durationMs: Date.now() - started },
      { status: 'live', version, targetVersion: null, container: name, image, hosts, finishedAt: new Date().toISOString(), error: null, log: null },
    );
  } catch (error) {
    const message = (error as Error).message;
    const log = error instanceof DeployError ? error.log : null;
    const running = await listContainers([`${LABEL_STORE}=${storeId}`, LABEL_MANAGED]).catch(() => []);
    await recordDeploy(
      storeId,
      { version: target ?? 0, outcome: 'failed', reason: options.reason, at: new Date().toISOString(), durationMs: Date.now() - started, error: message },
      {
        status: 'failed',
        targetVersion: null,
        finishedAt: new Date().toISOString(),
        error: message,
        log,
        // Whatever still runs keeps serving: the state says so.
        ...(running.some((c) => c.state === 'running') ? {} : { version: null, container: null }),
      },
    );
    throw error;
  }
}

/** Stops and deletes everything a tenant had: containers, images, domains, state. */
export async function removeTenant(storeId: string): Promise<void> {
  for (const c of await listContainers([`${LABEL_STORE}=${storeId}`, LABEL_MANAGED]).catch(() => [])) await removeContainer(c.name);
  for (const image of await listImages(imageRepo(storeId)).catch(() => [])) await removeImage(image.ref);
  await domains().removeStore(storeId);
  await forgetState(storeId);
}

/** Every tenant container, by store. */
export async function runningTenants(): Promise<Map<string, { name: string; version: number; state: string }[]>> {
  const byStore = new Map<string, { name: string; version: number; state: string }[]>();
  for (const c of await listContainers([LABEL_MANAGED])) {
    const storeId = c.labels[LABEL_STORE];
    if (!storeId) continue;
    const list = byStore.get(storeId) ?? [];
    list.push({ name: c.name, version: Number(c.labels[LABEL_VERSION]), state: c.state });
    byStore.set(storeId, list);
  }
  return byStore;
}

/** Whether the tenant runs what it should: its live site version, on its current hosts. */
export async function upToDate(storeId: string, running: { name: string; version: number; state: string }[]): Promise<boolean> {
  const state = await readState(storeId);
  const live = await liveSiteVersion(storeId);
  if (live === null) return true; // nothing published yet: nothing to run
  const current = running.find((c) => c.name === state.container && c.state === 'running');
  if (!current || current.version !== live) return false;
  const hosts = await hostsFor(storeId);
  return hosts.length === state.hosts.length && hosts.every((h) => state.hosts.includes(h));
}
