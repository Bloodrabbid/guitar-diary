'use strict';

// Каждый слот ссылается на исходное упражнение. Разные фигуры сохраняют общий номер в дневнике.
const slot = (id, variant = null) => ({id, variant});
const validSlot = s => !!EX[s?.id - 1] && (s.variant == null || !!EX[s.id - 1].vars?.[s.variant]);
const exerciseFor = ({id, variant}) => {
  const e = EX[id - 1];
  return variant == null ? e : {...e, ...e.vars[variant], t: e.vars[variant].t || e.vars[variant].name};
};
const slotName = (ids, vars, i) => exerciseFor(slot(ids[i], vars?.[i])).t;
const week1 = () => !last || last.summary.days < 7;
function courseSlots() {
  // Урок 3: упражнения 1–8 без pull-off и первый паттерн пентатоники и трезвучия.
  const ids = week1() ? [1, 2, 3, 4, 4] : [1, 2, 3, 4, 4, 5, 7, 8, 16, 17];
  return ids.map((id, i) => slot(id, id === 4 ? Number(ids[i - 1] === id) : id >= 16 ? 0 : null));
}
const choices = EX.flatMap(e => e.vars ? e.vars.map((_, i) => slot(e.n, i)) : [slot(e.n)]);
const legacy = readData('plan', []);
const initial = Array.isArray(legacy) ? legacy.map(n => slot(n, n === 4 ? 0 : null)).filter(validSlot) : [];
const custom = readData('custom', null);
const validPlan = p => Array.isArray(p?.slots) && p.slots.length && p.slots.every(validSlot) &&
  p.work >= 1 && p.work <= 60 && p.rest >= 0 && p.rest <= 30 && p.bpm >= 30 && p.bpm <= 260;
