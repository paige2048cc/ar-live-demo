import type { PLACEHOLDER_GIFTS } from './config.ts';

export interface GiftReceived {
  readonly id: typeof PLACEHOLDER_GIFTS[number]['id'];
  readonly name: typeof PLACEHOLDER_GIFTS[number]['name'];
  readonly source: 'audience' | 'mobile';
  readonly receivedAt: number;
}
export interface AppEvents {
  'gift:received': GiftReceived;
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

export const events = new EventBus<AppEvents>();
