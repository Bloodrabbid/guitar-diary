'use strict';

/* ---------- итоги и запись ---------- */
function finish() { const auto = S.course && store.get('pin') && last && accMin(S.acc) > 0; setRun(false); keep(); openDone(false); if (auto) $('d-form').requestSubmit(); }
function openDone(manual) {
  stopClock();
  pl.setAttribute('aria-labelledby', 'd-title');
  pl.scrollTop = 0;
  if (!S) S = {ids: [], i: 0, acc: {}, run: false, phase: 'work', manual: true};
  $('p-live').hidden = true; $('p-done').hidden = false; $('d-after').hidden = true; $('d-form').hidden = false; $('p-count').textContent = '';
  const acc = manual ? {} : S.acc, ids = manual ? EX.map((e) => e.n) : EX.map((e) => e.n).filter((n) => acc[n] > 0);
  const tot = ids.reduce((s, n) => s + Math.round((acc[n] || 0) / 60), 0);
  $('d-title').textContent = manual ? 'Записать вручную' : 'Занятие окончено';
  $('d-sum').textContent = manual ? 'Введи минуты по упражнениям. Они прибавятся к тому, что уже записано за выбранный день.' : tot ? `Работа без пауз и отдыха: ${tot} мин. Минуты прибавятся к записанным за выбранный день.` : 'Меньше минуты работы — записывать пока нечего.';
  $('d-list').replaceChildren(...ids.map((n) => { const l = document.createElement('label'); l.innerHTML = `<span>${n}. ${EX[n - 1].t}<small data-now="${n}"></small></span><input type="number" inputmode="numeric" min="0" max="600" data-n="${n}" value="${manual ? '' : Math.round(acc[n] / 60)}" placeholder="мин">`; return l; }));
  const sel = $('d-day'), keys = last ? Object.keys(last.cur) : [];
  sel.replaceChildren(...keys.map((k) => new Option(`Табл. ${last.cur[k].table} · ${last.cur[k].day}-е число`, k)));
  const tk = todayKey(), nk = last ? `${activeTable()}|${DAY()}|new` : '';
  if (keys.length && !tk) sel.prepend(new Option(`Сегодня, ${DAY()}-е число — новый столбец`, nk));
  if (keys.length) sel.value = tk || nk;
  $('d-hint').textContent = !keys.length
    ? (manual ? 'Дневник недоступен. Ручной ввод не сохранится после закрытия окна.' :
      'Дневник недоступен. Сыгранные минуты останутся в этом браузере.')
    : '';
  $('d-bpm').value = manual ? '' : M.bpm;
  if (testDiary) $('d-hint').textContent = saveUrl
    ? 'Тестовый дневник. Используй тестовый PIN.'
    : 'Тестовый режим. Запись в Google-таблицу отключена.';
  $('d-pinw').hidden = !saveUrl || !!store.get('pin');
  $('d-msg').textContent = ''; $('d-msg').className = 'msg';
  $('d-save').disabled = !keys.length || !saveUrl;
  $('d-drop').textContent = manual ? 'Отмена' : 'Не сохранять';
  const rs = manual ? null : getResume();
  $('d-more').hidden = !rs;
  if (rs) $('d-cont').textContent = `Продолжить занятие: ${slotName(rs.ids, rs.vars, rs.i)}` + (rs.left ? ` · осталось ${mmss(rs.left)}` : '');
  showNow();
  if (!pl.open) pl.showModal();
}
function showNow() { const c = last && last.cur[$('d-day').value]; document.querySelectorAll('[data-now]').forEach((el) => { const v = c && last.names[el.dataset.now - 1] ? c.ex[last.names[el.dataset.now - 1]] : null; el.textContent = v ? `уже записано ${v} мин` : ''; }); }
$('d-day').addEventListener('change', showNow);
$('manual').addEventListener('click', () => { S = null; openDone(true); });
$('pend').addEventListener('click', () => { const p = pending(); if (!p) return; S = {ids: [], i: 0, acc: p.acc, run: false, phase: 'work'}; M.bpm = p.bpm || targetBpm(); openDone(false); });
$('d-drop').addEventListener('click', () => { if (S && !S.manual) store.set('pending', ''); S = null; pl.close(); renderHero(); });
$('d-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!last || $('d-save').disabled) return;
  const session = S;
  const key = $('d-day').value, isNew = key.endsWith('|new'), msg = $('d-msg'), pin = store.get('pin') || $('d-pin').value.trim();
  const c = isNew ? {table: +key.split('|')[0], day: +key.split('|')[1], bpm: null, ex: {}} : last.cur[key];
  msg.className = 'msg';
  if (!pin) { msg.className = 'msg bad'; msg.textContent = 'Введи PIN.'; return; }
  const minutes = {};
  let added = 0;
  for (const inp of $('d-list').querySelectorAll('input')) {
    const v = Math.round(+inp.value || 0);
    if (v <= 0) continue;
    const name = last.names[inp.dataset.n - 1];
    if (!name || (!isNew && !Object.hasOwn(c.ex, name))) {
      msg.className = 'msg bad';
      msg.textContent = `В выбранной таблице нет строки для упражнения № ${inp.dataset.n}. Проверь таблицу.`;
      return;
    }
    minutes[name] = (c.ex[name] || 0) + v;
    if (minutes[name] > 1000) {
      msg.className = 'msg bad';
      msg.textContent = `Для упражнения № ${inp.dataset.n} можно записать до 1000 минут за день.`;
      return;
    }
    added += v;
  }
  const body = {pin, table: c.table, day: c.day, minutes}, bpm = +$('d-bpm').value;
  if (isNew) body.create = true;
  if (bpm > 0 && bpm !== c.bpm) body.bpm = bpm;
  if (!added && body.bpm == null) { msg.textContent = 'Нечего сохранять.'; return; }
  // Пока сервер не подтвердил запись, нельзя повторно подхватить те же минуты.
  const controls = pl.querySelectorAll('#p-x, #p-settings, #d-cont, #d-form button, #d-form input, #d-form select');
  session.saving = true;
  controls.forEach(el => el.disabled = true);
  msg.textContent = 'Сохраняю…';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(saveUrl, {
      method: 'POST', body: JSON.stringify(body), signal: controller.signal,
      mode: testDiary ? 'same-origin' : 'cors'
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'скрипт не принял запись');
    const expected = Object.keys(minutes).length + Number(body.bpm != null);
    if (out.written != null && out.written !== expected) {
      msg.className = 'msg bad';
      msg.textContent = `Таблица подтвердила ${out.written} из ${expected} ячеек. Проверь её перед повторной отправкой.`;
      return;
    }
    store.set('pin', pin);
    // Следующая запись может начаться до повторной загрузки CSV.
    if (isNew) {
      const dayKey = c.table + '|' + c.day;
      last.cur[dayKey] = c;
      last.tabs[c.table].push(dayKey);
      c.ex = Object.fromEntries(last.names.map(name => [name, null]));
    }
    Object.assign(c.ex, minutes);
    c.minutes = (c.minutes || 0) + added;
    if (body.bpm != null) c.bpm = body.bpm;
    if (!session.manual) {
      store.set('pending', '');
      session.acc = {};
    }
    msg.textContent = `Записано в дневник: ${added} мин, день ${c.day}-е.`;
    $('d-form').hidden = true; $('d-after').hidden = false; $('d-sum').textContent = msg.textContent;
    $('d-after-str').textContent = '';
  } catch (e) {
    msg.className = 'msg bad';
    msg.textContent = /нет дня/.test(e.message)
      ? `Не удалось добавить столбец на ${c.day}-е число. Обнови скрипт таблицы или выбери другой день.`
      : 'Не удалось сохранить. ' + e.message;
    if (!session.manual) msg.textContent += ' Сыгранные минуты остались в этом браузере.';
    if (/PIN/i.test(e.message)) { store.set('pin', ''); $('d-pinw').hidden = false; }
    if (e.name === 'AbortError') msg.textContent = 'Нет ответа от дневника. Проверь запись в таблице перед повторной отправкой.';
    return;
  } finally {
    clearTimeout(timeout);
    session.saving = false;
    controls.forEach(el => el.disabled = false);
  }
  await new Promise(r => setTimeout(r, FAST ? 0 : 1500));
  await load();
  if (S === session) $('d-after-str').textContent = `До замены струн осталось ${fmt(last.summary.toStrings)} ч.`;
});
