'use strict';

const SHEET_ID = '1qSNBS_hpPqTYrvfVDCcELFvq_escSsL9Ed9kxkhP0kY', GID = '209819610';
const WRITE_URL = 'https://script.google.com/macros/s/AKfycbxTTqwYTv2oQuGaqJqUYbaYo_OJS_-bJwNN--C9u3UgfeCrWxIxBhnzq4lMIS8o2tTR/exec';
const G = {goal: 1000, daily: 100, str: 40};
const QS = new URLSearchParams(location.search), FAST = QS.has('fast');
// У пробного дневника свои минуты, позиция и PIN. Данные из CSV не отправляем в рабочую таблицу.
const testDiary = !!(FAST || QS.get('csv') || QS.get('write'));
const storagePrefix = testDiary ? 'gd-test-' : 'gd-';
function writeEndpoint() {
  if (!testDiary) return WRITE_URL;
  if (!QS.get('write')) return null;
  try {
    const url = new URL(QS.get('write'), location.href);
    if (url.origin === location.origin && /^https?:$/.test(url.protocol)) return url.href;
  } catch { /* Неверный адрес оставляет тестовый дневник в режиме чтения. */ }
  return null;
}
const saveUrl = writeEndpoint();
const $ = (id) => document.getElementById(id);
const fmt = (x) => x == null ? '—' : String(x).replace('.', ',');
const store = {
  get(k) { try { return localStorage.getItem(storagePrefix + k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { v ? localStorage.setItem(storagePrefix + k, v) : localStorage.removeItem(storagePrefix + k); } catch (e) {} }
};
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? b : c;

// Поздний вечер переходит за полночь: до 5 утра день ещё вчерашний, как и занятие.
const NIGHT = 5 * 3600e3;
const dayOf = (t = Date.now()) => new Date(new Date(t).getTime() - NIGHT);
const dayStamp = t => dayOf(t).toDateString();

function readData(key, fallback) {
  try { return JSON.parse(store.get(key)) ?? fallback; }
  catch { return fallback; }
}
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const bpmValue = n => clamp(Math.round(Number(n) || 50), 30, 260);
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const padded = n => String(n).padStart(2, '0');
const icon = id => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
function setRange(el, value) {
  el.value = value;
  el.style.setProperty('--pct', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');
}

function tempoDisplay(input, value) {
  input.value = value;
  input.classList.toggle('wide', value >= 100);
}
for (const el of document.querySelectorAll('.tempo input')) {
  el.addEventListener('focus', () => { if (!el.readOnly) el.select(); });
  el.addEventListener('input', () => el.classList.toggle('wide', el.value.length > 2));
}
