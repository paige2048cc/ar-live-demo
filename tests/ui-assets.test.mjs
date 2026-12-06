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
  for (const { file } of manifest.assets) paths.add(file);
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
  }
  assert.deepEqual([...markup.matchAll(/data-select-gift="([^"]+)"/g)].map(match => match[1]), ['fisheye']);
  assert.match(markup, /data-send-gift="fisheye" aria-label="Send Fisheye Mirror" hidden/);
  assert.match(markup, /data-gift-price>.*panel-icon-coin\.svg.*>0<\/span>/);
  assert.equal(GIFTS.filter(gift => legacyGiftIds.includes(gift.id) && gift.isAr).length, 4);
});
