'use strict';

// Поле с числом на пульте и клавиатуре: при выделении оно заблокировано, и стрелки ходят
// по странице. Ввод начинается по Enter (OK на пульте), с цифры или с клика мышью.
// «Вверх» и «вниз» во время ввода тоже уводят выделение: пульт закрывает клавиатуру
// кнопкой «Назад», и иначе поле снова поймало бы стрелки.
// Блокировка — это readOnly и inputMode 'none', они ставятся только на время выделения
// и снимаются при уходе. Свой readOnly поля (темп в режиме курса) она не трогает.
function numberKey(locked, key) {
  if (locked) {
    if (key === 'Enter') return 'edit';
    return /^[0-9]$/.test(key) || key === 'Backspace' || key === 'Delete' ? 'type' : 'none';
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') return 'leave';
  return key === 'Enter' || key === 'Escape' ? 'lock' : 'none';
}

if (typeof document !== 'undefined') {
  const NUMBER = 'input[type=number]';
  let pointer = false;
  // Android показывает клавиатуру и у поля только для чтения, поэтому на время
  // блокировки ещё и inputMode = 'none'.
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
  document.addEventListener('pointerdown', e => {
    pointer = true;
    setTimeout(() => { pointer = false; });
    if (e.target.matches?.(NUMBER)) unlock(e.target);
  }, true);
  document.addEventListener('focusin', e => {
    if (!pointer && e.target.matches?.(NUMBER)) lock(e.target);
  });
  document.addEventListener('focusout', e => {
    if (e.target.matches?.(NUMBER)) unlock(e.target);
  });
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (!el.matches?.(NUMBER) || e.altKey || e.metaKey || e.ctrlKey) return;
    const action = numberKey('locked' in el.dataset, e.key);
    if (action === 'edit') {
      e.preventDefault();
      unlock(el);
      el.select();
    } else if (action === 'type') {
      // Браузер проверяет readOnly до обработчика, поэтому первый символ ставим сами.
      e.preventDefault();
      unlock(el);
      el.value = /^[0-9]$/.test(e.key) ? e.key : '';
      el.dispatchEvent(new Event('input', {bubbles: true}));
    } else if (action === 'leave') {
      // Блокировка до действия браузера: число не меняется. Набранное применяется сразу,
      // как по Enter.
      lock(el);
      el.dispatchEvent(new Event('change', {bubbles: true}));
    } else if (action === 'lock') {
      setTimeout(() => { if (document.activeElement === el) lock(el); });
    }
  }, true);
}
