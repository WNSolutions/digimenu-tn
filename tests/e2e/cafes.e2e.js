// @ts-check
/**
 * Page budget and speed of REAL cafés (#14, NFR-01, NFR-02; CI stage 10 per café). The private
 * deploy repository runs it on every change to a café or its media, with that repository's café
 * folders: their menus, logos and photos never come here.
 *
 *   E2E_CAFES=cafes/jobi/onboarding E2E_MEDIA=media node --test tests/e2e/cafes.e2e.js
 *
 * E2E_CAFES: café folders, comma-separated; E2E_MEDIA: the media folder (one folder per slug).
 * Without E2E_CAFES nothing runs (the demo café's own checks are in smoke.e2e.js).
 *
 * Each café's menu opens on a phone with throttled 3G and a 4× slower processor; it fails over
 * 200 KB or 15 requests before item photos, over 3 s on typical 3G or 8 s on weak 3G, or with
 * an error in the console.
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startSite } from './site.js';

const BUDGET = { bytes: 200 * 1024, requests: 15 };
const NETWORKS = {
  typical: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8, ms: 3000 },
  weak: { latency: 400, downloadThroughput: 400e3 / 8, uploadThroughput: 400e3 / 8, ms: 8000 },
};
const PHOTO = /\/media\/[^/]+\/items\//;

const dirs = (process.env.E2E_CAFES ?? '')
  .split(',')
  .map((d) => d.trim())
  .filter(Boolean)
  .map((d) => path.resolve(d));
const media = process.env.E2E_MEDIA ? path.resolve(process.env.E2E_MEDIA) : undefined;

/** @type {Awaited<ReturnType<typeof startSite>>} */
let site;
/** @type {import('playwright').Browser} */
let browser;

if (dirs.length) {
  before(async () => {
    site = await startSite({ cafes: dirs, media });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    await site?.close();
  });
} else {
  test('real cafés: none given (the deploy repository sets E2E_CAFES)', { skip: true }, () => {});
}

for (const dir of dirs) {
  const slug = JSON.parse(readFileSync(path.join(dir, 'info.json'), 'utf8')).slug;

  test(`${slug}: within the page budget, usable within 3 s (typical 3G) and 8 s (weak 3G)`, async () => {
    for (const [name, network] of Object.entries(NETWORKS)) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        locale: 'fr-FR',
        timezoneId: 'Africa/Tunis',
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const { ms, ...conditions } = network;
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, ...conditions });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      /** @type {string[]} */
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      /** @type {{ url: string, bytes: number }[]} */
      const loaded = [];
      page.on('response', async (r) => {
        if (r.url().startsWith('data:')) return;
        const length = Number(
          r.headers()['content-length'] ?? (await r.body().catch(() => '')).length,
        );
        loaded.push({ url: new URL(r.url()).pathname, bytes: length });
      });

      const start = Date.now();
      await page.goto(`${site.url}/${slug}`);
      await page.locator('.dm-item').first().waitFor({ state: 'visible' });
      const time = Date.now() - start;
      await page.waitForLoadState('networkidle');
      const counted = loaded.filter((r) => !PHOTO.test(r.url));
      const bytes = counted.reduce((n, r) => n + r.bytes, 0);
      const summary = `${counted.length} requests, ${(bytes / 1024).toFixed(1)} KB before photos; usable after ${time} ms`;
      console.log(`${slug}, ${name} 3G: ${summary}`);
      if (name === 'typical')
        for (const r of counted)
          console.log(`  ${(r.bytes / 1024).toFixed(1).padStart(6)} KB  ${r.url}`);
      assert.ok(counted.length <= BUDGET.requests, `NFR-01: at most 15 requests (${summary})`);
      assert.ok(bytes <= BUDGET.bytes, `NFR-01: at most 200 KB (${summary})`);
      assert.ok(time <= ms, `NFR-02: usable within ${ms} ms on ${name} 3G (${summary})`);
      assert.deepEqual(errors, [], 'no error in the console');
      await context.close();
    }
  });
}
