/**
 * Kafka topics and the messages on them. Keyed by storeId, so the events for
 * one store stay in order.
 */
export const TOPICS = {
  /** Store lifecycle, published by studio. */
  stores: 'trika.stores',
  /** Site publishing, published by cms. */
  sites: 'trika.sites',
  /** Orders, published by catalog. */
  orders: 'trika.orders',
  /** Background jobs for the studio worker (AI site generation). */
  studioJobs: 'trika.studio.jobs',
} as const;

export type StoreEvent =
  | { type: 'store.created'; storeId: string; ownerEmail?: string }
  | { type: 'store.renamed'; storeId: string; oldName: string; newName: string }
  | { type: 'store.connected'; storeId: string }
  | { type: 'store.deleted'; storeId: string };

export type SiteEvent = { type: 'site.published'; storeId: string; version: number };

export type OrderEvent = { type: 'order.placed'; storeId: string; orderId: string; number: string; total: number; currency: string };

export interface GenerateSiteJob {
  type: 'studio.generate-site';
  storeId: string;
  /** The validated wizard input (without secrets: those are saved before the job is queued). */
  input: unknown;
}

export interface TopicMessages {
  [TOPICS.stores]: StoreEvent;
  [TOPICS.sites]: SiteEvent;
  [TOPICS.orders]: OrderEvent;
  [TOPICS.studioJobs]: GenerateSiteJob;
}

export type Topic = keyof TopicMessages;
