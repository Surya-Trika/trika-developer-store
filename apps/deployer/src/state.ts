import { kv } from '@trika/backend-core';

/**
 * What the deployer knows about one tenant, kept in Redis so every deployer
 * replica and the Studio's Hosting page see the same thing.
 */
export type DeployStatus =
  /** Waiting for a build slot. */
  | 'queued'
  | 'building'
  /** The new container is up and its health check has not passed yet. */
  | 'starting'
  | 'live'
  /** The last deploy failed. If an older container was live, it still is (see `version`). */
  | 'failed'
  /** Never deployed (a demo store while DEPLOY_DEMO_STORES is off, or no deploy yet). */
  | 'idle';

export interface DeployRecord {
  version: number;
  outcome: 'live' | 'failed';
  reason: string;
  at: string;
  durationMs: number;
  error?: string;
}

export interface DeployState {
  storeId: string;
  status: DeployStatus;
  /** The site version the running container serves, or null when nothing runs. */
  version: number | null;
  /** The site version being deployed right now. */
  targetVersion: number | null;
  container: string | null;
  image: string | null;
  hosts: string[];
  /** What started the current or last deploy ("published v4", "domain added", ...). */
  reason: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  /** The last lines of the failed build or container, for the Hosting page. */
  log: string | null;
  history: DeployRecord[];
}

const HISTORY = 10;
const key = (storeId: string) => `deploy:state:${storeId}`;

export const emptyState = (storeId: string): DeployState => ({
  storeId,
  status: 'idle',
  version: null,
  targetVersion: null,
  container: null,
  image: null,
  hosts: [],
  reason: null,
  startedAt: null,
  finishedAt: null,
  error: null,
  log: null,
  history: [],
});

export async function readState(storeId: string): Promise<DeployState> {
  return { ...emptyState(storeId), ...((await kv().getJson<DeployState>(key(storeId))) ?? {}) };
}

/** Applies a change to the stored state and returns the result. One deploy per store runs at a time, so no lock is needed. */
export async function updateState(storeId: string, change: Partial<DeployState>): Promise<DeployState> {
  const next = { ...(await readState(storeId)), ...change };
  await kv().setJson(key(storeId), next);
  return next;
}

export async function recordDeploy(storeId: string, record: DeployRecord, change: Partial<DeployState>): Promise<DeployState> {
  const current = await readState(storeId);
  return updateState(storeId, { ...change, history: [record, ...current.history].slice(0, HISTORY) });
}

export async function forgetState(storeId: string): Promise<void> {
  await kv().del(key(storeId));
}
