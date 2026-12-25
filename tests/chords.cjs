'use strict';

// Режим «Созвучия»: объяснение, поиск терций и трезвучий. Ответы проверяются по высоте звука.
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {test} = require('node:test');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const OPEN = {6:40, 5:45, 4:50, 3:55, 2:59, 1:64};
test('Созвучия: шаги объяснения, терции, трезвучия и разбор ошибки', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390, height:844}}), errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto(pathToFileURL(join(__dirname, '../trainer.html')).href);
  await page.click('#tChord');
  const shown = () => page.$$eval('.c.root,.c.pt', cells => cells.map(c => c.dataset.s + ':' + c.dataset.f).sort().reverse().join(' '));
  const steps = [];
  for (let i = 0; i < 7; i++) { steps.push(await shown()); await page.click('[data-act=fwd]'); }
  assert.deepEqual(steps, ['6:9 6:8 6:5', '6:5 5:4', '6:5 5:3', '3:5 2:5', '6:5 5:4 4:2', '6:5 5:3 4:2', '4:5 3:4 2:3']);

  const root = () => page.$eval('.c.root', c => [+c.dataset.s, +c.dataset.f]);
  const tap = (s, f) => page.click(`.c[data-s="${s}"][data-f="${f}"]`);
  const seen = new Set();
  for (const [mode, size] of [['third', 2], ['triad', 3]]) {
    await page.click(`[data-ct=${mode}]`);
    for (let n = 0; n < 40; n++) {
      const [s, f] = await root(), text = await page.innerText('#prompt');
      const major = mode === 'third' ? text.startsWith('Большая') : text.includes('мажор');
      assert.ok(major || /Малая|минор/.test(text), text);
      const gaps = major ? [4, 7] : [3, 7];
      for (let i = 1; i < size; i++) await tap(s - i, OPEN[s] + f + gaps[i - 1] - OPEN[s - i]);
      const done = await page.innerText('#prompt');
      assert.match(done, /Верно/, text);
      assert.doesNotMatch(done, /♯♯|♭♭/);
      seen.add(mode + s + major);
      await page.click('[data-act=fwd]');
    }
  }
  assert.ok(seen.size >= 12, 'Разные струны и оба лада: ' + [...seen]);

  await page.click('#oRoot');
  assert.match(await page.innerText('#prompt'), /найди тонику/);
  assert.equal(await page.locator('.c.root').count(), 0);
  await page.click('#oRoot');
  const [s] = await root();
  await tap(s === 6 ? 1 : 6, 1);
  assert.match(await page.innerText('#prompt'), /Не та струна/);
  await tap(s - 1, 12);
  if (!/Верно/.test(await page.innerText('#prompt'))) assert.match(await page.innerText('#prompt'), /терция — на соседней струне/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const id of ['tMap', 'tQuiz', 'tEar']) await page.click('#' + id);
  assert.equal(await page.locator('[data-st]:visible').count(), 6);
  assert.deepEqual(errors, []);
});