const P = {
  auto: store.get('auto') !== '0',
  custom: validPlan(custom) ? custom : {
    slots: initial.length ? initial : choices.slice(0, 5),
    work: clamp(+store.get('work') || 8, 1, 60),
    rest: store.get('rest') === '' ? 2 : clamp(+store.get('rest'), 0, 30),
    bpm: bpmValue(targetBpm())
  },
  from: 0
};
const coursePlan = () => ({slots: courseSlots(), work: 8, rest: 2, bpm: bpmValue(targetBpm())});
const plan = () => P.auto ? coursePlan() : P.custom;
const duration = (p, from = 0) => (p.slots.length - from) * p.work + Math.max(0, p.slots.length - from - 1) * p.rest;
const pending = () => readData('pending', null);
// Минуты относятся к тому дню, когда их играли. Занятие через полночь не разрываем:
// три часа после последней сыгранной ноты оно считается тем же самым.
const SAME_SESSION = 3 * 3600e3;
const playedAt = o => Number(o?.t) || Date.parse(o?.d) || 0;
const isFresh = t => new Date(t).toDateString() === new Date().toDateString() || Math.abs(Date.now() - t) < SAME_SESSION;
const dayKeyOf = t => activeTable() + '|' + new Date(t).getDate();
function savedTraining() {
  const t = readData('training', null);
  return t && choices[t.i] && t.played >= 0 && t.elapsed >= 0 && t.acc ? t : null;
}
const accMin = acc => Object.values(acc || {}).reduce((s, x) => s + Math.round(x / 60), 0);
function getResume() {
  const o = readData('resume', null);
  return o && o.d === new Date().toDateString() && Array.isArray(o.ids) && o.i >= 0 && o.i < o.ids.length &&
    o.ids.every((id, i) => validSlot(slot(id, o.vars?.[i]))) ? o : null;
}
function renderHero() {
  const training = savedTraining();
  $('train-resume').hidden = !training;
  $('train-resume').textContent = training ? mmss(Math.floor(training.played)) : '';
  const pp = plan(), rs = getResume(), from = rs?.i ?? P.from;
  const n = (rs?.ids.length ?? pp.slots.length) - from;
  const work = rs?.work ?? pp.work, rest = rs?.rest ?? pp.rest;
  const minutes = rs ? (n - 1) * (work + rest) + (rs.left ? Math.ceil(rs.left / 60) : work) : duration(pp, from);
  $('today-date').textContent = new Date().toLocaleDateString('ru-RU', {weekday:'long', day:'numeric', month:'long'});
  $('h-count').textContent = n + ' ' + plural(n, 'упражнение', 'упражнения', 'упражнений');
  $('h-duration').textContent = minutes + ' мин';
  $('h-tempo').textContent = (rs?.bpm || pp.bpm) + ' BPM';
  $('go-t').textContent = rs ? 'Продолжить' : 'Начать занятие';
  $('restart').hidden = !rs && !from;
  $('resume-note').hidden = !rs && !from;
  $('resume-note').textContent = rs
    ? slotName(rs.ids, rs.vars, rs.i) + (rs.left ? ' · осталось ' + mmss(rs.left) : '')
    : 'Начало с ' + (from + 1) + '-го упражнения';
  const pm = accMin(pending()?.acc);
  $('pend').hidden = !pm;
  $('pend').textContent = (localOnly() ? 'Сохранить на устройстве · ' : 'Сохранить в дневник · ') + pm + ' мин';
  const tk = todayKey(), summary = last?.summary;
  $('h-hours').textContent = fmt(summary?.hours) + ' / ' + G.goal + ' ч';
  $('goal-bar').style.width = clamp(summary?.pct || 0, 0, 100) + '%';
  $('h-sub').textContent = last ? 'Сегодня записано ' + (tk ? last.cur[tk].minutes : 0) + ' мин · ' + summary.days + ' ' +
    plural(summary.days, 'день', 'дня', 'дней') + ' с гитарой' : $('err').hidden ? 'Загружаем дневник…' : 'Дневник недоступен · минуты сохраняются на устройстве';
}
function renderPlan() {
  const pp = plan();
  if (P.from >= pp.slots.length) P.from = 0;
  $('plan-tag').textContent = P.auto ? 'Режим курса' : 'Свой план';
  $('plan-total').textContent = pp.work + ' мин игры' + (pp.slots.length > 1 && pp.rest ? ' · ' + pp.rest + ' мин отдыха' : '');
  $('plan').replaceChildren(...pp.slots.map((s, i) => {
    const e = exerciseFor(s), li = document.createElement('li'), b = document.createElement('button');
    const sub = e.k || e.g;
    b.innerHTML = `<span class="index">${padded(i+1)}</span>
      <span class="mini diag">${diagram(e, null, false)}</span>
      <span class="row-title"><b>${e.t}</b><small>${sub.charAt(0).toUpperCase() + sub.slice(1)}</small></span>
      <span class="duration">${pp.work} мин</span><span class="play">${icon('play')}</span>`;
    b.title = 'Разобрать отдельно · ' + e.t;
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => startSolo(s));
    li.append(b);
    return li;
  }));
  const nt = last?.lastTable || 0;
  $('diary-setting').hidden = !nt;
  $('set-tbl').replaceChildren(...Array.from({length: nt}, (_, i) => {
    const keys = last.tabs[i+1];
    return new Option('№ ' + (i+1) + (keys?.length ? ' (числа ' + last.cur[keys[0]].day + '–' + last.cur[keys.at(-1)].day + ')' : ''), i+1);
  }));
  $('set-tbl').value = activeTable();
  renderHero();
  syncTempo();
}
$('set-tbl').onchange = e => {
  store.set('tbl', e.target.value);
  store.set('bpm', '');
  renderPlan();
  renderRem();
};

