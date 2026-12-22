'use strict';

/* ---------- итоги и запись ---------- */
function clearRecordedTime(session) {
  if (session.manual) return;
  if (session.training) session.complete = true;
  store.set(session.training ? 'training' : 'pending', '');
  session.acc = {};
}
// Короткие подходы суммируются до округления. Остаток получает упражнение
// с наибольшей неполной минутой, чтобы итог совпадал с общим таймером.
function trainingMinutes(session) {
  const entries = Object.entries(session.acc).sort((a,b) => b[1] % 60 - a[1] % 60);
  const result = Object.fromEntries(entries.map(([id,t]) => [id, Math.floor(t/60)]));
  const extra = Math.round(session.played/60) - Object.values(result).reduce((sum,n) => sum+n, 0);
  for (const [id] of entries.slice(0, Math.max(0,extra))) result[id]++;
  return result;
}
// Незаписанные минуты прошлых дней не попадают в сегодняшнее занятие.
// Они ждут в списке «На устройстве», где их можно отправить за свой день или удалить.
function archiveMinutes(o, training) {
  const minutes = {}, rounded = training ? trainingMinutes(o) :
    Object.fromEntries(Object.entries(o.acc).map(([id,t]) => [id, Math.round(t/60)]));
  for (const [id,n] of Object.entries(rounded)) if (n > 0) minutes[id] = n;
  if (!Object.keys(minutes).length) return true;
  const date = playedAt(o) || Date.now();
  return writeDrafts([...localDrafts(), {id:crypto.randomUUID?.() || Date.now() + '-' + Math.random(), date, key:dayKeyOf(date), minutes, bpm:o.bpm}]);
}
function archiveStale() {
  for (const key of ['pending','training']) {
    const o = readData(key, null);
    if (!o?.acc) continue;
    // Старые версии не писали дату в pending, но сохраняли её рядом, в позиции занятия.
    if (!playedAt(o) && key === 'pending') o.d = readData('resume', null)?.d;
    if (!isFresh(playedAt(o)) && archiveMinutes(o, key === 'training')) store.set(key, '');
  }
}
// Плеер мог остаться открытым на паузе со вчерашнего дня.
function archiveSession() {
  if (S.manual || !Object.keys(S.acc).length || isFresh(S.at)) return;
  if (!archiveMinutes({acc:S.acc, played:S.played, t:S.at, bpm:M.bpm}, S.training)) return;
  S.acc = {};
  if (S.training) S.played = S.elapsed = 0;
  store.set(S.training ? 'training' : 'pending', '');
}
function finish() {
  setRun(false);
  const auto = (S.training ? Math.round(S.played/60) : accMin(S.acc)) > 0 && (localOnly() || (S.course && store.get('pin') && last));
  openDone(false);
  if (auto) $('d-form').requestSubmit();
}
function openDone(manual, draft = null) {
  stopClock();
  pl.setAttribute('aria-labelledby', 'd-title');
  $('training-total').hidden = true;
  pl.scrollTop = 0;
  if (!S) S = {ids: [], i: 0, acc: {}, run: false, phase: 'work', manual: true};
  S.draft = draft;
  $('p-live').hidden = true; $('p-done').hidden = false; $('d-after').hidden = true; $('d-form').hidden = false; $('p-count').textContent = '';
  const acc = manual ? {} : S.acc, ids = manual ? EX.map((e) => e.n) : EX.map((e) => e.n).filter((n) => acc[n] > 0);
  const rounded = S.training ? trainingMinutes(S) : Object.fromEntries(ids.map(n => [n, Math.round((acc[n] || 0) / 60)]));
  const tot = ids.reduce((s, n) => s + rounded[n], 0);
  $('d-title').textContent = manual ? 'Записать вручную' : 'Занятие окончено';
  $('d-sum').textContent = manual ? 'Введи минуты по упражнениям. Они прибавятся к тому, что уже записано за выбранный день.' : tot ? `Работа без пауз и отдыха: ${tot} мин. Минуты прибавятся к записанным за выбранный день.` : 'Меньше минуты работы — записывать пока нечего.';
  $('d-list').replaceChildren(...ids.map((n) => { const l = document.createElement('label'); l.innerHTML = `<span>${n}. ${EX[n - 1].t}<small data-now="${n}"></small></span><input type="number" inputmode="numeric" min="0" max="600" data-n="${n}" value="${manual ? '' : rounded[n]}" placeholder="мин">`; return l; }));
  if (draft) {
    $('d-title').textContent = 'Занятие на устройстве';
    $('d-sum').textContent = 'Занятие за ' + new Date(draft.date).toLocaleDateString('ru-RU') + '. Проверь день и минуты.';
    for (const inp of $('d-list').querySelectorAll('input')) inp.value = draft.minutes[inp.dataset.n] || '';
  }
  $('d-bpm').value = draft?.bpm || (manual ? '' : M.bpm);
  updateSaveMode(draft?.key || (S.at ? dayKeyOf(S.at) : todayKey() || activeTable() + '|' + DAY()));
  $('d-msg').textContent = ''; $('d-msg').className = 'msg';
  $('d-drop').textContent = draft ? 'Удалить запись' : manual ? 'Отмена' : 'Не сохранять';
  S.dropArmed = false;
  const rs = manual || S.training ? null : getResume();
  $('d-more').hidden = !rs;
  if (rs) $('d-cont').textContent = `Продолжить занятие: ${slotName(rs.ids, rs.vars, rs.i)}` + (rs.left ? ` · осталось ${mmss(rs.left)}` : '');
  if (!pl.open) pl.showModal();
}
function updateSaveMode(selected = $('d-day').value) {
  const sel = $('d-day'), keys = Object.keys(last?.cur || {});
  const wanted = selected.split('|').slice(0,2).join('|');
  const today = activeTable() + '|' + DAY();
  sel.replaceChildren(...keys.map(k => new Option('Табл. ' + last.cur[k].table + ' · ' + last.cur[k].day + '-е число', k)));
  for (const k of new Set([today, wanted])) {
    if (!k || keys.includes(k)) continue;
    const [table, day] = k.split('|');
    sel.prepend(new Option((k === today ? 'Сегодня' : 'Табл. ' + table) + ', ' + day + '-е число', k + '|new'));
  }
  sel.value = keys.includes(wanted) ? wanted : wanted + '|new';
  const local = localOnly();
  $('d-hint').textContent = local ? 'Занятие останется на этом устройстве. Перенести его в дневник можно на вкладке «Сегодня».' : '';
  if (testDiary) $('d-hint').textContent = saveUrl
    ? 'Тестовый дневник. Используй тестовый PIN.'
    : 'Тестовый режим. Запись в Google-таблицу отключена.';
  $('d-pinw').hidden = local || !saveUrl || !!store.get('pin');
  $('d-save').textContent = local ? 'Сохранить на устройстве' : 'Сохранить в дневник';
  $('d-save').disabled = !saveUrl;
  showNow();
}
function saveLocal(session, key, msg) {
  const minutes = {};
  for (const inp of $('d-list').querySelectorAll('input')) {
    const value = Math.round(+inp.value);
    if (value > 0) minutes[inp.dataset.n] = value;
  }
  const bpm = +$('d-bpm').value;
  if (!Object.keys(minutes).length && !bpm) { msg.textContent = 'Нечего сохранять.'; return; }
  const drafts = localDrafts();
  const previous = session.draft;
  const draft = {
    id:previous?.id || crypto.randomUUID?.() || Date.now() + '-' + Math.random(), date:previous?.date || Date.now(),
    key:key.split('|').slice(0,2).join('|'), minutes, bpm
  };
  if (!writeDrafts([...drafts.filter(d => d.id !== draft.id), draft])) {
    msg.className = 'msg bad';
    msg.textContent = 'Недостаточно места на устройстве. Освободи место и повтори сохранение.';
    return;
  }
  clearRecordedTime(session);
  $('d-form').hidden = true;
  $('d-sum').textContent = 'Сохранено на устройстве · ' + Object.values(minutes).reduce((a,b) => a+b,0) +
    ' мин. После подключения открой «Сегодня» → «На устройстве».';
  $('d-after').hidden = true;
  renderHero();
}
function showNow() { const c = last && last.cur[$('d-day').value]; document.querySelectorAll('[data-now]').forEach((el) => { const v = c && last.names[el.dataset.now - 1] ? c.ex[last.names[el.dataset.now - 1]] : null; el.textContent = v ? `уже записано ${v} мин` : ''; }); }
$('d-day').addEventListener('change', showNow);
$('manual').addEventListener('click', () => { S = null; openDone(true); });
$('pend').addEventListener('click', () => { archiveStale(); const p = pending(); if (!p) return renderHero(); S = {ids: [], i: 0, acc: p.acc, at: playedAt(p) || Date.now(), run: false, phase: 'work'}; M.bpm = p.bpm || targetBpm(); openDone(false); });
$('d-drop').addEventListener('click', () => {
  if (S?.draft) {
    if (!S.dropArmed) { S.dropArmed = true; $('d-drop').textContent = 'Точно удалить?'; return; }
    writeDrafts(localDrafts().filter(d => d.id !== S.draft.id));
  }
  if (S) clearRecordedTime(S); S = null; pl.close(); renderHero(); });
