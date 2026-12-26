'use strict';

// Запуск из корня с установленным Playwright. Запросы к таблице и скрипту перехватываются.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {test} = require('node:test');

async function verifyStudio(browser, url) {
  const context = await browser.newContext({viewport:{width:1280,height:800}});
  const t = await context.newPage();
  const writes = [], errors = [], passed = [];
  const el = id => t.locator('#' + id);
  const click = id => el(id).click();
  const text = id => el(id).textContent();
  const check = (ok, name) => {
    if (!ok) throw new Error(name);
    passed.push(name);
  };
  const nav = async id => {
    await t.locator('.nav a[href="#' + id + '"]').click();
    await el(id).waitFor({state:'visible'});
  };
  t.setDefaultTimeout(6000);
  t.on('pageerror', err => errors.push(err.message));
  let days = 1;
  const csv = () => [
    ',Дата,1,2,3,4,5,6,7,8',
    ',BPM,50,52,54,56,58,60,62,64',
    ...Array.from({length:17}, (_,i) => ',Упр' + (i+1) + ',' +
      Array.from({length:8}, (_,j) => i === 0 && j < days ? '8' : '').join(','))
  ].join('\n');
  await context.route(/^https?:/, route => {
    const headers = {'Access-Control-Allow-Origin':'*'};
    if (route.request().method() === 'POST') {
      const data = route.request().postDataJSON();
      writes.push(data);
      const written = Object.keys(data.minutes).length + Number(data.bpm != null);
      return route.fulfill({json:{ok:true,written}, headers});
    }
    if (route.request().url().includes('docs.google.com')) {
      return route.fulfill({contentType:'text/csv;charset=UTF-8', body:csv(), headers});
    }
    return route.abort();
  });

  // Только синтетический сигнал, не запрашиваем микрофон компьютера.
  await t.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {value:{async getUserMedia() {
      const audio = new AudioContext(), tone = audio.createOscillator(), out = audio.createMediaStreamDestination();
      tone.frequency.value = 110;
      tone.connect(out);
      tone.start();
      window.testStream = out.stream;
      return out.stream;
    }}});
  });
  try {
    await t.goto(url + '?fast=1');
    await el('k-hours').getByText('0,1').waitFor({state:'attached'});
    check(await t.locator('#plan li').count() === 5 && await text('h-duration') === '48 мин', 'Первая неделя');
    check((await text('plan')).includes('Треугольник') && (await text('plan')).includes('Квадрат'), 'Два захода № 4');
    await click('go');
    check(await el('p-bpm').isEditable() === false && await el('p-next').isVisible(), 'Ограничения курса');
    await t.waitForFunction(() => document.getElementById('p-time').textContent === '0:03');
    await click('p-go');
    const step = await text('step-number');
    const hand = await text('pick-count');
    await click('p-x');
    await t.reload();
    check(await text('go-t') === 'Продолжить', 'Восстановление плана');
    await click('go');
    check(await text('step-number') === step, 'Восстановление позиции');
    check(await text('pick-count') === hand, 'Восстановление счёта медиатора');
    await t.waitForFunction(() => document.getElementById('p-phase').textContent === 'Отдых');
    check((await text('p-name')).includes('одной струне') && (await text('p-step')).startsWith('Начнёшь отсюда'), 'Подсказка на отдыхе');
    // Имитируем потерю аудиоконтекста во время перерыва между упражнениями.
    await t.evaluate(async () => {
      const previous = ac;
      await previous.close();
      window.testNotes = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context !== previous && this.buffer) window.testNotes++;
        return start.apply(this, args);
      };
    });
    await t.waitForFunction(() => window.testNotes >= 2 && ac.state === 'running');
    check((await text('p-name')).includes('одной струне'), 'Гитара возобновилась во втором упражнении');
    await click('p-fin');
    await click('d-drop');
    await click('edit-plan');
    await click('apply-plan');
    days = 7;
    await t.reload();
    await t.locator('#plan li').nth(9).waitFor();
    check(await text('h-duration') === '90 мин', 'После первой недели');
    await click('manual');
    check(await el('d-save').isDisabled(), 'Отключение записи с ускоренным таймером');
    await click('d-drop');
    await t.goto(url);
    await t.locator('#plan li').nth(9).waitFor();
    await click('manual');
    await el('d-day').selectOption('1|1');
    await t.locator('#d-list [data-n="1"]').fill('5');
    await el('d-bpm').fill('70');
    await el('d-pin').fill('1234');
    await click('d-save');
    await el('d-after').waitFor();
    check(writes.length === 1 && writes[0].minutes['Упр1'] === 13 && writes[0].bpm === 70, 'Сумма минут');
    await click('p-x');

    await t.goto(url);
    await click('edit-plan');
    await click('auto');
    await el('set-work').fill('3');
    await el('set-rest').fill('0');
    await el('set-tempo').fill('180');
    await t.locator('#queue li:first-child button').nth(1).click();
    await el('choose').selectOption('4');
    await click('add-slot');
    await el('preset-name').fill('Тест');
    await click('apply-plan');
    await t.reload();
    check(await text('h-duration') === '18 мин' && await text('h-tempo') === '180 BPM', 'Свой план');
    check((await t.locator('#plan li').first().innerText()).includes('одной струне'), 'Порядок');
    await click('edit-plan');
    await t.locator('#queue li:first-child button').last().click();
    await el('presets').selectOption('0');
    check(await t.locator('#queue li').count() === 6, 'Загрузка плана с повторами');
    await click('apply-plan');
    await click('prefs-open');
    await el('lead').selectOption('0');
    await click('lefty');
    await t.keyboard.press('Escape');
    await click('go');
    await click('p-go');
    check(await t.locator('#p-diag g[transform]').count() === 1, 'Отражение грифа');
    await t.locator('#loop summary').click();
    await el('loop-a').fill('3');
    await el('loop-b').fill('5');
    await click('loop-go');
    await click('p-go');
    await t.waitForFunction(() => document.getElementById('step-number').textContent === '5 / 120');
    await t.waitForFunction(() => document.getElementById('step-number').textContent === '3 / 120');
    await click('p-x');
    await t.reload();
    await click('go');
    check((await text('loop-title')).includes('3–5'), 'Восстановление повтора');
    await click('p-next');
    check((await text('p-name')).includes('6 струнах'), 'Переход по своему плану');
    await click('p-x');

    await click('metro-go');
    await el('meter').selectOption('3');
    await click('t-up');
    check(await t.locator('#beats i').count() === 3 && await text('h-tempo') === '180 BPM', 'Независимый метроном');
    await click('metro-go');
    await click('tuner-open');
    await click('listen');
    await t.waitForFunction(() => document.getElementById('pitch-hint').textContent.includes('в строю'));
    check(await text('pitch-name') === 'A2', 'Распознавание 110 Гц');
    await t.keyboard.press('Escape');
    await t.waitForFunction(() => window.testStream.getTracks().every(track => track.readyState === 'ended'));

    await nav('technique');
    check(await t.locator('.excard').count() === 17, 'Все исходные упражнения');
    await el('find').fill('треугольник');
    await t.locator('.star').click();
    await el('find').fill('');
    await click('only-stars');
    await t.locator('.exercise').click();
    await t.locator('#p-vars button').last().click();
    check((await text('p-step')).includes('квадрат'), 'Вариант фигуры');
    await click('use-tab');
    await t.locator('.tab-col').nth(3).click();
    check(await text('step-number') === '4 / 800', 'Выбор шага в табах');
    await t.locator('#round-options summary').click();
    await click('o-shift');
    check(await text('step-number') === '4 / 200', 'Повтор первого круга');
    await click('o-shift');
    await click('use-neck');
    const stepBefore = await text('step-number');
    await el('position').focus();
    await t.keyboard.press('Tab');
    await t.keyboard.press('ArrowRight');
    check(await text('step-number') === stepBefore, 'Стрелка на кнопке с клавиатуры не листает шаги');
    await click('step-back');
    await t.keyboard.press('ArrowRight');
    check(await text('step-number') !== stepBefore, 'Стрелка после клика мышью листает шаги');
    await click('p-x');
    await click('only-stars');
    for (let i=0; i<17; i++) {
      await t.locator('.exercise').nth(i).click();
      check(await text('pick-stroke') === '↓ Downstroke' && await text('pick-count') === 'Удар 1 из 1', 'Начальный штрих № ' + (i+1));
      if (i === 4) {
        await el('pick-mode').selectOption('4');
        await click('step-forward');
        check(await text('pick-stroke') === 'Легато' && await t.locator('#p-diag .held-note').count() === 1, 'Зажатый 5-й лад');
        await click('use-tab');
        check(await t.locator('.tab-col[aria-current=true] .tab-mark').textContent() === '·H', 'Hammer-on без удара медиатором');
        await click('use-neck');
        await el('pick-mode').selectOption('auto');
      }
      await el('position').press('End');
      check((await text('step-number')).split(' / ')[0] === await el('position').getAttribute('max'), await text('p-name'));
      await click('p-x');
    }
    await nav('progress');
    await t.locator('#tempo circle').first().waitFor();
    check(await t.locator('#bars li').count() === 17 && await t.locator('#tempo circle').count() === 7, 'График и минуты');
    await nav('fretboard');
    const fretboard = t.frameLocator('#frame');
    for (const id of ['tQuiz','tEar','tMap']) await fretboard.locator('#'+id).click();
    check(await fretboard.locator('#board .c').count() === 78, 'Ноты на грифе');
    await nav('today');
    for (const width of [320,390,768,1024,1440]) {
      await t.setViewportSize({width,height:800});
      check(await t.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Ширина ' + width);
    }
    check(writes.length === 1, 'Нет лишних записей');
    check(!errors.length, errors.join(', ') || 'Без ошибок JavaScript');
    return passed.length;
  } finally {
    await context.close();
  }
}

test('Гитарный тренажёр', async () => {
  const browser = await chromium.launch();
  try {
    await verifyStudio(browser, pathToFileURL(resolve(__dirname, '../index.html')).href);
  } finally {
    await browser.close();
  }
});