// Редактор работает с копией. Закрытие по Escape оставляет занятие и сохранённые планы как есть.
let draft, courseDraft, presets;
const editing = () => $('auto').checked ? courseDraft : draft;
$('choose').replaceChildren(...choices.map((s, i) => new Option(exerciseFor(s).t, i)));
function fillPresets(selected = '') {
  $('presets-line').hidden = !presets.length;
  $('presets').replaceChildren(new Option('Загрузить план…', ''), ...presets.map((p, i) => new Option(p.name, i)));
  $('presets').value = selected;
  $('delete-preset').disabled = selected === '';
}
function draftTotal() {
  const p = editing(), n = p.slots.length;
  $('draft-total').textContent = n ? 'Итого ' + duration(p, +$('from').value) + ' мин' : 'Добавь упражнение';
  $('apply-plan').disabled = !n;
}
function draftList(from = 0) {
  const p = editing();
  $('from').replaceChildren(...p.slots.map((s, i) => new Option((i+1) + '. ' + exerciseFor(s).t, i)));
  $('from').value = from < p.slots.length ? from : 0;
  $('queue').replaceChildren(...draft.slots.map((s, i) => {
    const li = document.createElement('li'), e = exerciseFor(s);
    li.innerHTML = `<span>${i+1}. ${e.t}</span>`;
    for (const [name, label, offset] of [['up','Выше',-1],['down','Ниже',1],['x','Убрать',0]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tool';
      b.innerHTML = icon(name);
      b.setAttribute('aria-label', label + ' · ' + e.t);
      b.disabled = !draft.slots[i+offset];
      b.onclick = () => {
        draft.slots.splice(i, 1);
        if (offset) draft.slots.splice(i+offset, 0, s);
        draftList();
      };
      li.append(b);
    }
    return li;
  }));
  draftTotal();
}
function renderEditor(from = 0) {
  const auto = $('auto').checked, p = editing();
  $('custom-controls').hidden = auto;
  $('set-work').disabled = $('set-rest').disabled = auto;
  $('auto-note').textContent = auto
    ? (week1() ? 'Первая неделя. ' : '') + 'Порядок и интервалы задаёт курс. Темп дня фиксируется при старте. Для своего плана выключи режим курса.'
    : 'Меняй порядок, добавляй повторы и сохраняй свои планы в этом браузере.';
  for (const [key, field] of [['work','set-work'], ['rest','set-rest'], ['bpm','set-tempo']]) {
    $(field).value = p[key];
    $(field).oninput = () => { if ($(field).validity.valid) p[key] = +$(field).value; draftTotal(); };
  }
  draftList(from);
}
$('edit-plan').onclick = () => {
  $('auto').checked = P.auto;
  $('preset-name').value = '';
  draft = structuredClone(P.custom);
  courseDraft = coursePlan();
  presets = readData('presets', []).filter(validPlan);
  fillPresets();
  $('resume-warning').hidden = !getResume();
  renderEditor(P.from);
  $('editor').showModal();
};
$('auto').onchange = () => renderEditor();
$('presets').onchange = e => {
  const key = e.target.value;
  $('delete-preset').disabled = key === '';
  if (key === '') return;
  draft = structuredClone(presets[key]);
  $('preset-name').value = '';
  renderEditor();
};
$('delete-preset').onclick = () => {
  const idx = $('presets').value;
  if (idx === '') return;
  presets.splice(+idx, 1);
  fillPresets();
};
$('add-slot').onclick = () => {
  draft.slots.push(choices[+$('choose').value]);
  draftList(+$('from').value);
  $('queue').scrollTop = $('queue').scrollHeight;
};
$('from').onchange = draftTotal;
$('plan-form').onsubmit = e => {
  e.preventDefault();
  P.auto = $('auto').checked;
  P.from = +$('from').value;
  store.set('auto', P.auto ? '' : '0');
  if (P.auto) {
    const v = courseDraft.bpm;
    store.set('bpm', v === diaryBpm() ? '' : JSON.stringify({d: new Date().toDateString(), v}));
  } else {
    P.custom = draft;
    store.set('custom', JSON.stringify(draft));
    const name = $('preset-name').value.trim();
    if (name) presets.push({...draft, name});
  }
  store.set('presets', JSON.stringify(presets));
  store.set('resume', '');
  $('editor').close();
  renderPlan();
};
function renderRem() {
  const updateCount = () => { $('checked').textContent = document.querySelectorAll('[data-chk]:checked').length + ' / 3'; };
  const day = new Date().toDateString();
  let st = {}; try { st = JSON.parse(store.get('chk')) || {}; } catch (e) {}
  if (st.day !== day) st = {day};
  document.querySelectorAll('[data-chk]').forEach((c) => { c.checked = !!st[c.dataset.chk]; c.onchange = () => { st[c.dataset.chk] = c.checked; store.set('chk', JSON.stringify(st)); updateCount(); }; });
  updateCount();
  const left = last ? last.summary.toStrings : G.str;
  $('r-str').textContent = fmt(left);
  $('r-str-bar').style.width = (100 - left / G.str * 100) + '%';
  $('r-str-note').textContent = left <= 5 ? 'Пора заказывать новый комплект' : 'Меняем каждые 40 часов игры';
  $('r-str-note').classList.toggle('warn', left <= 5);
}
$('cal-go').addEventListener('click', () => {
  const [h, m] = ($('cal-time').value || '20:00').split(':'), d = new Date(), z = (n) => String(n).padStart(2, '0');
  const minutes = duration(plan());
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//guitar-diary//RU', 'BEGIN:VEVENT', 'UID:guitar-diary-daily@bloodrabbid.github.io', `DTSTAMP:${d.toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}T${z(h)}${z(m)}00`, `DURATION:PT${minutes}M`, 'RRULE:FREQ=DAILY', `SUMMARY:Гитара · ${minutes} мин`, `DESCRIPTION:${location.origin + location.pathname}`, 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:Гитара · ${minutes} мин`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], {type: 'text/calendar'})); a.download = 'guitar-reminder.ics'; document.body.append(a); a.click(); a.remove();
});
