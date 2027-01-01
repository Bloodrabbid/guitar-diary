'use strict';

// Программа на 90 минут: состав занятий по дням, удары, перерыв, память о месте и пропущенных днях.
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {join, extname} = require('node:path');
const {test} = require('node:test');
const {chromium} = require('playwright');

const root = join(__dirname, '..');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml'};
test('Программа: четыре занятия, удары по кругу, место в треугольнике и пропуск дня', async t => {
  const names = ['Хром6', 'Хром1', 'Змейка', 'Треугольник', 'Hammer', 'Pull', 'П½', 'П1', 'Вибрато', 'Slide', 'Фл', 'Подцепы', 'Штрих', 'Down', 'Перебор', 'Пента', 'Трезвучия'];
  const csv = [',Дата,' + Array.from({length:31}, (_, i) => i + 1), ',BPM,' + Array(31).fill(40), ...names.map((n, i) => `${i + 1},${n},` + Array(31).fill(i ? '' : 5))].join('\n');
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/test.csv') return res.setHeader('content-type', 'text/csv; charset=utf-8').end(csv);
    try { res.setHeader('content-type', types[extname(path)] || 'text/plain').end(await readFile(join(root, path))); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({serviceWorkers:'block'}), errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await page.clock.install({time:new Date(2027, 0, 11, 18)});
  const url = `http://127.0.0.1:${server.address().port}/index.html?csv=/test.csv`;
  const open = async day => { await page.clock.setSystemTime(new Date(2027, 0, day, 18)); await page.goto(url); await page.waitForFunction('diaryLive'); };
  const state = () => page.evaluate(() => { const p = plan(); return {n:p.program, min:duration(p), play:playTime(p), ids:p.slots.map(s => s.id).join(), picks:p.slots.map(s => s.picks).join(), rest:p.slots.findIndex(s => s.rest === 5)}; });
  const first = '3,1,2,4,16,4,5,7,8,17', second = '16,4,5,7,8,17,3,1,2,4';

  await open(11);
  assert.deepEqual(await state(), {n:0, min:90, play:77, ids:first, picks:'low,low,low,auto,low,auto,1,1,1,1', rest:3});
  assert.equal(await page.evaluate(() => plan().slots.map(s => s.work).join()), '9,9,7,13,8,13,4,2,2,10');
  assert.match(await page.innerText('#resume-note'), /Змейка, 9 мин/);
  // Открыл и сразу закрыл — занятие не засчитано.
  await page.click('#go');
  await page.click('#p-x');
  assert.equal(await page.evaluate(() => readData('program', null)), null);

  await page.evaluate(() => store.set('resume', ''));
  await open(12);
  assert.equal((await state()).n, 0);
  await page.click('#go');
  assert.equal(await page.inputValue('#pick-mode'), 'low');
  assert.deepEqual(await page.evaluate(() => [...new Set(S.picks[0].map(p => p.level))]), [1, 2]);
  assert.equal(await page.evaluate(() => S.total), 540);
  for (let i = 0; i < 3; i++) await page.click('#p-next');
  assert.equal(await page.innerText('#p-name'), 'Треугольник');
  await page.evaluate(() => { showStep(86, 0, 1); S.left = 500; keep(); });
  await page.reload();
  await page.waitForFunction('diaryLive');
  assert.match(await page.innerText('#h-duration'), /^58 мин/);
  await page.click('#go');
  assert.deepEqual(await page.evaluate(() => [S.index, S.cycle, workOf(S, S.i), restOf(S, S.i), S.slots[4].picks]), [86, 1, 13, 5, 'low']);
  await page.evaluate(() => { S.left = .01; });
  await page.clock.runFor(4000);
  assert.deepEqual(await page.evaluate(() => [S.phase, S.total]), ['rest', 300]);
  // На отдыхе виден гриф следующего упражнения. Выход в это время не теряет его место и удары.
  assert.equal(await page.innerText('#p-name'), 'Пентатоника, паттерн 1');
  assert.match(await page.innerText('#p-count'), /дальше · 5 из 10/i);
  assert.match(await page.innerText('#p-step'), /^Начнёшь отсюда: 6-я струна · 5-й лад · палец 1/);
  assert.equal(await page.evaluate(() => S.i + ' ' + S.exercise.n), '3 16');
  await page.click('#p-next');
  assert.deepEqual(await page.evaluate(() => [S.i, S.phase, S.exercise.n]), [4, 'work', 16]);
  await page.evaluate(() => { const p = readData('program', null); p.spots['4-1'] = {index:44, cycle:0}; store.set('program', JSON.stringify(p)); S.left = .01; });
  await page.clock.runFor(4000);
  assert.deepEqual(await page.evaluate(() => [S.phase, S.exercise.n, S.index, S.picks[0][S.index].level]), ['rest', 4, 44, 2]);
  await page.click('#p-x');
  await page.click('#go');
  assert.deepEqual(await page.evaluate(() => [S.i, S.phase, S.index, pickMode.value]), [5, 'work', 44, 'auto']);
  await page.click('#p-x');

  // День пропущен: следующее занятие идёт по порядку, со второго блока.
  await open(14);
  const next = await state();
  assert.deepEqual([next.n, next.ids, next.picks, next.rest, next.min], [1, second, 'low,auto,1,1,1,1,low,low,low,auto', 5, 90]);
  // Подпись в плане совпадает с тем, что покажет плеер: и со смещением, и без него.
  for (const shift of ['', '0']) {
    await page.evaluate(v => { store.set('shift', v); store.set('resume', ''); }, shift);
    await open(14);
    const text = await page.locator('#plan li').nth(9).innerText();
    await page.evaluate(() => { P.from = 9; startPlan(); setRun(false); });
    const real = await page.evaluate(() => S.picks[S.cycle][S.index].level + ' ' + S.exercise.seq[S.index][0]);
    assert.equal(real, text.match(/, (\d) удар/)[1] + ' 4', text);
    assert.match(text, /со струн 4–3/i);
    await page.click('#p-x');
  }
  await page.evaluate(() => { store.set('shift', ''); P.from = 0; });
  await page.evaluate(() => { const p = readData('program', null); store.set('program', JSON.stringify({...p, n:3, d:'вчера'})); store.set('resume', ''); });
  await open(15);
  assert.deepEqual([(await state()).n, (await state()).ids], [4, first]);
  await page.evaluate(() => { const p = readData('program', null); store.set('program', JSON.stringify({...p, n:1})); });
  await open(15);
  assert.equal((await state()).picks, 'high,high,high,auto,high,auto,1,1,1,1');
  assert.match(await page.locator('#plan li').first().innerText(), /3 и 4 удара/);
  await page.click('#go');
  assert.deepEqual(await page.evaluate(() => [...new Set(S.picks[0].map(p => p.level))]), [3, 4]);
  for (let i = 0; i < 3; i++) await page.click('#p-next');
  assert.deepEqual(await page.evaluate(() => [S.index, S.cycle]), [84, 1]);
  await page.click('#p-x');

  // Игра через полночь остаётся во вчерашнем дне, следующее занятие начинается утром.
  const at = async (day, hour) => { await page.clock.setSystemTime(new Date(2027, 0, day, hour, 20)); await page.goto(url); await page.waitForFunction('diaryLive'); };
  const shown = () => page.evaluate(() => [todayKey(), dayKeyOf(Date.now()), plan().program, !!getResume()]);
  await page.evaluate(() => { store.set('resume', ''); store.set('program', JSON.stringify({n:5, d:'раньше', spots:{}})); });
  await at(20, 23);
  assert.deepEqual(await shown(), ['1|20', '1|20', 6, false]);
  await page.click('#go');
  await page.click('#p-next');
  await page.click('#p-x');
  await at(21, 0);
  assert.deepEqual(await shown(), ['1|20', '1|20', 6, true]);
  assert.match(await page.innerText('#today-date'), /20 января/i);
  await at(21, 4);
  assert.deepEqual(await shown(), ['1|20', '1|20', 6, true]);
  await at(21, 6);
  assert.deepEqual(await shown(), ['1|21', '1|21', 7, false]);
  // Запись старой версии: занятие за полночь считалось новым днём, номер не должен застрять.
  await page.evaluate(() => store.set('program', JSON.stringify({n:0, d:new Date().toDateString(), spots:{}})));
  await at(21, 18);
  assert.equal((await shown())[2], 1);
  assert.deepEqual(errors, []);
});
