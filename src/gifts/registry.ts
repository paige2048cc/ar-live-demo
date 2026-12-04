import type { GiftDefinition } from './types.ts';
export class GiftRegistry {
  private readonly definitions = new Map<string,GiftDefinition>();
  constructor(gifts: readonly GiftDefinition[]) {
    for (const gift of gifts) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(gift.id) || this.definitions.has(gift.id)) throw new Error(`Invalid or duplicate gift ID: ${gift.id}`);
      if (!gift.name || !gift.prompt || !gift.icon.startsWith('/assets/') || gift.icon.startsWith('//') || !Number.isFinite(gift.price) || gift.price<0 || !Number.isFinite(gift.durationMs) || gift.durationMs<0) throw new Error(`Invalid metadata for gift: ${gift.id}`);
      const parameters = new Set<string>();
      for(const p of gift.parameters ?? []) {
        if(parameters.has(p.id)) throw new Error(`Duplicate parameter: ${gift.id}/${p.id}`);
        parameters.add(p.id);
        if(p.kind==='number' && (!Number.isFinite(p.min)||!Number.isFinite(p.max)||!Number.isFinite(p.default)||p.min>p.max||p.default<p.min||p.default>p.max||!Number.isFinite(p.step)||p.step<=0)) throw new Error(`Invalid parameter: ${gift.id}/${p.id}`);
        if(p.kind==='select' && !p.options.includes(p.default)) throw new Error(`Invalid select: ${gift.id}/${p.id}`);
      }
      this.definitions.set(gift.id,gift);
    }
  }
  get(id: string): GiftDefinition | undefined { return this.definitions.get(id); }
  list(): readonly GiftDefinition[] { return [...this.definitions.values()].sort((a,b)=>(a.order??1000)-(b.order??1000)||a.id.localeCompare(b.id)); }
}
