import type { GiftRegistry } from './registry.ts';
import type { ParameterValue } from './types.ts';
/** Shared between both DOM debug panels and the current gift instance. */
export class GiftParameters {
  private readonly values = new Map<string, Record<string, ParameterValue>>();
  private readonly listeners = new Set<() => void>();
  private readonly registry: GiftRegistry;
  constructor(registry: GiftRegistry) {
    this.registry = registry;
    for (const gift of registry.list()) this.values.set(gift.id, Object.fromEntries((gift.parameters ?? []).map(p => [p.id, p.default])));
  }
  get(id: string): Readonly<Record<string, ParameterValue>> { return Object.freeze({ ...this.values.get(id) }); }
  set(id: string, key: string, value: ParameterValue): void {
    const parameter = this.registry.get(id)?.parameters?.find(p => p.id === key);
    if (!parameter) throw new Error(`Unknown gift parameter: ${id}/${key}`);
    if (parameter.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value) || value < parameter.min || value > parameter.max) ||
      parameter.kind === 'boolean' && typeof value !== 'boolean' ||
      parameter.kind === 'select' && (typeof value !== 'string' || !parameter.options.includes(value))) throw new RangeError('Invalid gift parameter value.');
    this.values.get(id)![key] = value;
    for (const listener of this.listeners) listener();
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}
