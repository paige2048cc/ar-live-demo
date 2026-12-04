import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { testRegistry, legacyGiftIds } from './helpers/gift-registry.mjs';
const GIFTS = testRegistry.list();
import { feedMarkup, roomMarkup, giftPanelMarkup } from '../src/room-ui.ts';

test('every rendered Figma asset is committed, nonempty, same-origin and hash-verified', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/assets/manifest.json', import.meta.url)));
  const html = feedMarkup() + roomMarkup(true) + roomMarkup(false) + giftPanelMarkup(GIFTS);
  const paths = new Set([...html.matchAll(/src="([^"]+)"/g)].map(match => match[1]));
  paths.add('/assets/icons/room-mobile-status-bar.svg'); paths.add('/assets/media/feed-live-stream.png');
  assert.ok(paths.size >= manifest.assets.length);
  for (const path of paths) {
    assert.ok(path.startsWith('/assets/'));
    const asset = manifest.assets.find(item => item.file === path);
    const bytes = await readFile(new URL('../public' + path, import.meta.url));
    assert.ok(bytes.length > 0);
    if (asset) { assert.equal(bytes.length, asset.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256); }
    if (path.endsWith('.svg')) assert.doesNotMatch(bytes.toString(), /(?:href|src)=["'](?:https?:|\/\/)/, 'SVG must not load external content');
  }
  const font = await readFile(new URL('../public/fonts/TikTokSans-latin.woff2', import.meta.url));
  assert.equal(font.subarray(0, 4).toString(), 'wOF2');
});

test('gift configuration has unique IDs and independent selection and send controls', () => {
  assert.equal(new Set(GIFTS.map(gift => gift.id)).size, GIFTS.length);
  assert.ok(legacyGiftIds.every(id => testRegistry.get(id)));
  const markup = giftPanelMarkup(GIFTS);
  for (const gift of GIFTS) {
    assert.ok(Number.isFinite(gift.price) && gift.price >= 0);
    assert.ok(gift.icon.startsWith('/assets/'));
    assert.ok(markup.includes(`data-select-gift="${gift.id}"`));
    assert.ok(markup.includes(`data-send-gift="${gift.id}" aria-label="Send ${gift.name}" hidden`));
  }
  assert.equal(GIFTS.filter(gift => legacyGiftIds.includes(gift.id) && gift.isAr).length, 4);
});
