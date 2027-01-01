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
// Программа на 90 минут по заданию урока 3: упражнения 1–8 без pull-off, пентатоника, трезвучия.
// Два блока с перерывом. Блоки меняются местами через занятие: если закончить раньше, пропуск не копится в одних и тех же упражнениях.
// Подтяжки самые тяжёлые для кистей, поэтому им всего по 2 минуты.
const BLOCKS = [
  [{id:3, work:9, picks:'pair'}, {id:1, work:9, picks:'pair'}, {id:2, work:7, picks:'pair'}, {id:4, variant:0, work:13, picks:'auto'}],
  [{id:16, variant:0, work:8, picks:'pair'}, {id:4, variant:1, work:13, picks:'auto'}, {id:5, work:4, picks:'1'},
    {id:7, work:2, picks:'1'}, {id:8, work:2, picks:'1'}, {id:17, variant:0, work:10, picks:'1'}]
];
const BREAK = 5;
// Номер занятия растёт, только если в прошлый раз играли: пропущенный день ничего не сдвигает.
function programNumber() {
  const p = readData('program', null);
  return !Number.isInteger(p?.n) ? 0 : p.d === dayStamp() && p.night ? p.n : p.n + 1;
}
const spotKey = s => s.id + '-' + (s.variant ?? 0);
const programSpot = s => readData('program', null)?.spots?.[spotKey(s)] || null;
function programSlots(n) {
  const picks = Math.floor(n / 2) % 2 ? 'high' : 'low';
  const [first, second] = n % 2 ? [BLOCKS[1], BLOCKS[0]] : BLOCKS;
  return [...first, ...second].map((s, i) => ({...s, variant:s.variant ?? null,
    picks:s.picks === 'pair' ? picks : s.picks, ...(i === first.length - 1 ? {rest:BREAK} : {})}));
}
const PICKS_TEXT = {low:'1 и 2 удара', high:'3 и 4 удара'};
function slotNote(s) {
  if (PICKS_TEXT[s.picks]) return PICKS_TEXT[s.picks];
  if (s.picks !== 'auto') return '';
  const all = exerciseFor(s).seq, next = all.findIndex(st => st[7] > 1);
  // Без смещения играется только первый круг, и счёт ударов идёт иначе.
  const seq = next > 0 && store.get('shift') === '0' ? all.slice(0, next) : all;
  const at = programSpot(s), pair = Math.floor(clamp(at?.index || 0, 0, seq.length - 1) / 40);
  const strings = [...new Set(seq.slice(pair * 40, pair * 40 + 40).map(st => st[0]))].sort((a, b) => b - a).join('–');
  const level = 1 + ((at?.cycle || 0) * Math.ceil(seq.length / 40) + pair) % 4;
  return `со струн ${strings}, ${level} ${plural(level, 'удар', 'удара', 'ударов')}`;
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
function coursePlan() {
  const bpm = bpmValue(targetBpm());
  if (week1()) return {slots:[1, 2, 3, 4, 4].map((id, i) => slot(id, id === 4 ? i - 3 : null)), work:8, rest:2, bpm};
  const program = programNumber();
  return {slots:programSlots(program), work:8, rest:1, bpm, program};
}
const plan = () => P.auto ? coursePlan() : P.custom;
const workOf = (p, i) => p.slots[i].work ?? p.work;
const restOf = (p, i) => p.slots[i].rest ?? p.rest;
const playTime = (p, from = 0) => p.slots.reduce((sum, _, i) => i < from ? sum : sum + workOf(p, i), 0);
const duration = (p, from = 0) => playTime(p, from) + p.slots.reduce((sum, _, i) => i < from || i === p.slots.length - 1 ? sum : sum + restOf(p, i), 0);
const pending = () => readData('pending', null);
// Минуты относятся к тому дню, когда их играли. Занятие через полночь не разрываем:
// три часа после последней сыгранной ноты оно считается тем же самым.
const SAME_SESSION = 3 * 3600e3;
const playedAt = o => Number(o?.t) || Date.parse(o?.d) + 12 * 3600e3 || 0;
const isFresh = t => dayStamp(t) === dayStamp() || Math.abs(Date.now() - t) < SAME_SESSION;
// Вчерашний день мог остаться в предыдущей таблице.
function dayKeyOf(t) {
  const day = dayOf(t).getDate(), active = activeTable();
  if (last && dayStamp(t) !== dayStamp()) for (let k = active; k >= 1; k--) if (last.cur[k + '|' + day]) return k + '|' + day;
  return active + '|' + day;
}
function savedTraining() {
  const t = readData('training', null);
  return t && choices[t.i] && t.played >= 0 && t.elapsed >= 0 && t.acc ? t : null;
}
const accMin = acc => Object.values(acc || {}).reduce((s, x) => s + Math.round(x / 60), 0);
function getResume() {
  const o = readData('resume', null);
  return o && o.d === dayStamp() && o.night && Array.isArray(o.ids) && o.i >= 0 && o.i < o.ids.length &&
    o.ids.every((id, i) => validSlot(slot(id, o.vars?.[i]))) ? o : null;
}
// Прерванное занятие собираем с теми же минутами, ударами и перерывами.
const resumePlan = o => ({
  slots:o.ids.map((id, i) => ({...slot(id, o.vars?.[i]), ...o.extra?.[i]})),
  work:o.work ?? (o.course ? 8 : P.custom.work), rest:o.rest ?? (o.course ? 2 : P.custom.rest), program:o.program
});
function renderHero() {
  const training = savedTraining();
  $('train-resume').hidden = !training;
  $('train-resume').textContent = training ? mmss(Math.floor(training.played)) : '';
  const pp = plan(), rs = getResume(), from = rs?.i ?? P.from;
  const n = (rs?.ids.length ?? pp.slots.length) - from;
  const active = rs ? resumePlan(rs) : pp;
  const minutes = duration(active, from) + (rs?.left ? Math.ceil(rs.left / 60) - workOf(active, from) : 0);
  $('today-date').textContent = dayOf().toLocaleDateString('ru-RU', {weekday:'long', day:'numeric', month:'long'});
  $('h-count').textContent = n + ' ' + plural(n, 'упражнение', 'упражнения', 'упражнений');
  $('h-duration').textContent = minutes + ' мин';
  $('h-tempo').textContent = (rs?.bpm || pp.bpm) + ' BPM';
  $('go-t').textContent = rs ? 'Продолжить' : 'Начать занятие';
  $('restart').hidden = !rs && !from;
  const guided = pp.program != null && !rs && !from;
  $('resume-note').hidden = !rs && !from && !guided;
  $('resume-note').textContent = rs
    ? slotName(rs.ids, rs.vars, rs.i) + (rs.left ? ' · осталось ' + mmss(rs.left) : '')
    : guided ? `Тяжело начать? Сыграй только первое: ${exerciseFor(pp.slots[0]).t}, ${workOf(pp, 0)} мин. Дальше всё включится само.`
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
  $('plan-tag').textContent = !P.auto ? 'Свой план' : pp.program == null ? 'Режим курса' : 'Занятие ' + (pp.program + 1);
  $('plan-total').textContent = pp.program == null ? pp.work + ' мин игры' + (pp.slots.length > 1 && pp.rest ? ' · ' + pp.rest + ' мин отдыха' : '') :
    `${playTime(pp)} мин игры · ${duration(pp) - playTime(pp)} мин отдыха`;
  $('plan').replaceChildren(...pp.slots.map((s, i) => {
    const e = exerciseFor(s), li = document.createElement('li'), b = document.createElement('button');
    const note = pp.program != null ? slotNote(s) : '', sub = note || e.k || e.g;
    if (s.rest && i < pp.slots.length - 1) li.dataset.break = 'Перерыв ' + s.rest + ' мин';
    b.innerHTML = `<span class="index">${padded(i+1)}</span>
      <span class="mini diag">${diagram(e, null, false)}</span>
      <span class="row-title"><b>${e.t}</b><small>${sub.charAt(0).toUpperCase() + sub.slice(1)}</small></span>
      <span class="duration">${workOf(pp, i)} мин${note ? `<i class="picks"> · ${note}</i>` : ''}</span><span class="play">${icon('play')}</span>`;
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
  $('set-work').parentElement.hidden = $('set-rest').parentElement.hidden = auto && p.program != null;
  $('auto-note').textContent = auto
    ? p.program != null ? 'Программа на ' + duration(p) + ' минут. Порядок, время, удары и перерывы заданы, место в треугольнике и квадрате сайт помнит. Темп дня фиксируется при старте.'
    : (week1() ? 'Первая неделя. ' : '') + 'Порядок и интервалы задаёт курс. Темп дня фиксируется при старте. Для своего плана выключи режим курса.'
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
    store.set('bpm', v === diaryBpm() ? '' : JSON.stringify({d: dayStamp(), v}));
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
  const day = dayStamp();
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
