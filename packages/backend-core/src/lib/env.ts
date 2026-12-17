import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** Repository root, worked out from this file so it does not depend on the working directory. */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

/**
 * Runtime files (store list, site versions, encrypted secrets) shared by the
 * studio and cms services. Override with DATA_DIR when the services run on
 * different machines with a shared volume.
 */
export const DATA_DIR = process.env['DATA_DIR'] ? path.resolve(process.env['DATA_DIR']) : path.join(REPO_ROOT, 'data');

export function env(name: string, fallback?: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

export function requireEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Set ${name} in .env.local`);
  return value;
}

/** Where each service listens. One list, so the gateway and the services agree. */
export const SERVICES = {
  gateway: { port: 4000, url: () => env('GATEWAY_URL', 'http://localhost:4000') as string },
  identity: { port: 4001, url: () => env('IDENTITY_URL', 'http://localhost:4001') as string },
  catalog: { port: 4002, url: () => env('CATALOG_URL', 'http://localhost:4002') as string },
  cms: { port: 4003, url: () => env('CMS_URL', 'http://localhost:4003') as string },
  studio: { port: 4004, url: () => env('STUDIO_URL', 'http://localhost:4004') as string },
  deployer: { port: 4005, url: () => env('DEPLOYER_URL', 'http://localhost:4005') as string },
} as const;

export type ServiceName = keyof typeof SERVICES;

/** Port for a service: PORT wins, so a platform that assigns ports still works. */
export function portFor(service: ServiceName): number {
  return Number(env('PORT')) || SERVICES[service].port;
}
