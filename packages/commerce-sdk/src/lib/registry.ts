import type { AdapterFactory, AdapterInfo, AdapterSettings, CommerceAdapter } from './adapter';

/**
 * Adapter registry. The app registers each platform once at start-up;
 * stores then pick one by id. Adding a platform = registering one more factory.
 */
export class AdapterRegistry {
  private readonly factories = new Map<string, { info: AdapterInfo; create: AdapterFactory }>();

  register(info: AdapterInfo, create: AdapterFactory): this {
    if (this.factories.has(info.id)) {
      throw new Error(`Adapter "${info.id}" is already registered`);
    }
    this.factories.set(info.id, { info, create });
    return this;
  }

  list(): AdapterInfo[] {
    return [...this.factories.values()].map((f) => f.info);
  }

  create(id: string, settings: AdapterSettings): CommerceAdapter {
    const entry = this.factories.get(id);
    if (!entry) {
      throw new Error(`Unknown adapter "${id}". Registered: ${[...this.factories.keys()].join(', ')}`);
    }
    return entry.create(settings);
  }
}
