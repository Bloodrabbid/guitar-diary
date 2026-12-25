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
  await page.click('[data-ct=learn]');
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

test('Интервалы: шаги, карта, поиск и угадывание всех двенадцати', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390, height:844}}), errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto(pathToFileURL(join(__dirname, '../trainer.html')).href);
  await page.click('#tChord');
  const SHORT = ['', 'м2', 'б2', 'м3', 'б3', 'ч4', 'тт', 'ч5', 'м6', 'б6', 'м7', 'б7', 'ч8'];
  const NAMES = ['', 'малая секунда', 'большая секунда', 'малая терция', 'большая терция', 'чистая кварта', 'тритон', 'чистая квинта', 'малая секста', 'большая секста', 'малая септима', 'большая септима', 'октава'];
  // Подписи на грифе всегда равны расстоянию от зелёной ноты.
  const labels = async () => {
    const cells = await page.$$eval('.c.root,.c.pt,.c.ok,.c.dim', all => all.map(c => [+c.dataset.s, +c.dataset.f, c.innerText.trim(), c.classList.contains('root')]));
    const root = cells.find(c => c[3]);
    return cells.filter(c => /^[мбтч]/.test(c[2])).map(([s, f, text]) => assert.equal(text, SHORT[OPEN[s] + f - OPEN[root[0]] - root[1]] || 'ч1')).length;
  };
  let labelled = 0;
  for (let i = 0; i < 8; i++) { labelled += await labels(); await page.click('[data-act=fwd]'); }
  assert.equal(labelled, 12 + 5 + 5 + 5);

  await page.click('[data-ct=imap]');
  for (let i = 0; i < 12; i++) {
    assert.ok(await labels() > 12);
    await page.click(`[data-i="${i + 1}"]`);
    assert.ok((await page.innerText('#prompt')).toLowerCase().startsWith(NAMES[i + 1]));
    assert.doesNotMatch(await page.innerText('#prompt'), /♯♯|♭♭/);
    await page.click('[data-act=move]');
  }

  const PITCH = {C:0, D:2, E:4, F:5, G:7, A:9, B:11}, pitch = x => (PITCH[x[0]] + (x[1] === '♯' ? 1 : x[1] === '♭' ? 11 : 0)) % 12;
  const found = new Set(), named = new Set();
  const checkDone = async n => {
    const text = await page.innerText('#prompt'), [, a, b] = text.match(/: ([A-G][♯♭]?) – ([A-G][♯♭]?),/);
    assert.match(text, /Верно/);
    assert.equal((pitch(b) - pitch(a) + 12) % 12, n % 12, text);
    await page.click('[data-act=fwd]');
  };
  for (const set of ['base', 'all']) {
    await page.click('[data-ct=ifind]');
    await page.click(`[data-iv=${set}]`);
    for (let k = 0; k < (set === 'all' ? 70 : 15); k++) {
      const text = (await page.innerText('#prompt')).toLowerCase(), n = NAMES.findIndex(x => x && text.startsWith(x)), to = +text.match(/на (\d)-й/)[1];
      const [s, f] = await page.$eval('.c.root', c => [+c.dataset.s, +c.dataset.f]);
      await page.click(`.c[data-s="${to}"][data-f="${OPEN[s] + f + n - OPEN[to]}"]`);
      found.add(n);
      await checkDone(n);
    }
    await page.click('[data-ct=iname]');
    for (let k = 0; k < (set === 'all' ? 70 : 15); k++) {
      const [root, note] = await page.evaluate(() => ['.c.root', '.c.tgt'].map(x => { const c = document.querySelector(x); return [+c.dataset.s, +c.dataset.f]; }));
      const n = OPEN[note[0]] + note[1] - OPEN[root[0]] - root[1];
      await page.click(`[data-i="${n}"]`);
      named.add(n);
      await checkDone(n);
    }
    if (set === 'base') assert.deepEqual([...new Set([...found, ...named])].sort((a, b) => a - b), [3, 4, 5, 7, 12]);
  }
  assert.ok(found.size >= 11 && named.size >= 11);
  await page.click('[data-i]:not([data-i="' + await page.evaluate(() => { const O = {6:40, 5:45, 4:50, 3:55, 2:59, 1:64}, [a, b] = ['.c.root', '.c.tgt'].map(x => document.querySelector(x).dataset); return O[b.s] + +b.f - O[a.s] - a.f; }) + '"])');
  assert.match(await page.innerText('#prompt'), /значит/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
});
