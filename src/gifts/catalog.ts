import { GiftRegistry } from './registry.ts';
import type { GiftDefinition } from './types.ts';
// Only lightweight entry metadata/hooks are eager. Gift resources belong in onEnter's dynamic import.
const entries = import.meta.glob<GiftDefinition>('./*/index.ts', { eager: true, import: 'default' });
for(const [path,gift] of Object.entries(entries)) {
  if(path !== `./${gift.id}/index.ts`) throw new Error(`Gift ID must match its folder: ${path}`);
}
export const giftRegistry = new GiftRegistry(Object.values(entries));
