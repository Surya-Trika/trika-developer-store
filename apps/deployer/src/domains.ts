import { resolve4, resolveCname } from 'node:dns/promises';
import { badRequest, db, HttpError, schemaOnce } from '@trika/backend-core';
import { config } from './config';

/**
 * A tenant's own domains (shop.client.com). A domain is routed to the
 * tenant's container only once its DNS points at the tenant host, so nobody
 * can claim a domain they do not control, and Let's Encrypt is never asked
 * for a certificate it cannot issue.
 */
export interface TenantDomain {
  domain: string;
  storeId: string;
  verified: boolean;
  /** Why the last check failed, if it did. */
  lastError: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export interface DomainStore {
  list(storeId: string): Promise<TenantDomain[]>;
  get(domain: string): Promise<TenantDomain | null>;
  add(storeId: string, domain: string): Promise<TenantDomain>;
  setVerified(domain: string, verified: boolean, lastError: string | null): Promise<TenantDomain | null>;
  remove(storeId: string, domain: string): Promise<boolean>;
  removeStore(storeId: string): Promise<void>;
}

const MAX_DOMAINS_PER_STORE = 10;
const HOSTNAME = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/;

/** Lower-cases and checks a domain a client typed. Throws 400 with the reason. */
export function normaliseDomain(input: string): string {
  const domain = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  if (!HOSTNAME.test(domain) && !(isLocal(domain) && /^[a-z0-9.-]+$/.test(domain))) {
    throw badRequest(`"${input}" is not a valid domain name`);
  }
  if (domain === config.baseDomain || domain.endsWith(`.${config.baseDomain}`)) {
    if (!isLocal(domain)) throw badRequest(`Addresses under ${config.baseDomain} are assigned by Trika`);
  }
  return domain;
}

/** *.localhost always resolves to this machine: such domains count as verified (local development). */
export const isLocal = (domain: string) => domain === 'localhost' || domain.endsWith('.localhost');

/** Whether the domain's DNS points at the tenant host. Returns the reason when it does not. */
export async function checkDns(domain: string): Promise<{ ok: boolean; reason: string | null }> {
  if (isLocal(domain)) return { ok: true, reason: null };
  if (!config.cnameTarget && config.publicIps.length === 0) {
    return { ok: false, reason: 'The tenant host has no public address configured (TENANT_CNAME_TARGET or TENANT_PUBLIC_IPS)' };
  }
  const cnames = await resolveCname(domain).catch(() => [] as string[]);
  if (config.cnameTarget && cnames.some((c) => c.toLowerCase().replace(/\.$/, '') === config.cnameTarget)) {
    return { ok: true, reason: null };
  }
  const ips = await resolve4(domain).catch(() => [] as string[]);
  let allowed = config.publicIps;
  if (config.cnameTarget) allowed = [...allowed, ...(await resolve4(config.cnameTarget).catch(() => [] as string[]))];
  if (ips.length && ips.every((ip) => allowed.includes(ip))) return { ok: true, reason: null };
  const seen = cnames.length ? `CNAME ${cnames.join(', ')}` : ips.length ? `A ${ips.join(', ')}` : 'no DNS records yet';
  return { ok: false, reason: `${domain} does not point at the tenant host (found ${seen})` };
}

/** What the client must create at their DNS provider. */
export function dnsInstructions(domain: string): { type: 'CNAME' | 'A'; name: string; value: string }[] {
  const records: { type: 'CNAME' | 'A'; name: string; value: string }[] = [];
  if (config.cnameTarget) records.push({ type: 'CNAME', name: domain, value: config.cnameTarget });
  for (const ip of config.publicIps) records.push({ type: 'A', name: domain, value: ip });
  return records;
}

/* ---- Storage ---- */

interface Row {
  domain: string;
  store_id: string;
  verified: boolean;
  last_error: string | null;
  created_at: Date;
  verified_at: Date | null;
}

const fromRow = (r: Row): TenantDomain => ({
  domain: r.domain,
  storeId: r.store_id,
  verified: r.verified,
  lastError: r.last_error,
  createdAt: r.created_at.toISOString(),
  verifiedAt: r.verified_at ? r.verified_at.toISOString() : null,
});

const ensureSchema = schemaOnce([
  `CREATE TABLE IF NOT EXISTS tenant_domains (
     domain      text        PRIMARY KEY,
     store_id    text        NOT NULL,
     verified    boolean     NOT NULL DEFAULT false,
     last_error  text,
     created_at  timestamptz NOT NULL DEFAULT now(),
     verified_at timestamptz
   )`,
  `CREATE INDEX IF NOT EXISTS tenant_domains_store ON tenant_domains (store_id)`,
]);

const taken = (domain: string) => new HttpError(409, `${domain} is already used by another store`, 'DomainTakenError');
const tooMany = () => badRequest(`A store can have at most ${MAX_DOMAINS_PER_STORE} domains`);

export function postgresDomains(pool: NonNullable<ReturnType<typeof db>>): DomainStore {
  return {
    async list(storeId) {
      await ensureSchema(pool);
      const { rows } = await pool.query<Row>('SELECT * FROM tenant_domains WHERE store_id = $1 ORDER BY created_at', [storeId]);
      return rows.map(fromRow);
    },
    async get(domain) {
      await ensureSchema(pool);
      const { rows } = await pool.query<Row>('SELECT * FROM tenant_domains WHERE domain = $1', [domain]);
      return rows[0] ? fromRow(rows[0]) : null;
    },
    async add(storeId, domain) {
      await ensureSchema(pool);
      const existing = await this.get(domain);
      if (existing) {
        if (existing.storeId !== storeId) throw taken(domain);
        return existing;
      }
      const { rows: count } = await pool.query<{ n: string }>('SELECT count(*) AS n FROM tenant_domains WHERE store_id = $1', [storeId]);
      if (Number(count[0]?.n) >= MAX_DOMAINS_PER_STORE) throw tooMany();
      try {
        const { rows } = await pool.query<Row>('INSERT INTO tenant_domains (domain, store_id) VALUES ($1, $2) RETURNING *', [domain, storeId]);
        return fromRow(rows[0]!);
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw taken(domain);
        throw error;
      }
    },
    async setVerified(domain, verified, lastError) {
      await ensureSchema(pool);
      const { rows } = await pool.query<Row>(
        `UPDATE tenant_domains SET verified = $2, last_error = $3,
           verified_at = CASE WHEN $2 THEN coalesce(verified_at, now()) ELSE NULL END
         WHERE domain = $1 RETURNING *`,
        [domain, verified, lastError],
      );
      return rows[0] ? fromRow(rows[0]) : null;
    },
    async remove(storeId, domain) {
      await ensureSchema(pool);
      const { rowCount } = await pool.query('DELETE FROM tenant_domains WHERE store_id = $1 AND domain = $2', [storeId, domain]);
      return (rowCount ?? 0) > 0;
    },
    async removeStore(storeId) {
      await ensureSchema(pool);
      await pool.query('DELETE FROM tenant_domains WHERE store_id = $1', [storeId]);
    },
  };
}

export function memoryDomains(): DomainStore {
  const byDomain = new Map<string, TenantDomain>();
  return {
    async list(storeId) {
      return [...byDomain.values()].filter((d) => d.storeId === storeId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async get(domain) {
      return byDomain.get(domain) ?? null;
    },
    async add(storeId, domain) {
      const existing = byDomain.get(domain);
      if (existing) {
        if (existing.storeId !== storeId) throw taken(domain);
        return existing;
      }
      if ((await this.list(storeId)).length >= MAX_DOMAINS_PER_STORE) throw tooMany();
      const created: TenantDomain = { domain, storeId, verified: false, lastError: null, createdAt: new Date().toISOString(), verifiedAt: null };
      byDomain.set(domain, created);
      return created;
    },
    async setVerified(domain, verified, lastError) {
      const d = byDomain.get(domain);
      if (!d) return null;
      const updated = { ...d, verified, lastError, verifiedAt: verified ? (d.verifiedAt ?? new Date().toISOString()) : null };
      byDomain.set(domain, updated);
      return updated;
    },
    async remove(storeId, domain) {
      const d = byDomain.get(domain);
      if (!d || d.storeId !== storeId) return false;
      byDomain.delete(domain);
      return true;
    },
    async removeStore(storeId) {
      for (const [domain, d] of byDomain) if (d.storeId === storeId) byDomain.delete(domain);
    },
  };
}

let store: DomainStore | undefined;

export function domains(): DomainStore {
  if (store) return store;
  const pool = db();
  return (store = pool ? postgresDomains(pool) : memoryDomains());
}
