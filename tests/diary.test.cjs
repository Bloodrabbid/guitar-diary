'use strict';

// День на сайте сменяется в 5 утра.
const siteDay = (t = Date.now()) => new Date(t - 5 * 3600e3);
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

// Выполняем те же скрипты, что и на странице, без запуска приложения и сетевых запросов.
function diary(search = '', storage = new Map()) {
  const context = vm.createContext({
    URL, URLSearchParams,
    location: new URL('https://diary.test/index.html' + search),
    document: {querySelectorAll: () => [], getElementById: () => ({})},
    localStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    }
  });
  for (const file of ['base.js', 'diary.js']) {
    vm.runInContext(readFileSync(join(__dirname, '../js', file), 'utf8'), context, {filename: file});
  }
  return vm.runInContext(`({
    read: csv => last = analyse(parseCSV(csv)),
    targetBpm, activeTable, store, saveUrl, dayLog, dayRange, isoDay
  })`, context);
}

test('Одинаковое число и темп в двух таблицах дают две точки', () => {
  const table = ',Дата,1\r\n,BPM,80\r\n,"Гамма, вверх",8';
  const data = diary().read([table, table].join('\n\n'));
  assert.equal(data.summary.days, 2);
  assert.equal(data.ex[0].exercise, 'Гамма, вверх');
  assert.equal(data.ex[0].minutes, 16);
  assert.deepEqual(Array.from(data.tempo, row => row.table), [1, 2]);
});

test('Нулевой и запланированный темп не попадают на график', () => {
  const data = diary().read(',Дата,1,2,3\n,BPM,0,75,84\n,Хроматика,8,,6');
  assert.deepEqual(Array.from(data.tempo, row => row.bpm), [84]);
  assert.equal(data.summary.minutes, 14);
});

test('Темп дня учитывает последнюю сыгранную запись', () => {
  const app = diary();
  const day = siteDay().getDate();
  const previous = day === 1 ? 31 : day - 1;
  const before = previous === 1 ? 31 : previous - 1;
  const csv = bpm => `,Дата,${before},${previous},${day}\n,BPM,62,82,${bpm}\n,Гамма,5,,`;
  app.read(csv(''));
  assert.equal(app.targetBpm(), 64);
  app.read(csv('76'));
  assert.equal(app.targetBpm(), 76);
});

test('В новой таблице темп продолжается с последнего занятия предыдущей', () => {
  const app = diary(), day = siteDay().getDate(), before = (day + 29) % 31 + 1;
  app.read(`,Дата,${before}\n,BPM,48\n,Гамма,5\n\n,Дата,${day}\n,BPM,\n,Гамма,`);
  assert.equal(app.activeTable(), 2);
  assert.equal(app.targetBpm(), 50);
});

test('Тестовый дневник не читает PIN и не удаляет рабочие минуты', () => {
  const storage = new Map();
  const app = diary('', storage);
  app.store.set('pin', 'example');
  app.store.set('pending', 'minutes');
  for (const query of ['?fast=1', '?csv=day.csv', '?write=https://other.test/save']) {
    const demo = diary(query, storage);
    assert.equal(demo.store.get('pin'), '');
    assert.equal(demo.saveUrl, null);
    demo.store.set('pending', '');
    assert.equal(app.store.get('pending'), 'minutes');
  }
  assert.equal(diary('?write=/mock').saveUrl, 'https://diary.test/mock');
});

test('Упражнения 1–4 сохраняют круги и предупреждают за четыре ноты до смены', () => {
  const source = readFileSync(join(__dirname, '../js/exercises.js'), 'utf8');
  const {EX, changeCue} = vm.runInNewContext(source + '\n;({EX, changeCue})');
  for (const [i, length, count] of [[0,48,9], [1,20,6], [2,48,8], [3,200,4]]) {
    const ex = EX[i];
    assert.equal(ex.seq.length, length * count);
    assert.equal(ex.seq[length][7], 2);
    assert.equal(changeCue(ex, length - 4, 0, ex.seq.length - 1), 3);
  }
  for (const variant of EX[3].vars) {
    const ex = {...EX[3], ...variant};
    assert.deepEqual([0,200,400,600].map(i => ex.seq[i][1]), [12,10,7,5]);
    assert.equal(changeCue(ex, 16, 0, 799), 1);
    assert.equal(changeCue(ex, 36, 0, 799), 2);
    assert.equal(changeCue(ex, 196, 196, 199), 0);
  }
});

test('Дни получают даты назад от сегодня, пропуски остаются видны, таблицы-планы пропускаются', () => {
  const d = diary();
  const data = d.read([',Дата,30,31,1,3,4,5\n,BPM,40,42,44,46,,\n,Хроматика,8,9,10,11,,', ',Дата,3,4\n,BPM,130,132\n,Хроматика,,'].join('\n\n'));
  const now = new Date(2027, 0, 4), log = d.dayLog(data, now);
  assert.deepEqual([...log.keys()].sort(), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-03']);
  assert.deepEqual(Array.from(d.dayRange(log, now), x => x.entry?.minutes || 0), [8, 9, 10, 0, 11, 0]);
});

test('Для записи берётся таблица, где есть сегодняшнее число, даже если раньше выбрали другую', () => {
  const app = diary(), day = siteDay().getDate(), other = n => (day + n - 1) % 31 + 1;
  const table = (d, minutes) => `,Дата,${d}\n,BPM,\n,Гамма,${minutes}`;
  app.store.set('tbl', '1');
  app.read([table(other(3), 5), table(day, '')].join('\n\n'));
  assert.equal(app.activeTable(), 2);
  app.read([table(day, 5), table(day, '')].join('\n\n'));
  assert.equal(app.activeTable(), 1);
  // В более поздней таблице уже играли: прошлый месяц с тем же числом не подходит.
  app.read([table(day, 5), table(day, 5)].join('\n\n'));
  assert.equal(app.activeTable(), 2);
  app.read([table(other(3), 5), table(other(4), 5)].join('\n\n'));
  assert.equal(app.activeTable(), 2);
  app.store.set('tbl', '');
  app.read([table(other(3), 5), table(other(4), 5), table(day, '')].join('\n\n'));
  assert.equal(app.activeTable(), 3);
});
