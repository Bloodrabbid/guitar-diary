'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const {numberKey} = vm.runInNewContext(
  readFileSync(join(__dirname, '../js/fields.js'), 'utf8') + '\n;({numberKey})', {});

test('Стрелки в заблокированном поле уходят странице, а не меняют число', () => {
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', ' '])
    assert.equal(numberKey(true, key), 'none');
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
  assert.equal(numberKey(false, 'ArrowUp'), 'leave');
  assert.equal(numberKey(false, 'ArrowDown'), 'leave');
});