$('d-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if ($('d-save').disabled || $('d-form').hidden) return;
  const session = S;
  const key = $('d-day').value, isNew = key.endsWith('|new'), msg = $('d-msg'), pin = store.get('pin') || $('d-pin').value.trim();
  if (session.draft && !localDrafts().some(d => d.id === session.draft.id)) {
    msg.textContent = 'Запись уже обработана в другой вкладке.';
    return;
  }
  if (localOnly()) return saveLocal(session, key, msg);
  const c = isNew ? {table: +key.split('|')[0], day: +key.split('|')[1], bpm: null, ex: {}} : last.cur[key];
  msg.className = 'msg';
  if (!c || !last.tabs[c.table]) { msg.textContent = 'Выбери доступную таблицу и день.'; return; }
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
  const recorded = () => {
    store.set('pin', pin);
    if (session.draft) writeDrafts(localDrafts().filter(d => d.id !== session.draft.id));
    clearRecordedTime(session);
    msg.className = 'msg';
    msg.textContent = `Записано в дневник: ${added} мин, день ${c.day}-е.`;
    $('d-form').hidden = true; $('d-after').hidden = false; $('d-sum').textContent = msg.textContent;
    $('d-after-str').textContent = '';
  };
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
    recorded();
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError || e instanceof SyntaxError) {
      // Скрипт мог записать минуты, а ответ потеряться. Сверяемся с таблицей,
      // чтобы повторная отправка не прибавила их второй раз.
      msg.textContent = 'Нет ответа. Проверяю таблицу…';
      diaryLive = false;
      await load();
      const now = diaryLive && last.cur[c.table + '|' + c.day];
      if (now && Object.entries(minutes).every(([name,v]) => now.ex[name] === v) && (body.bpm == null || now.bpm === body.bpm)) return recorded();
      msg.className = 'msg bad';
      msg.textContent = diaryLive ? 'Запись не дошла до таблицы. Нажми «Сохранить в дневник» ещё раз.' :
        'Нет ответа от дневника. Проверь запись в таблице перед повторной отправкой.';
      return;
    }
    msg.className = 'msg bad';
    msg.textContent = /нет дня/.test(e.message)
      ? `Не удалось добавить столбец на ${c.day}-е число. Обнови скрипт таблицы или выбери другой день.`
      : 'Не удалось сохранить. ' + e.message;
    if (!session.manual) msg.textContent += ' Сыгранные минуты остались в этом браузере.';
    if (/PIN/i.test(e.message)) { store.set('pin', ''); $('d-pinw').hidden = false; }
    return;
  } finally {
    clearTimeout(timeout);
    session.saving = false;
    controls.forEach(el => el.disabled = false);
    if (S === session && !$('d-form').hidden) updateSaveMode();
  }
  await new Promise(r => setTimeout(r, FAST ? 0 : 1500));
  await load();
  if (S === session) $('d-after-str').textContent = `До замены струн осталось ${fmt(last.summary.toStrings)} ч.`;
});
