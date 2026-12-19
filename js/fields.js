'use strict';

// Поля с числом и ползунки на пульте и клавиатуре.
// Поле с числом, выделенное стрелкой или Tab, заблокировано: стрелки его не меняют,
// клавиатура Android не выскакивает. Выделение кодом (автофокус окна, автозаполнение)
// и кликом поле не блокирует. Ввод начинается по Enter (OK на пульте), с цифры или с клика мышью,
// Enter и Escape заканчивают ввод. Блокировка — это readOnly и inputMode 'none' на время
// выделения. Свой readOnly поля (темп в режиме курса) она не трогает.
// «Вверх» и «вниз» в поле и на ползунке всегда уводят выделение к соседу выше или ниже.
// Встроенная навигация Chrome уходит из поля не с первого нажатия, а после закрытия
// клавиатуры кнопкой «Назад» поле осталось бы в режиме ввода. «Влево» и «вправо»
// двигают ползунок как обычно.
function numberKey(locked, key) {
  if (key === 'ArrowUp' || key === 'ArrowDown') return 'move';
  if (locked) {
    if (key === 'Enter') return 'edit';
    return /^[0-9]$/.test(key) || key === 'Backspace' || key === 'Delete' ? 'type' : 'none';
  }
  return key === 'Enter' || key === 'Escape' ? 'lock' : 'none';
}

// Ближайший прямоугольник выше или ниже: по зазору и сдвигу вбок, при равенстве —
// по расстоянию между центрами.
function nearest(from, boxes, dir) {
  let best = null, bestScore = Infinity;
  for (const b of boxes) {
    const gap = dir === 'down' ? b.top - from.bottom : from.top - b.bottom;
    if (gap < -2) continue;
    const aside = Math.max(0, b.left - from.right, from.left - b.right);
    const centers = Math.abs((b.left + b.right) - (from.left + from.right)) / 2;
    const score = (Math.max(gap, 0) + 2 * aside) * 10000 + centers;
    if (score < bestScore) { best = b; bestScore = score; }
  }
  return best;
}

if (typeof document !== 'undefined') {
  const NUMBER = 'input[type=number]';
  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
  let navigating = false;
  const lock = el => {
    if (el.readOnly) return;
    el.dataset.locked = el.inputMode;
    el.readOnly = true;
    el.inputMode = 'none';
  };
  const unlock = el => {
    if (!('locked' in el.dataset)) return;
    el.readOnly = false;
    el.inputMode = el.dataset.locked;
    delete el.dataset.locked;
  };
  const move = (el, key) => {
    const scope = el.closest('dialog[open]') || document;
    const options = [...scope.querySelectorAll(FOCUSABLE)]
      .filter(c => c !== el && !c.disabled && !c.closest('[inert],[hidden]') && c.getClientRects().length)
      .map(c => Object.assign(c.getBoundingClientRect().toJSON(), {c}));
    const next = nearest(el.getBoundingClientRect(), options, key === 'ArrowDown' ? 'down' : 'up');
    if (!next) return;
    next.c.focus();
    next.c.scrollIntoView({block: 'nearest'});
  };

  document.addEventListener('keydown', e => {
    navigating = e.key === 'Tab' || e.key.startsWith('Arrow');
    setTimeout(() => { navigating = false; });
  }, true);
  document.addEventListener('pointerdown', e => {
    if (e.target.matches?.(NUMBER)) unlock(e.target);
  }, true);
  document.addEventListener('focusin', e => {
    if (navigating && e.target.matches?.(NUMBER)) lock(e.target);
  });
  document.addEventListener('focusout', e => {
    if (e.target.matches?.(NUMBER)) unlock(e.target);
  });
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (el.matches?.('input[type=range]')) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        move(el, e.key);
      }
      return;
    }
    if (!el.matches?.(NUMBER)) return;
    const action = numberKey('locked' in el.dataset, e.key);
    if (action === 'move') {
      e.preventDefault();
      // Набранное число применяется, как по Enter.
      if (!el.readOnly) el.dispatchEvent(new Event('change', {bubbles: true}));
      move(el, e.key);
    } else if (action === 'edit') {
      e.preventDefault();
      unlock(el);
      el.select();
    } else if (action === 'type') {
      // Браузер проверяет readOnly до обработчика, поэтому первый символ ставим сами.
      e.preventDefault();
      unlock(el);
      el.value = /^[0-9]$/.test(e.key) ? e.key : '';
      el.dispatchEvent(new Event('input', {bubbles: true}));
    } else if (action === 'lock') {
      setTimeout(() => { if (document.activeElement === el) lock(el); });
    }
  }, true);
}
