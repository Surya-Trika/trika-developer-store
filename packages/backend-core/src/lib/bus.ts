import { EventEmitter } from 'node:events';
import kafkajs, { type Consumer, type Producer } from 'kafkajs';
import { env } from './env';
import { TOPICS, type Topic, type TopicMessages } from './events';

const { Kafka, logLevel, Partitioners } = kafkajs;

/** Any message on any topic: handlers narrow on message.type. */
export type BusMessage = TopicMessages[Topic];
export type Handler = (topic: Topic, message: BusMessage, heartbeat: () => Promise<void>) => Promise<void>;

/**
 * Event bus between services. Kafka when KAFKA_BROKERS is set; otherwise an
 * in-process emitter, so a service still runs on its own (its own jobs still
 * run, but other services do not hear its events).
 */
export interface MessageBus {
  readonly backend: 'kafka' | 'memory';
  publish<T extends Topic>(topic: T, message: TopicMessages[T], key: string): Promise<void>;
  /** Consumes the topics as one consumer group; each service uses its own group id. */
  subscribe(groupId: string, topics: Topic[], handler: Handler): Promise<void>;
  close(): Promise<void>;
}

class KafkaBus implements MessageBus {
  readonly backend = 'kafka' as const;
  private readonly kafka: InstanceType<typeof Kafka>;
  /** Connected once and shared: concurrent first publishes wait for the same connection. */
  private producer: Promise<Producer> | undefined;
  private readonly consumers: Consumer[] = [];
  private topicsReady: Promise<void> | undefined;

  constructor(clientId: string, brokers: string[]) {
    this.kafka = new Kafka({ clientId, brokers, logLevel: logLevel.WARN, retry: { retries: 8 } });
  }

  /** Creates the topics up front, so the first consumer does not race the first producer. */
  private ensureTopics(): Promise<void> {
    this.topicsReady ??= (async () => {
      const admin = this.kafka.admin();
      await admin.connect();
      try {
        const existing = new Set(await admin.listTopics());
        const missing = Object.values(TOPICS).filter((t) => !existing.has(t));
        if (missing.length) {
          // Services start together and race to create the topics: losing that race is fine.
          await admin.createTopics({ topics: missing.map((topic) => ({ topic, numPartitions: 3 })) }).catch(async (error) => {
            const now = new Set(await admin.listTopics());
            if (!missing.every((t) => now.has(t))) throw error;
          });
        }
      } finally {
        await admin.disconnect();
      }
    })().catch((error) => {
      this.topicsReady = undefined;
      throw error;
    });
    return this.topicsReady;
  }

  async publish<T extends Topic>(topic: T, message: TopicMessages[T], key: string): Promise<void> {
    await this.ensureTopics();
    this.producer ??= (async () => {
      const producer = this.kafka.producer({ allowAutoTopicCreation: false, createPartitioner: Partitioners.DefaultPartitioner });
      await producer.connect();
      return producer;
    })().catch((error) => {
      this.producer = undefined; // Let the next publish try again.
      throw error;
    });
    const producer = await this.producer;
    await producer.send({ topic, messages: [{ key, value: JSON.stringify(message) }] });
  }

  async subscribe(groupId: string, topics: Topic[], handler: Handler): Promise<void> {
    await this.ensureTopics();
    // Long jobs (AI generation) call heartbeat() while they run, so the session timeout can stay modest.
    const consumer = this.kafka.consumer({ groupId, sessionTimeout: 20_000, heartbeatInterval: 3_000 });
    await consumer.connect();
    // A new group starts at the oldest message, so nothing sent before it first joined is lost.
    // Handlers must therefore be safe to run twice (they are: deletes, upserts, status checks).
    for (const topic of topics) await consumer.subscribe({ topic, fromBeginning: true });
    await consumer.run({
      eachMessage: async ({ topic, message, heartbeat }) => {
        if (!message.value) return;
        try {
          await handler(topic as Topic, JSON.parse(message.value.toString()), heartbeat);
        } catch (error) {
          // A bad message is logged and skipped rather than blocking the partition forever.
          console.error(`[bus] ${groupId} failed on ${topic}:`, error);
        }
      },
    });
    this.consumers.push(consumer);
  }

  async close(): Promise<void> {
    await Promise.all(this.consumers.map((c) => c.disconnect().catch(() => undefined)));
    const producer = await this.producer?.catch(() => undefined);
    await producer?.disconnect().catch(() => undefined);
  }
}

class MemoryBus implements MessageBus {
  readonly backend = 'memory' as const;
  private readonly emitter = new EventEmitter();

  async publish<T extends Topic>(topic: T, message: TopicMessages[T]): Promise<void> {
    // Delivered after the current request finishes, like a real broker.
    setImmediate(() => this.emitter.emit(topic, message));
  }

  async subscribe(groupId: string, topics: Topic[], handler: Handler): Promise<void> {
    for (const topic of topics) {
      this.emitter.on(topic, (message) => {
        handler(topic, message, async () => undefined).catch((error) => console.error(`[bus] ${groupId} failed on ${topic}:`, error));
      });
    }
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

let shared: MessageBus | undefined;

export function bus(clientId = 'trika'): MessageBus {
  if (shared) return shared;
  const brokers = env('KAFKA_BROKERS')?.split(',').map((b) => b.trim()).filter(Boolean) ?? [];
  if (brokers.length) {
    shared = new KafkaBus(clientId, brokers);
  } else {
    console.warn('[bus] KAFKA_BROKERS is not set: events stay inside this process');
    shared = new MemoryBus();
  }
  return shared;
}

/** Publishes without failing the caller: an event that cannot be sent is logged. */
export async function emit<T extends Topic>(topic: T, message: TopicMessages[T], key: string): Promise<void> {
  await bus()
    .publish(topic, message, key)
    .catch((error) => console.error(`[bus] could not publish to ${topic}:`, (error as Error).message));
}
