import type { GiftRegistry } from './gifts/registry.ts';

export interface GiftReceived {
  readonly id: string;
  readonly name: string;
  readonly source: 'audience' | 'mobile' | 'debug';
  readonly receivedAt: number;
}
export interface AppEvents {
  'gift:received': GiftReceived;
  'audience:liked': { readonly count: number };
}

export class EventBus<TEvents extends object> {
  private readonly listeners: { [K in keyof TEvents]?: Set<(payload: TEvents[K]) => void> } = {};

  on<K extends keyof TEvents>(name: K, listener: (payload: TEvents[K]) => void): () => void {
    const listeners = this.listeners[name] ??= new Set();
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  emit<K extends keyof TEvents>(name: K, payload: TEvents[K]): void {
    for (const listener of [...(this.listeners[name] ?? [])]) {
      try { listener(payload); }
      catch (error) { console.error(`Event listener failed: ${String(name)}`, error); }
    }
  }
}

/** All producers resolve gift metadata from the same registry. */
export class GiftEvents extends EventBus<AppEvents> {
  private readonly registry: GiftRegistry;
  constructor(registry: GiftRegistry) { super(); this.registry = registry; }
  like(count = 1): void {
    if (Number.isSafeInteger(count) && count > 0) this.emit('audience:liked', { count });
  }
  receive(id: string, source: GiftReceived['source'], receivedAt = Date.now()): void {
    const gift = this.registry.get(id);
    if (!gift) throw new Error(`Unknown gift: ${id}`);
    console.log('Gift received:', gift.name);
    this.emit('gift:received', Object.freeze({id: gift.id, name: gift.name, source, receivedAt}));
  }
}
