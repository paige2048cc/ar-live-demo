import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GIFTS } from '../src/gifts.ts';
import { feedMarkup, roomMarkup, giftPanelMarkup } from '../src/room-ui.ts';

test('every rendered Figma asset is committed, nonempty, same-origin and hash-verified', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/assets/manifest.json', import.meta.url)));
  const html = feedMarkup() + roomMarkup(true) + roomMarkup(false) + giftPanelMarkup();
  const paths = new Set([...html.matchAll(/src="([^"]+)"/g)].map(match => match[1]));
  paths.add('/assets/icons/room-mobile-status-bar.svg'); paths.add('/assets/media/feed-live-stream.png');
  assert.equal(paths.size, manifest.assets.length);
  for (const path of paths) {
    assert.ok(path.startsWith('/assets/'));
    const asset = manifest.assets.find(item => item.file === path); assert.ok(asset, path);
    const bytes = await readFile(new URL('../public' + path, import.meta.url));
    assert.equal(bytes.length, asset.bytes); assert.ok(bytes.length > 0);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    if (path.endsWith('.svg')) assert.doesNotMatch(bytes.toString(), /(?:href|src)=["'](?:https?:|\/\/)/, 'SVG must not load external content');
  }
  const font = await readFile(new URL('../public/fonts/TikTokSans-latin.woff2', import.meta.url));
  assert.equal(font.subarray(0, 4).toString(), 'wOF2');
});

test('gift configuration has unique IDs and independent selection and send controls', () => {
  assert.equal(new Set(GIFTS.map(gift => gift.id)).size, 12);
  const markup = giftPanelMarkup();
  for (const gift of GIFTS) {
    assert.ok(Number.isFinite(gift.price) && gift.price >= 0);
    assert.match(gift.icon, /^\/assets\/icons\/.+\.svg$/);
    assert.ok(markup.includes(`data-select-gift="${gift.id}"`));
    assert.ok(markup.includes(`data-send-gift="${gift.id}" aria-label="Send ${gift.name}" hidden`));
  }
  assert.equal(GIFTS.filter(gift => gift.isAr).length, 4);
});
