import { readdir } from 'node:fs/promises';
import { GiftRegistry } from '../../src/gifts/registry.ts';
// Mirrors Vite's folder discovery without requiring Vite's import.meta.glob in Node.
const directory = new URL('../../src/gifts/', import.meta.url);
const entries = await readdir(directory, {withFileTypes: true});
const definitions = await Promise.all(entries.filter(entry => entry.isDirectory()).map(async entry =>
  (await import(new URL(`${entry.name}/index.ts`, directory))).default));
export const testRegistry = new GiftRegistry(definitions);

export const legacyGiftIds = ['emoji-burst','fuming','lash-boost','freeze-frame','rose','heart','sparkle','crown','treasure-box','balloon','diamond','rocket'];
