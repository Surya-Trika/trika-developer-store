import type { FastifyBaseLogger } from 'fastify';
import { config } from './config';
import { deploy, removeTenant } from './deploy';
import { updateState } from './state';

/**
 * Deploy jobs, at most one per store at a time and `config.concurrency`
 * overall. Jobs for a store that is already waiting are merged: five quick
 * publishes make one build of the newest version, not five.
 */
export type Job =
  | { kind: 'deploy'; reason: string; rebuild?: boolean }
  /** New container from the existing image: settings or domains changed. */
  | { kind: 'restart'; reason: string }
  | { kind: 'remove'; reason: string };

const waiting = new Map<string, Job>();
const running = new Set<string>();
let log: FastifyBaseLogger | undefined;

/** Which of two jobs for the same store wins: remove, then deploy (a rebuild if either asked), then restart. */
function merge(a: Job, b: Job): Job {
  if (a.kind === 'remove' || b.kind === 'remove') return a.kind === 'remove' ? a : b;
  if (a.kind === 'deploy' || b.kind === 'deploy') {
    const rebuild = (a.kind === 'deploy' && a.rebuild) || (b.kind === 'deploy' && b.rebuild);
    return { kind: 'deploy', reason: b.reason, rebuild };
  }
  return b;
}

export function setQueueLogger(logger: FastifyBaseLogger): void {
  log = logger;
}

export function enqueue(storeId: string, job: Job): void {
  if (!config.workerEnabled) return;
  const pending = waiting.get(storeId);
  waiting.set(storeId, pending ? merge(pending, job) : job);
  if (!running.has(storeId) && job.kind !== 'remove') void updateState(storeId, { status: 'queued', reason: job.reason }).catch(() => undefined);
  pump();
}

export function queueSnapshot(): { running: string[]; waiting: string[] } {
  return { running: [...running], waiting: [...waiting.keys()] };
}

function pump(): void {
  for (const [storeId, job] of waiting) {
    if (running.size >= config.concurrency) return;
    if (running.has(storeId)) continue; // runs again when the current job ends
    waiting.delete(storeId);
    running.add(storeId);
    void run(storeId, job).finally(() => {
      running.delete(storeId);
      pump();
    });
  }
}

async function run(storeId: string, job: Job): Promise<void> {
  const started = Date.now();
  try {
    if (job.kind === 'remove') await removeTenant(storeId);
    else await deploy(storeId, { reason: job.reason, rebuild: job.kind === 'deploy' && job.rebuild });
    log?.info({ storeId, job: job.kind, ms: Date.now() - started }, `${job.kind} done: ${job.reason}`);
  } catch (error) {
    log?.warn({ storeId, job: job.kind }, `${job.kind} failed (${job.reason}): ${(error as Error).message}`);
  }
}
