'use strict';

// Лишние минуты: старые тренировки, уснувший телефон, потерянный ответ скрипта.
// Запуск из корня с установленным Playwright. Запросы к таблице перехватываются.
// День на сайте сменяется в 5 утра.
const siteDay = (t = Date.now()) => new Date(t - 5 * 3600e3);
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {test} = require('node:test');
const {chromium} = require('playwright');

const types = {html:'text/html', js:'text/javascript', css:'text/css', svg:'image/svg+xml', webmanifest:'application/json'};
const DAY = 864e5;

test('В дневник попадает только сыгранное время', async t => {
  const server = createServer(async (req, res) => {
    const file = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html';
    try {
      const body = await readFile(join(__dirname, '..', file));
      res.writeHead(200, {'Content-Type':(types[file.split('.').pop()] || 'application/octet-stream') + ';charset=utf-8'}).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const browser = await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
  t.after(() => browser.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html?csv=/diary.csv&write=/save';

  // Таблица с одной строкой на упражнение. Скрипт пишет в неё и при потерянном ответе.
  async function open(saved = {}, reply = 'ok', options = {}) {
    const context = await browser.newContext({serviceWorkers:'block', ...options}), page = await context.newPage();
    const cells = {}, writes = [], state = {reply};
    page.setDefaultTimeout(6000);
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.pathname === '/diary.csv') {
        const days = Array.from({length:31}, (_,i) => i+1);
        return route.fulfill({contentType:'text/csv;charset=utf-8', body:[',Дата,' + days, ',BPM,' + days.map(d => cells['BPM|' + d] ?? ''),
          ...Array.from({length:17}, (_,i) => ',Упр' + (i+1) + ',' + days.map(d => cells['Упр' + (i+1) + '|' + d] ?? ''))].join('\n')});
      }
      if (u.pathname === '/save') {
        const data = route.request().postDataJSON();
        writes.push(data);
        if (state.reply !== 'lost-before') {
          for (const [name,v] of Object.entries(data.minutes)) cells[name + '|' + data.day] = v;
          if (data.bpm != null) cells['BPM|' + data.day] = data.bpm;
        }
        if (state.reply !== 'ok') return route.abort();
        return route.fulfill({json:{ok:true, written:Object.keys(data.minutes).length + Number(data.bpm != null)}});
      }
      return u.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    await page.addInitScript(data => {
      if (sessionStorage.ready) return;
      sessionStorage.ready = 1;
      localStorage.setItem('gd-test-pin', '1');
      for (const [k,v] of Object.entries(data)) localStorage.setItem('gd-test-' + k, JSON.stringify(v));
    }, saved);
    await page.goto(url);
    await page.waitForFunction(() => diaryLive);
    return {page, cells, writes, state, close:() => context.close()};
  }
  const training = (time, more = {}) => ({d:siteDay(time).toDateString(), i:0, bpm:40, played:2400, elapsed:2400, acc:{1:2400}, ...more});
  const play = async page => {
    await page.click('#train');
    if (!await page.evaluate(() => S.run)) await page.click('#p-go');
    await page.waitForFunction(() => S.played > 0 && S.run && !S.cd);
  };
  const played = page => page.evaluate(() => S.played);
  const skip = (page, ms) => page.evaluate(n => { const now = performance.now.bind(performance); performance.now = () => now() + n; }, ms);

  await t.test('Вчерашняя тренировка ждёт отдельно и пишется за вчера', async () => {
    const yesterday = Date.now() - DAY, a = await open({training:training(yesterday)});
    assert.equal(await a.page.isVisible('#train-resume'), false);
    await play(a.page);
    assert.ok(await played(a.page) < 60);
    await a.page.click('#p-x');
    await a.page.click('#draft-list button');
    assert.equal(await a.page.inputValue('#d-list input[data-n="1"]'), '40');
    await a.page.click('#d-save');
    await a.page.waitForSelector('#d-form', {state:'hidden'});
    assert.equal(a.writes[0].day, siteDay(yesterday).getDate());
    assert.equal(a.writes[0].minutes['Упр1'], 40);
    assert.equal(await a.page.evaluate(() => localDrafts().length), 0);
    await a.close();
  });
  await t.test('Минуты курса за прошлый день без даты тоже отделяются', async () => {
    const a = await open({pending:{acc:{1:2400},bpm:40}, resume:{d:siteDay(Date.now() - 2*DAY).toDateString()}});
    assert.equal(await a.page.isVisible('#pend'), false);
    assert.equal(await a.page.evaluate(() => dayStamp(localDrafts()[0].date)), siteDay(Date.now() - 2*DAY).toDateString());
    await a.close();
  });
  await t.test('Сегодняшняя тренировка продолжается', async () => {
    const a = await open({training:training(Date.now(), {t:Date.now() - 60e3})});
    await play(a.page);
    assert.ok(await played(a.page) >= 2400);
    await a.close();
  });
  await t.test('Лишнюю запись можно удалить вторым нажатием', async () => {
    const a = await open({training:training(Date.now() - DAY)});
    await a.page.click('#draft-list button');
    await a.page.click('#d-drop');
    assert.equal(await a.page.evaluate(() => localDrafts().length), 1);
    await a.page.click('#d-drop');
    assert.equal(await a.page.evaluate(() => localDrafts().length), 0);
    assert.equal(a.writes.length, 0);
    await a.close();
  });
  await t.test('Время сна телефона не засчитывается', async () => {
    const a = await open();
    await play(a.page);
    await skip(a.page, 1800e3);
    await a.page.waitForFunction(() => !S.run);
    assert.ok(await played(a.page) < 60);
    assert.match(await a.page.textContent('#p-step'), /не засчитано/);
    await a.page.click('#p-go');
    await a.page.waitForFunction(() => S.run && !S.cd);
    await a.page.click('#p-x');
    await a.page.click('#go');
    await a.page.waitForFunction(() => S.left < S.total);
    await skip(a.page, 1800e3);
    await a.page.waitForFunction(() => !S.run);
    assert.equal(await a.page.evaluate(() => S.i), 0);
    assert.ok(await a.page.evaluate(() => S.acc[1]) < 60);
    await a.close();
  });
  await t.test('После блокировки телефона звук собирается заново по нажатию', async () => {
    const a = await open({}, 'ok', {hasTouch:true, isMobile:true, viewport:{width:390,height:844}});
    const hide = hidden => a.page.evaluate(v => {
      Object.defineProperty(document, 'hidden', {value:v, configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    // Как на iPhone: звук живёт, только если контекст создан или разбужен внутри нажатия, а прежние закрыты до этого.
    await a.page.evaluate(() => {
      const Real = window.AudioContext, active = () => navigator.userActivation.isActive;
      window.made = [];
      window.AudioContext = class extends Real {
        constructor() { super(); this.byTap = active(); this.alone = made.every(c => c.shut); made.push(this); }
        close() { this.shut = true; return super.close(); }
        resume() { if (!active()) window.badResume = true; return super.resume(); }
      };
      resetAudio();
    });
    const lock = async () => { await a.page.evaluate(() => { window.old = ac; }); await hide(true); await hide(false); };
    const sounding = () => a.page.waitForFunction(() => S.run && !S.cd && ac && ac !== window.old && ac.state === 'running' && M.bus && ac.byTap && ac.alone && !window.badResume);
    await play(a.page);
    await lock();
    assert.equal(await a.page.evaluate(() => S.run), false);
    assert.match(await a.page.textContent('#p-step'), /Продолжить/);
    assert.equal(await a.page.locator('#p-reload').isVisible(), true);
    await a.page.click('#p-go');
    await sounding();
    await a.page.click('#p-x');
    // Экран погас на отдыхе: отдых идёт, следующее упражнение ждёт нажатия.
    await a.page.click('#go');
    await a.page.waitForFunction(() => S.left < S.total);
    await a.page.evaluate(() => { S.left = .1; });
    await a.page.waitForFunction(() => S.phase === 'rest');
    await lock();
    assert.equal(await a.page.evaluate(() => S.run), true);
    await a.page.evaluate(() => { S.left = .1; });
    await a.page.waitForFunction(() => S.phase === 'work' && !S.run && S.i === 1);
    await a.page.click('#p-go');
    await sounding();
    // Нажатие во время отдыха возвращает звук заранее, лишней паузы нет.
    await a.page.evaluate(() => { S.left = .1; });
    await a.page.waitForFunction(() => S.phase === 'rest');
    await lock();
    await a.page.click('#p-name');
    await a.page.evaluate(() => { S.left = .1; });
    await sounding();
    assert.equal(await a.page.evaluate(() => S.i), 2);
    await a.page.click('#p-x');
    // Уход в фон закрывает звук сразу, сигнал отдыха не создаёт новый без нажатия.
    await a.page.click('#go');
    await a.page.waitForFunction(() => S.run && !S.cd && ac);
    await hide(true);
    assert.deepEqual(await a.page.evaluate(() => [ac, made.every(c => c.shut)]), [null, true]);
    await a.page.evaluate(() => chime());
    assert.equal(await a.page.evaluate(() => ac), null);
    await hide(false);
    assert.equal(await a.page.locator('#p-reload').isVisible(), true);
    // Браузер не сообщил об уходе в фон: сон виден по разрыву таймера.
    await a.page.click('#p-go');
    await a.page.waitForFunction(() => S.run && !S.cd && ac);
    await a.page.evaluate(() => { heartbeat -= 60000; });
    await a.page.waitForFunction(() => !S.run && ac === null);
    await a.page.click('#p-go');
    await sounding();
    // Контекст застыл при включённом экране: просим нажать, сами ничего не пересобираем.
    await a.page.evaluate(() => { window.count = made.length; ac.suspend(); });
    await a.page.waitForFunction(() => S.audioBlocked && !S.run);
    assert.equal(await a.page.evaluate(() => made.length === count && !window.badResume), true);
    await a.page.click('#p-go');
    await sounding();
    await a.page.click('#p-x');
    // Запасная кнопка перезагружает страницу, место и минуты остаются.
    await a.page.click('#go');
    await a.page.waitForFunction(() => S.run && !S.cd && S.left < S.total);
    await lock();
    const before = await a.page.evaluate(() => { keep(); return [S.i, Math.round(S.left), readData('pending').acc]; });
    await a.page.click('#p-reload');
    await a.page.waitForFunction(() => typeof diaryLive !== 'undefined' && !S);
    assert.deepEqual(await a.page.evaluate(() => { const r = getResume(); return [r.i, Math.round(r.left), readData('pending').acc]; }), before);
    // Метроном на главной.
    await a.page.click('#metro-go');
    await lock();
    assert.equal(await a.page.evaluate(() => M.mode), null);
    await a.page.click('#metro-go');
    await a.page.waitForFunction(() => M.mode === 'metro' && ac !== window.old && ac.state === 'running');
    await a.close();
  });
  await t.test('Плеер, оставленный на паузе на ночь, начинает счёт заново', async () => {
    const a = await open();
    await play(a.page);
    await a.page.click('#p-go');
    await a.page.evaluate(n => { S.acc = {1:2400}; S.played = 2400; S.at = Date.now() - n; }, DAY);
    await a.page.click('#p-go');
    assert.ok(await played(a.page) < 60);
    assert.equal(await a.page.evaluate(() => localDrafts()[0].minutes[1]), 40);
    await a.close();
  });
  await t.test('Потерянный ответ не удваивает минуты', async () => {
    const a = await open({training:training(Date.now(), {t:Date.now() - 60e3})}, 'lost-after');
    await play(a.page);
    await a.page.click('#p-fin');
    await a.page.click('#d-save');
    await a.page.waitForSelector('#d-form', {state:'hidden'});
    assert.match(await a.page.textContent('#d-sum'), /Записано/);
    assert.equal(a.cells['Упр1|' + siteDay().getDate()], 40);
    assert.equal(await a.page.evaluate(() => store.get('training')), '');
    await a.close();
  });
  await t.test('Не дошедшую запись можно отправить ещё раз', async () => {
    const a = await open({training:training(Date.now(), {t:Date.now() - 60e3})}, 'lost-before');
    await play(a.page);
    await a.page.click('#p-fin');
    await a.page.click('#d-save');
    await a.page.getByText('не дошла').waitFor();
    a.state.reply = 'ok';
    await a.page.click('#d-save');
    await a.page.waitForSelector('#d-form', {state:'hidden'});
    assert.equal(a.cells['Упр1|' + siteDay().getDate()], 40);
    await a.close();
  });
});
