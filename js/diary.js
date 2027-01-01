'use strict';

/* ---------- данные дневника ---------- */
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function analyse(v) {
  const cell = (r, c) => String(((v[r] || [])[c]) ?? '').trim();
  const num = (s) => { const m = String(s).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
  const sessions = [], ex = new Map(), cur = {}, names = [], tabs = {};
  let t = 0;
  for (let i = 0; i < v.length; i++) {
    if (cell(i, 1) !== 'Дата') continue;
    t++;
    const bp = cell(i + 1, 1) === 'BPM' ? i + 1 : -1, rowsEx = [];
    for (let j = bp >= 0 ? bp + 1 : i + 1; j < v.length && cell(j, 1) && cell(j, 1) !== 'Дата' && cell(j, 1) !== 'Задание'; j++) rowsEx.push(j);
    const cols = [];
    for (let c = 2; c < (v[i] || []).length; c++) if (num(cell(i, c)) != null) cols.push(c);
    tabs[t] = cols.map((c) => t + '|' + num(cell(i, c)));
    for (const c of cols) {
      let minutes = 0;
      for (const j of rowsEx) { const x = num(cell(j, c)); if (x != null) minutes += x; }
      const day = num(cell(i, c)), value = bp >= 0 ? num(cell(bp, c)) : null;
      const bpm = Number.isFinite(value) && value > 0 ? value : null;
      sessions.push({table: t, day, bpm, minutes});
      cur[t + '|' + day] = {table: t, day, bpm, minutes, ex: {}};
      for (const j of rowsEx) cur[t + '|' + day].ex[cell(j, 1)] = num(cell(j, c));
    }
    for (const j of rowsEx) {
      const name = cell(j, 1);
      if (!ex.has(name)) { ex.set(name, {n: ex.size + 1, exercise: name, minutes: 0}); names.push(name); }
      for (const c of cols) { const x = num(cell(j, c)); if (x != null) ex.get(name).minutes += x; }
    }
  }
  const seen = new Set();
  const tempo = [];
  for (const {table, day, bpm, minutes} of sessions) {
    const key = table + '|' + day;
    if (bpm == null || minutes <= 0 || seen.has(key)) continue;
    seen.add(key);
    tempo.push({i: tempo.length, table, day, bpm});
  }
  const minutes = sessions.reduce((s, r) => s + r.minutes, 0), bpms = tempo.map((r) => r.bpm);
  return {tempo, ex: [...ex.values()], cur, names, tabs, lastTable: t, summary: {
    minutes, hours: Math.round(minutes / 60 * 10) / 10, pct: Math.round(minutes / 60 / G.goal * 1000) / 10,
    best: bpms.length ? Math.max(...bpms) : null, first: bpms.length ? bpms[0] : null, lastBpm: bpms.length ? bpms[bpms.length - 1] : null,
    days: sessions.filter((r) => r.minutes > 0).length, daysLeft: Math.max(0, Math.ceil((G.goal * 60 - minutes) / G.daily)),
    toStrings: Math.round((G.str - (minutes / 60) % G.str) * 10) / 10}};
}
const savedDiary = testDiary ? null : readData('diary-v1', null);
let last = savedDiary?.data?.summary && savedDiary.data.cur && savedDiary.data.tabs ? savedDiary.data : null;
let diaryTime = last ? savedDiary.time : 0;
let diaryLive = false, loadId = 0;
const DAY = () => dayOf().getDate();
function activeTable() {
  if (!last) return 1;
  const today = k => !!last.cur[k + '|' + DAY()];
  let t = 0; for (let k = 1; k <= last.lastTable; k++) if ((last.tabs[k] || []).some((key) => last.cur[key].minutes > 0)) t = k;
  // В последней заполненной таблице числа могли закончиться: тогда берём следующую, где есть сегодня.
  if (!t || !today(t)) for (let k = t + 1; k <= last.lastTable; k++) if (today(k)) { t = k; break; }
  // Выбор из настроек действует, пока в той таблице есть сегодняшний день или его нет нигде.
  // Таблицу раньше последней заполненной не берём: числа в ней те же, а месяц прошлый.
  const chosen = +store.get('tbl');
  if (chosen >= Math.max(1, t) && chosen <= last.lastTable && (today(chosen) || !t || !today(t))) return chosen;
  return t || 1;
}
const todayKey = () => { if (!last) return ''; const k = activeTable() + '|' + DAY(); return last.cur[k] ? k : ''; };
function prevBpm() {
  if (!last) return null;
  // В новой таблице записей ещё нет, поэтому темп продолжаем из предыдущих.
  const keys = [], today = todayKey();
  for (let k = 1; k <= activeTable(); k++) keys.push(...last.tabs[k] || []);
  for (let i = (today ? keys.indexOf(today) : keys.length) - 1; i >= 0; i--) {
    const entry = last.cur[keys[i]];
    if (entry.minutes > 0 && entry.bpm != null) return entry.bpm;
  }
  return null;
}
function tempoOverride() { try { const o = JSON.parse(store.get('bpm')); return o && o.d === dayStamp() ? o.v : null; } catch (e) { return null; } }
const diaryBpm = () => { const tk = todayKey(), p = prevBpm(); return tk && last.cur[tk].bpm ? last.cur[tk].bpm : p ? p + 2 : 50; };
const targetBpm = () => tempoOverride() || diaryBpm();
/* ---------- прогресс ---------- */
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, text) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
function renderProgress() {
  const s = last.summary;
  $('k-hours').textContent = fmt(s.hours); $('k-pct').textContent = fmt(s.pct); $('k-bar').style.width = Math.min(100, Math.max(s.pct > 0 ? 1 : 0, s.pct)) + '%';
  $('k-best').textContent = fmt(s.best); $('k-first-note').textContent = s.first ? `Первая запись — ${s.first} BPM` : 'Появится после первого записанного занятия'; $('k-days').textContent = fmt(s.days); $('k-left').textContent = fmt(s.daysLeft); $('k-str').textContent = fmt(s.toStrings);
  $('p-head').textContent = s.minutes > 0 ? `Сыграно ${fmt(s.hours)} ч из ${G.goal}` + (s.best ? `, лучший темп — ${s.best} BPM` : '') : 'Пока ничего не записано';
  $('ex-note').textContent = s.minutes > 0 ? 'Сумма минут по всем таблицам.' : 'Пока пусто. Минуты появятся после первого сохранённого занятия.';
  const max = Math.max(0, ...last.ex.map((r) => r.minutes));
  $('bars').replaceChildren(...last.ex.map((r) => { const li = document.createElement('li'), n = document.createElement('span'), b = document.createElement('div'), f = document.createElement('span'), v = document.createElement('span'); n.textContent = `${r.n}. ${EX[r.n - 1] ? EX[r.n - 1].t : r.exercise}`; b.className = 'b'; f.style.width = max ? r.minutes / max * 100 + '%' : '0'; b.append(f); v.className = 'v'; v.textContent = r.minutes || '0'; li.append(n, b, v); return li; }));
  renderDays();
  renderCharts();
}
function renderCharts() {
  renderDaysChart();
  renderTempo();
}
// В таблице только числа месяца. Идём от последней записи назад и подбираем каждой
// ближайшую предыдущую дату с таким числом. Таблицы без минут — планы, их пропускаем.
const isoDay = d => [d.getFullYear(), padded(d.getMonth() + 1), padded(d.getDate())].join('-');
const shiftDay = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function dayLog(data, now = dayOf()) {
  const log = new Map(), keys = [];
  for (let t = 1; t <= data.lastTable; t++) {
    const days = data.tabs[t] || [];
    if (days.some(k => data.cur[k].minutes > 0)) keys.push(...days);
  }
  while (keys.length && !(data.cur[keys.at(-1)].minutes > 0)) keys.pop();
  let limit = shiftDay(now, 0);
  for (const key of keys.reverse()) {
    const entry = data.cur[key];
    let date = limit;
    for (let i = 0; i < 62 && date.getDate() !== entry.day; i++) date = shiftDay(date, -1);
    if (date.getDate() !== entry.day) continue;
    if (entry.minutes > 0) log.set(isoDay(date), entry);
    limit = shiftDay(date, -1);
  }
  return log;
}
// Все дни подряд, с пропусками: так видно, где занятий не было.
function dayRange(log, now = dayOf()) {
  const first = [...log.keys()].sort()[0], days = [];
  if (!first) return days;
  for (let d = shiftDay(now, 0); isoDay(d) >= first; d = shiftDay(d, -1)) days.unshift({date:d, entry:log.get(isoDay(d)) || null});
  return days;
}
const SHORT = ['6 струн','1 струна','Змейка','Треуг./кв.','Hammer-on','Pull-off','Подтяжка ½','Подтяжка 1','Вибрато','Slide','Флажолеты','Подцепы','Штрих','Downstroke','Перебор','Пентатоника','Трезвучия'];
const sumMinutes = list => list.reduce((s, d) => s + (d.entry?.minutes || 0), 0);
const dayWord = n => plural(n, 'день', 'дня', 'дней');
let weeksShown = 3;
function renderDays() {
  const days = dayRange(dayLog(last));
  $('days-sec').hidden = !days.length;
  if (!days.length) return;
  const recent = days.slice(-7), before = days.slice(-14, -7), played = recent.filter(d => d.entry).length;
  $('days-lead').textContent = `За последние ${recent.length} ${dayWord(recent.length)}: ${sumMinutes(recent)} мин, с гитарой ${played} ${dayWord(played)}.` +
    (before.length === 7 ? ` За 7 дней до этого: ${sumMinutes(before)} мин.` : '');
  // Просадку ищем только среди упражнений, начатых раньше этой недели.
  const total = (list, n) => list.reduce((s, d) => s + (d.entry?.ex[last.names[n]] || 0), 0);
  const started = last.names.map((_, n) => n).filter(n => total(days.slice(0, -7), n) > 0);
  const least = started.sort((a, b) => total(recent, a) - total(recent, b))[0];
  const skipped = recent.filter(d => !d.entry && isoDay(d.date) !== isoDay(dayOf())).map(d => d.date.getDate());
  $('days-dip').textContent = [
    started.length > 1 ? `Меньше всего за это время: ${EX[least]?.t || last.names[least]}, ${total(recent, least)} мин.` : '',
    skipped.length ? `Без занятий: ${skipped.join(', ')}-е.` : ''
  ].filter(Boolean).join(' ');
  const rows = last.names.map((_, n) => n).filter(n => total(days, n) > 0);
  const weeks = [], today = isoDay(dayOf());
  for (const d of days) {
    const monday = isoDay(shiftDay(d.date, -((d.date.getDay() + 6) % 7)));
    if (weeks.at(-1)?.monday !== monday) weeks.push({monday, days:[]});
    weeks.at(-1).days.push(d);
  }
  weeks.reverse();
  $('weeks').replaceChildren(...weeks.slice(0, weeksShown).map(week => {
    const [y, m, dd] = week.monday.split('-').map(Number), monday = new Date(y, m - 1, dd);
    const cols = Array.from({length:7}, (_, i) => {
      const date = shiftDay(monday, i);
      return {date, known:week.days.find(d => isoDay(d.date) === isoDay(date))};
    });
    const table = document.createElement('table'), row = (label, cells, sum, cls = '') => {
      const tr = table.insertRow(), th = document.createElement('th');
      tr.className = cls;
      th.scope = 'row'; th.textContent = label;
      tr.append(th);
      cells.forEach(({value, heat, off}) => {
        const td = tr.insertCell();
        td.textContent = off ? '' : value || '–';
        if (!off && !value) td.className = 'none';
        if (heat) td.style.setProperty('--heat', heat);
      });
      const td = tr.insertCell();
      td.className = 'sum'; td.textContent = sum;
    };
    table.className = 'week';
    const short = d => d.toLocaleDateString('ru-RU', {day:'numeric', month:'long'});
    table.createCaption().textContent = short(monday) + ' – ' + short(shiftDay(monday, 6));
    const head = table.createTHead().insertRow();
    head.append(document.createElement('td'), ...cols.map(({date}, i) => {
      const th = document.createElement('th'), num = document.createElement('b');
      th.scope = 'col';
      if (isoDay(date) === today) th.className = 'today';
      num.textContent = date.getDate();
      th.append(['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i], num);
      return th;
    }), Object.assign(document.createElement('th'), {scope:'col', textContent:'Сумма'}));
    const minutes = get => cols.map(({known}) => {
      const value = known?.entry ? get(known.entry) || 0 : 0;
      return {value, off:!known, heat:value ? (.18 + .62 * Math.min(1, value / 30)).toFixed(2) : 0};
    });
    for (const n of rows) row((n + 1) + '. ' + (SHORT[n] || last.names[n]), minutes(e => e.ex[last.names[n]]), total(week.days, n) || '–');
    row('Всего, мин', minutes(e => e.minutes).map(c => ({...c, heat:0})), sumMinutes(week.days), 'total');
    row('Темп, BPM', cols.map(({known}) => ({value:known?.entry?.bpm, off:!known})), '', 'pace');
    return table;
  }));
  $('weeks-more').hidden = weeks.length <= weeksShown;
}
$('weeks-more').onclick = () => { weeksShown = Infinity; renderDays(); };
function renderDaysChart() {
  const box = $('days-chart'), days = last ? dayRange(dayLog(last)).slice(-28) : [];
  if (!box.clientWidth || !days.length) return;
  const W = box.clientWidth, H = 170, m = {t:22, r:4, b:24, l:4}, step = (W - m.l - m.r) / Math.max(days.length, 7);
  const played = days.filter(d => d.entry), average = Math.round(sumMinutes(days) / played.length || 0);
  const max = Math.max(1, ...days.map(d => d.entry?.minutes || 0)), y = v => H - m.b - v / max * (H - m.t - m.b);
  const svg = el('svg', {width:W, height:H, role:'img', 'aria-label':`Минут в день, в среднем ${average} за день занятий`});
  days.forEach((d, i) => {
    const v = d.entry?.minutes || 0, cx = m.l + step * (i + .5), w = Math.min(34, step * .7);
    svg.append(el('rect', {x:cx - w / 2, y:v ? y(v) : H - m.b - 3, width:w, height:v ? H - m.b - y(v) : 3, rx:Math.min(4, w / 3), fill:v ? 'var(--acc)' : 'var(--line)'}));
    if (v && step >= 19) svg.append(el('text', {x:cx, y:y(v) - 6, 'text-anchor':'middle', class:'val'}, v));
    if ((days.length - 1 - i) % Math.max(1, Math.ceil(20 / step)) === 0) svg.append(el('text', {x:cx, y:H - 6, 'text-anchor':'middle'}, d.date.getDate()));
  });
  box.replaceChildren(svg);
}
function renderTempo() {
  const box = $('tempo'), d = last ? last.tempo : [];
  if (!box.clientWidth) return;
  box.replaceChildren();
  if (!d.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'График появится после первого записанного занятия. Темп считается записью, когда за этот день есть минуты.'; box.append(p); return; }
  const W = box.clientWidth, H = 260, m = {t: 30, r: 12, b: 46, l: 36};
  const step = (W - m.l - m.r) / d.length, x = i => m.l + step * (i + .5);
  const labelInterval = Math.max(1, Math.ceil(24 / step));
  const maxV = Math.max(...d.map((r) => r.bpm)), top = Math.max(50, Math.ceil(maxV * 1.12 / 50) * 50), y = (v) => H - m.b - v / top * (H - m.t - m.b);
  const svg = el('svg', {width: W, height: H, role: 'img', 'aria-label': `Начальный темп ${d[0].bpm} BPM, лучший ${maxV} BPM, последний ${d.at(-1).bpm} BPM`});
  for (let v = 0; v <= top; v += top / 4) { svg.append(el('line', {x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: 'var(--line)'})); svg.append(el('text', {x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end'}, Math.round(v))); }
  const groups = []; d.forEach((r) => { const g = groups[groups.length - 1]; if (g && g.t === r.table) g.rows.push(r); else groups.push({t: r.table, rows: [r]}); });
  let previousLabel = -Infinity;
  groups.forEach((g, gi) => {
    if (gi > 0) { const xs = x(g.rows[0].i) - step / 2, a = groups[gi - 1].rows.at(-1), b = g.rows[0]; svg.append(el('line', {x1: xs, x2: xs, y1: m.t - 14, y2: H - m.b, stroke: 'var(--mut)', 'stroke-dasharray': '3 3', opacity: .5})); svg.append(el('line', {x1: x(a.i), y1: y(a.bpm), x2: x(b.i), y2: y(b.bpm), stroke: 'var(--acc)', 'stroke-width': 1.5, 'stroke-dasharray': '2 4', opacity: .6})); }
    svg.append(el('path', {d: g.rows.map((r, k) => (k ? 'L' : 'M') + x(r.i) + ',' + y(r.bpm)).join(''), fill: 'none', stroke: 'var(--acc)', 'stroke-width': 2}));
    const center = (x(g.rows[0].i) + x(g.rows.at(-1).i)) / 2;
    const labelX = clamp(center, 34, W - 34);
    if (labelX - previousLabel >= 68) {
      svg.append(el('text', {x: labelX, y: H - 8, 'text-anchor': 'middle'}, `табл. ${g.t}`));
      previousLabel = labelX;
    }
  });
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
  d.forEach((r) => {
    if ((d.length - 1 - r.i) % labelInterval === 0) {
      svg.append(el('text', {x: x(r.i), y: H - m.b + 18, 'text-anchor': 'middle'}, r.day));
    }
    if (step >= 32) svg.append(el('text', {x: x(r.i), y: y(r.bpm) - 10, 'text-anchor': 'middle', class: 'val'}, r.bpm));
    svg.append(el('circle', {cx: x(r.i), cy: y(r.bpm), r: clamp(step / 3, 1.5, 4.5), fill: 'var(--acc)', stroke: 'var(--bg)', 'stroke-width': step < 8 ? 0 : 2}));
    const hit = el('rect', {x: x(r.i) - step / 2, y: m.t, width: step, height: H - m.t - m.b, fill: 'transparent'});
    hit.addEventListener('pointerenter', () => { tip.textContent = `Таблица ${r.table}, число ${r.day}: ${r.bpm} BPM`; tip.hidden = false; tip.style.left = Math.min(Math.max(0, x(r.i) - tip.offsetWidth / 2), W - tip.offsetWidth) + 'px'; tip.style.top = Math.max(0, y(r.bpm) - 46) + 'px'; });
    hit.addEventListener('pointerleave', () => { tip.hidden = true; });
    svg.append(hit);
  });
  box.append(svg, tip);
}

/* ---------- загрузка и вкладки ---------- */
$('sheet-link').href = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${GID}`;
function showDiaryOffline() {
  const stamp = diaryTime ? new Date(diaryTime).toLocaleString('ru-RU', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '';
  $('err').hidden = false;
  $('err-text').textContent = last ? 'Нет связи с дневником. Показана копия от ' + stamp + '.' :
    'Дневник недоступен. Можно тренироваться и сохранять занятия на этом устройстве.';
  $('sync-note').textContent = $('err-text').textContent;
  $('stamp').textContent = last ? ' · копия от ' + stamp : ' · нет связи';
  $('retry-diary').hidden = false;
  if (!last) $('p-head').textContent = 'Дневник недоступен';
}
async function load() {
  const id = ++loadId;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  $('sync-note').textContent = 'Загружаем дневник…';
  try {
    if (navigator.onLine === false) throw new Error('offline');
    const res = await fetch(QS.get('csv') || `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${GID}`, {cache: 'no-store', signal:controller.signal});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    if (/^\s*</.test(text)) throw new Error('таблица закрыта');
    const data = analyse(parseCSV(text));
    if (!data.lastTable || !data.names.length || !Object.keys(data.cur).length) throw new Error('В дневнике нет дат');
    if (id !== loadId || navigator.onLine === false) return;
    last = data;
    diaryLive = true;
    diaryTime = Date.now();
    if (!testDiary) store.set('diary-v1', JSON.stringify({time:diaryTime, data}));
    $('retry-diary').hidden = true;
    $('sync-note').textContent = 'Дневник подключён · ' + last.summary.days + ' дн. с записями';
    $('err').hidden = true;
    $('stamp').textContent = ', загружено в ' + new Date().toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'});
  } catch (e) {
    if (id !== loadId) return;
    diaryLive = false;
    showDiaryOffline();
  } finally {
    clearTimeout(timeout);
  }
  if (last) renderProgress();
  renderGrid();
  if (!S) archiveStale();
  renderPlan(); renderRem();
  updateConnection();
}
