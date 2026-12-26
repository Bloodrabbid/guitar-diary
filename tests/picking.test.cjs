'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const source = ['exercises', 'picking', 'diagram'].map(name =>
  readFileSync(join(__dirname, '../js/' + name + '.js'), 'utf8')).join('\n');
const {EX, pickingPlan, pickStep, diagram} = vm.runInNewContext(
  source + '\n;({EX, pickingPlan, pickStep, diagram})', {prefs:{lefty:false}});
const plan = (n, mode = 'auto', cycle = 0) => pickingPlan(EX[n-1], 0, EX[n-1].seq.length-1, mode, cycle, true);
const hits = notes => notes.reduce((total, note) => total + note.hits, 0);

test('Четыре прохода хроматики, оба разворота и новый цикл', () => {
  const notes = plan(1);
  for (let i = 0; i < notes.length; i += 4) {
    assert.equal(hits(notes.slice(i, i+4)), 1 + Math.floor(i/48) % 4);
    assert.equal(notes[i].dir, i % 48 < 24 ? -1 : 1);
  }
  assert.deepEqual(Array.from(notes.slice(0,4), n => n.hits), [1,0,0,0]);
  assert.deepEqual(Array.from(notes.slice(48,52), n => n.hits), [1,0,1,0]);
  assert.equal(plan(1, 'auto', 1)[0].level, 2);
});

test('Смена позиции на той же струне не обнуляет счёт', () => {
  for (let k = 1; k <= 4; k++) {
    const notes = plan(2, 'auto', k-1);
    for (let i = 0; i < 120; i += 20) assert.equal(hits(notes.slice(i,i+20)), k);
  }
});

test('Змейка меняет штрих на крайних струнах, повторяет короткие группы в темпе', () => {
  const notes = plan(3);
  for (let i = 0; i < notes.length; i += 2) {
    assert.equal(notes[i].dir, i % 24 < 12 ? -1 : 1);
    assert.equal(hits(notes.slice(i,i+2)), 1 + Math.floor(i / 48) % 4);
  }
  let cur = {index:144, hit:0, cycle:0};
  const events = [];
  for (let i = 0; i < 4; i++) {
    events.push([cur.index, cur.hit]);
    cur = pickStep(notes, cur.index, cur.hit, 144, 145, cur.cycle);
  }
  assert.deepEqual(events, [[144,0],[144,1],[145,0],[145,1]]);
  assert.equal(cur.index, 144);
  assert.equal(cur.cycle, 1);
});

test('Hammer-on держит 5-й лад, на второй ноте пары всегда легато', () => {
  const hammer = EX[4];
  for (let k = 1; k <= 4; k++) {
    for (const n of [5,6]) {
      const notes = plan(n, String(k));
      assert.equal(hits(notes), k);
      for (const i of [1,3,5]) assert.equal(notes[i].hits, 0);
      assert.equal(pickingPlan(EX[n-1],1,1,String(k),0)[1].hits, 0);
    }
  }
  assert.deepEqual(Array.from(hammer.hold), [3,5]);
  for (let i = 0; i < 6; i++) {
    assert.match(diagram(hammer, i, true), /held-note/);
    assert.equal(hammer.seq[i][0], 3);
    assert.equal(hammer.seq[i][1] - hammer.fing + 1, [1,2,1,3,1,4][i]);
  }
});

test('Оба варианта фигур, все упражнения, фрагменты и исходный режим', () => {
  for (const ex of EX.flatMap(e => e.vars ? e.vars.map(v => ({...e,...v})) : [e])) {
    assert.equal(pickingPlan(ex,0,ex.seq.length-1,'original',0), null);
    for (const k of [1,2,3,4]) {
      const notes = pickingPlan(ex,0,ex.seq.length-1,String(k),0,true);
      assert.equal(notes.length, ex.seq.length);
      assert.equal(notes[0].dir, -1, ex.t + ' начинается с Downstroke');
      assert.ok(notes.every(n => n.level === k && Math.abs(n.dir) === 1 && n.hits >= 0 && n.done + n.hits <= k));
      assert.equal(hits(pickingPlan(ex,0,0,'auto',k-1)), k);
    }
  }
  assert.equal(plan(11)[5].dir, -1);
  assert.equal(plan(11)[6].dir, 1);
  assert.equal(plan(5, 'auto', 1)[0].dir, 1);
  assert.equal(pickStep(null,1,0,1,3,0).index, 2);
});

test('По умолчанию все ноты медиатором, кроме специальных приёмов', () => {
  for (const ex of EX) {
    const notes = pickingPlan(ex, 0, ex.seq.length-1, '1', 0);
    if ([5,6].includes(ex.n)) {
      assert.equal(notes[1].hits,0);
      assert.equal(notes[0].hits,1);
    } else {
      assert.ok(notes.every(p => p.hits === 1),ex.t);
      const repeated = pickingPlan(ex, 0, ex.seq.length-1, '3', 0);
      assert.ok(repeated.every(p => p.hits === 3),ex.t);
    }
  }
});

