// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageSize, checkPhotos } from './photos.js';

const demo = fileURLToPath(new URL('../../cafes/demo/media/items/', import.meta.url));

/** A WebP header of the given chunk kind, then padding. @param {string} chunk @param {number[]} body */
function webp(chunk, body, pad = 0) {
  const b = new Uint8Array(30 + pad);
  b.set(Buffer.from('RIFF'), 0);
  b.set(Buffer.from('WEBP'), 8);
  b.set(Buffer.from(chunk), 12);
  b.set(body, 20);
  return b;
}

/** A lossless WebP header of the given size, then padding. @param {number} w @param {number} h */
function lossless(w, h, pad = 0) {
  const bits = (w - 1) | ((h - 1) << 14);
  return webp(
    'VP8L',
    [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, bits >>> 24],
    pad,
  );
}

test('sizes come from the file headers: WebP lossy, lossless and extended', () => {
  assert.deepEqual(imageSize(readFileSync(path.join(demo, 'express.webp'))), {
    type: 'webp',
    w: 960,
    h: 540,
  });
  assert.deepEqual(imageSize(lossless(200, 100)), { type: 'webp', w: 200, h: 100 });
  const x = webp('VP8X', [0, 0, 0, 0, 0xff, 0x02, 0x00, 0x1b, 0x02, 0x00]);
  assert.deepEqual(imageSize(x), { type: 'webp', w: 768, h: 540 });
  assert.equal(imageSize(Buffer.from('<!doctype html><html>…</html>')), null, 'the boot page');
  assert.equal(imageSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), null, 'PNG');
  assert.equal(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])), null, 'JPEG');
});

test('a café folder: both files per photo, within weight and size, named plainly', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'photos-'));
  const items = path.join(dir, 'items');
  mkdirSync(items);
  writeFileSync(path.join(items, 'express.webp'), readFileSync(path.join(demo, 'express.webp')));
  writeFileSync(
    path.join(items, 'express.thumb.webp'),
    readFileSync(path.join(demo, 'express.thumb.webp')),
  );
  writeFileSync(path.join(items, 'brik.webp'), lossless(800, 600));
  writeFileSync(path.join(items, 'brik.thumb.webp'), lossless(192, 192));
  writeFileSync(path.join(items, 'lonely.thumb.webp'), lossless(192, 192));
  writeFileSync(path.join(items, 'heavy.webp'), lossless(800, 600, 130 * 1024));
  writeFileSync(path.join(items, 'heavy.thumb.webp'), lossless(40, 40));
  writeFileSync(path.join(items, 'Café Crème.webp'), lossless(800, 600));
  writeFileSync(path.join(items, 'brik-photo.jpg'), new Uint8Array([0xff, 0xd8]));
  writeFileSync(path.join(items, 'fake.webp'), new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
  writeFileSync(path.join(items, 'README.md'), 'notes');

  const { photos, problems } = checkPhotos(items);
  assert.deepEqual(photos, {
    brik: { thumb: 'brik.thumb.webp', large: 'brik.webp', w: 800, h: 600 },
    express: { thumb: 'express.thumb.webp', large: 'express.webp', w: 960, h: 540 },
    heavy: { thumb: 'heavy.thumb.webp', large: 'heavy.webp', w: 800, h: 600 },
  });
  assert.deepEqual(problems, [
    'Café Crème.webp: photos are WebP files named <name>.webp and <name>.thumb.webp (lowercase letters, digits, hyphens)',
    'brik-photo.jpg: photos are WebP files named <name>.webp and <name>.thumb.webp (lowercase letters, digits, hyphens)',
    'fake.webp: not a WebP image',
    'heavy.thumb.webp: 40 × 40 px; thumbnails are 96 to 512 px a side',
    'heavy.webp: 131 KB, the enlarged photo limit is 120 KB',
    'lonely: needs both lonely.webp and lonely.thumb.webp',
  ]);
  assert.deepEqual(checkPhotos(path.join(dir, 'none')), { photos: {}, problems: [] });
});

test('the demo café’s photos pass', () => {
  const { photos, problems } = checkPhotos(demo);
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(photos), [
    'cappuccino',
    'croissant',
    'express',
    'jus-orange',
    'the-menthe',
  ]);
});
