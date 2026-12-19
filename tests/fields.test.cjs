'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const {numberKey} = vm.runInNewContext(
  readFileSync(join(__dirname, '../js/fields.js'), 'utf8') + '\n;({numberKey})', {});

test('Вверх и вниз в заблокированном поле уводят выделение, остальное уходит странице', () => {
  assert.equal(numberKey(true, 'ArrowUp'), 'move');
  assert.equal(numberKey(true, 'ArrowDown'), 'move');
  for (const key of ['ArrowLeft', 'ArrowRight', 'Tab', ' ']) assert.equal(numberKey(true, key), 'none');
});

test('OK начинает ввод, цифры и стирание начинают ввод сразу', () => {
  assert.equal(numberKey(true, 'Enter'), 'edit');
  for (const key of [...'0123456789', 'Backspace', 'Delete']) assert.equal(numberKey(true, key), 'type');
  assert.equal(numberKey(true, 'e'), 'none');
});

test('Во время ввода Enter и Escape заканчивают ввод, остальное остаётся полю', () => {
  assert.equal(numberKey(false, 'Enter'), 'lock');
  assert.equal(numberKey(false, 'Escape'), 'lock');
  for (const key of ['ArrowLeft', 'ArrowRight', '5', 'Backspace']) assert.equal(numberKey(false, key), 'none');
});

test('Вверх и вниз во время ввода уводят выделение, а не меняют число', () => {
  // Пульт закрывает клавиатуру кнопкой «Назад», и поле остаётся в режиме ввода.
  assert.equal(numberKey(false, 'ArrowUp'), 'move');
  assert.equal(numberKey(false, 'ArrowDown'), 'move');
});

const {nearest} = vm.runInNewContext(
  readFileSync(join(__dirname, '../js/fields.js'), 'utf8') + '\n;({nearest})', {});
const box = (left, top, width = 100, height = 40) => ({left, top, right: left + width, bottom: top + height});

test('Вниз с ползунка ведёт к ближайшей кнопке под ним, а не к далёкой сбоку', () => {
  const slider = box(1260, 400, 560, 20);
  const meter = box(1265, 480, 160, 80), start = box(1610, 480, 210, 80);
  const plan = box(100, 430, 1000, 80), below = box(1265, 700, 500, 40);
  assert.equal(nearest(slider, [plan, below, meter], 'down'), meter);
  // Равный зазор: побеждает кнопка, чей центр ближе к центру ползунка.
  assert.equal(nearest(slider, [plan, meter, start, below], 'down'), start);
  assert.equal(nearest(slider, [plan, start, meter, below], 'down'), start);
});

test('Вверх с ползунка ведёт к полю над ним, элементы ниже не берутся', () => {
  const slider = box(1260, 400, 560, 20);
  const field = box(1420, 240, 170, 140), button = box(1610, 480, 210, 80);
  assert.equal(nearest(slider, [button, field], 'up'), field);
  assert.equal(nearest(slider, [button], 'up'), null);
});