test('Пентатоника: пять паттернов из нот ля минорной, тоники отмечены, на развороте меняется штрих', () => {
  const open = {6:40, 5:45, 4:50, 3:55, 2:59, 1:64}, penta = EX[15];
  assert.equal(penta.n, 16);
  assert.deepEqual(Array.from(penta.vars, v => v.seq.filter((x, i) => i < 12 && x[2] === 'root').map(x => x[0] + ':' + x[1]).join(' ')),
    ['6:5 4:7 1:5', '4:7 2:10', '5:12 2:10', '5:12 3:14', '6:5 3:2 1:5']);
  for (const v of penta.vars) {
    const ex = {...penta, ...v}, notes = pickingPlan(ex, 0, 23, '1', 0);
    assert.equal(ex.seq.length, 24);
    for (const [s, f, tag] of ex.seq) {
      const pitch = (open[s] + f) % 12;
      assert.ok([9, 0, 2, 4, 7].includes(pitch), v.name + ' ' + s + ':' + f);
      assert.equal(tag === 'root', pitch === 9);
    }
    assert.ok(notes.every((x, i) => x.dir === (i < 12 ? -1 : 1)), v.name);
  }
});

test('Трезвучия: интервалы, имена нот, сдвиг на 2-й струне и доступная растяжка', () => {
  const open = {6:40, 5:45, 4:50, 3:55, 2:59, 1:64}, ex = EX[16], [easy, both, maj, min] = ex.vars;
  assert.equal(ex.n, 17);
  assert.deepEqual(Array.from(ex.vars, v => v.seq.length), [192, 480, 240, 240]);
  // Лёгкие: тоника на 4-й и 3-й струнах, не шире двух ладов, от узких ладов к широким.
  assert.deepEqual([...new Set(Array.from(easy.seq, x => x[3]))], [4, 3]);
  assert.deepEqual([...new Set(Array.from(easy.seq, x => x[6]))], [10, 8, 7, 5]);
  for (let i = 0; i < easy.seq.length; i += 6) { const f = easy.seq.slice(i, i + 6).map(x => x[1]); assert.ok(Math.max(...f) - Math.min(...f) <= 2); }
  for (const [v, third] of [[maj, 4], [min, 3]]) {
    for (let i = 0; i < v.seq.length; i += 6) {
      const six = v.seq.slice(i, i + 6), pitch = six.map(([s, f]) => open[s] + f), frets = six.map(x => x[1]);
      assert.deepEqual(Array.from(pitch, x => x - pitch[0]), [0, third, 7, 7, third, 0]);
      assert.equal(six.filter(x => x[2] === 'root').length, 2);
      assert.ok(Math.min(...frets) > 0 && Math.max(...frets) - Math.min(...frets) <= 3);
    }
  }
  const at = (v, s) => Array.from(v.seq.find(x => x[0] === s && x[2] === 'root') && v.seq.filter(x => x[3] === s && x[6] === 5).slice(0, 3), x => x[1]);
  assert.deepEqual([6, 5, 4, 3].map(s => at(maj, s)), [[5, 4, 2], [5, 4, 2], [5, 4, 3], [5, 5, 3]]);
  assert.deepEqual([6, 5, 4, 3].map(s => at(min, s)), [[5, 3, 2], [5, 3, 2], [5, 3, 3], [5, 4, 3]]);
  const names = v => new Set(Array.from(v.seq, x => ex.hint(x)));
  for (const text of ['ля мажор: большая терция до♯', 'ми♭ мажор: квинта си♭', 'си мажор: квинта фа♯']) assert.ok(names(maj).has(text), text);
  for (const text of ['до минор: малая терция ми♭', 'си♭ минор: малая терция ре♭', 'ре минор: квинта ля']) assert.ok(names(min).has(text), text);
  const notes = pickingPlan({...ex, ...both}, 0, 95, '1', 0);
  assert.ok(notes.every((x, i) => x.dir === (i % 6 < 3 ? -1 : 1)));
});

test('Хроматика и змейка начинаются с 3-го лада, первые лады — последними кругами', () => {
  const order = ex => [...new Set(Array.from(ex.seq, s => s[7]))].map(r => Math.min(...ex.seq.filter(s => s[7] === r).map(s => s[1])));
  assert.deepEqual(order(EX[0]), [3, 4, 5, 6, 7, 8, 9, 2, 1]);
  assert.deepEqual(order(EX[1]), [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(order(EX[2]), [3, 4, 5, 6, 7, 8, 2, 1]);
  // Удары по кругу меняются с каждым кругом, а не с номером лада.
  for (const ex of [EX[0], EX[2]]) {
    const plan = pickingPlan(ex, 0, ex.seq.length - 1, 'low', 0);
    assert.ok(ex.seq.every((s, i) => plan[i].level === 1 + (s[7] - 1) % 2));
  }
});
