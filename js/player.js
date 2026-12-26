'use strict';

const pl = $('pl');
const fullscreen = $('p-full');
const root = document.documentElement;
let playerFullscreen = false;
function updateFullscreen() {
  const active = !!document.fullscreenElement;
  if (!active) playerFullscreen = false;
  fullscreen.title = active ? 'Выйти из полноэкранного режима' : 'На весь экран';
  fullscreen.setAttribute('aria-label', fullscreen.title);
  fullscreen.innerHTML = icon(active ? 'shrink' : 'expand');
}
fullscreen.hidden = !document.fullscreenEnabled || !root.requestFullscreen;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await root.requestFullscreen();
      playerFullscreen = true;
    }
  } catch {
    const note = $('fullscreen-note');
    note.hidden = false;
    setTimeout(() => { note.hidden = true; }, 4000);
  }
};
document.addEventListener('fullscreenchange', updateFullscreen);
pl.addEventListener('close', () => {
  if (playerFullscreen && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
});
let S = null, wake = null;
const CUES = ['Кисть расслаблена, большой палец за грифом.', 'Каждая нота звучит чисто?', 'Держи пальцы низко над ладами.', 'Плечи опущены, дыши ровно.'];
function startSolo(s) {
  archiveStale();
  const p = plan();
  startSession({...p, slots:[s], bpm:metro.bpm}, false, null, false);
}
const trainingSelect = $('training-exercise');
trainingSelect.replaceChildren(...choices.map((s,i) => new Option(exerciseFor(s).t, i)));
$('train').onclick = () => {
  archiveStale();
  const saved = savedTraining();
  startSession({slots:choices, training:true, bpm:saved?.bpm || metro.bpm, work:0, rest:0}, false, saved, false);
};
function changeTrainingExercise(index) {
  if (!S?.training || index === S.i || !choices[index]) return;
  if (S.run) tickPlayer();
  stopClock();
  S.i = index;
  S.elapsed = S.cd = 0;
  renderEx();
  if (S.run) countIn();
  keep();
}
trainingSelect.onchange = () => changeTrainingExercise(+trainingSelect.value);
function startPlan(resume = null, from = P.from) {
  archiveStale();
  const p = resume ? {...resumePlan(resume), bpm:resume.bpm || pending()?.bpm || plan().bpm} : plan();
  startSession(p, resume ? resume.course : P.auto, resume || {i:from}, true);
}
function startSession(p, course, at, isPlan) {
  stopClock();
  const kept = p.training ? at : pending();
  S = {
    ...p, slots:[...p.slots], course, plan:isPlan, i:at?.i || 0,
    ids:p.slots.map(s => s.id), vars:p.slots.map(s => s.variant),
    acc:kept?.acc || {}, at:playedAt(kept) || Date.now(), run:false, saved:0, ts:0, started:!!(p.training && at),
    elapsed:at?.elapsed || 0, played:at?.played || 0
  };
  M.bpm = bpmValue(p.bpm);
  $('p-live').hidden = false;
  $('p-done').hidden = true;
  pl.setAttribute('aria-labelledby', S.training ? 'p-count' : 'p-name');
  $('training-total').hidden = trainingSelect.hidden = !S.training;
  $('p-name').hidden = !!S.training;
  setPhase('work');
  if (at?.left > 0 && at.left < S.total) S.left = at.left;
  renderEx(at);
  if (!pl.open) pl.showModal();
  pl.scrollTop = 0;
  if (isPlan) setRun(true);
}
function setPhase(phase) {
  S.phase = phase;
  S.cd = 0;
  const work = phase === 'work';
  const seconds = (work ? workOf(S, S.i) : restOf(S, S.i)) * 60;
  S.left = S.total = FAST && seconds ? (work ? 4 : 2) : seconds;
}
// На отдыхе плеер уже показывает следующее упражнение.
const shownSlot = () => S.phase === 'rest' ? S.i + 1 : S.i;
const pickMode = $('pick-mode');
const legatoToggle = $('o-legato');
function configurePicking(ex, at) {
  S.legato = !!ex.legatoRequired || store.get('legato') === '1';
  legatoToggle.checked = S.legato;
  legatoToggle.disabled = !!ex.legatoRequired;
  $('legato-option').title = ex.legatoRequired ? 'Для этого приёма легато обязательно' : '';
  const unit = S.legato ? 'струну' : 'ноту';
  pickMode.setAttribute('aria-label', 'Удары медиатором на ' + unit);
  for (const option of pickMode.options) {
    if (+option.value) option.textContent = option.value + ' на ' + unit;
  }
  S.pickKey = S.legato ? 'pick-mode' : 'note-pick-mode';
  const restored = at?.legato === S.legato && at.pickMode;
  pickMode.value = restored || S.slots[shownSlot()].picks || store.get(S.pickKey);
  if (!pickMode.value) pickMode.value = S.legato ? 'auto' : '1';
  $('legato-option').hidden = pickMode.value === 'original' && !ex.legatoRequired;
}
function preparePicks() {
  S.picks = [0,1,2,3].map(cycle => pickingPlan(S.exercise, S.begin, S.end, pickMode.value, cycle, S.legato));
}
function renderEx(at) {
  const current = S.slots[shownSlot()], raw = EX[current.id-1];
  const full = exerciseFor(current);
  // Треугольник и квадрат целиком за раз не пройти: продолжаем с прошлого места.
  if (S.program != null && current.picks === 'auto' && at?.index == null) at = {...at, ...programSpot(current)};
  configurePicking(full, at);
  const picking = pickMode.value !== 'original';
  $('p-picking').hidden = false;
  const nextRound = full.seq.findIndex(step => step[7] > 1);
  $('round-options').hidden = nextRound < 0;
  let seq = nextRound > 0 && !$('o-shift').checked ? full.seq.slice(0, nextRound) : full.seq;
  // В исходных упражнениях 13 и 14 каждый удар уже записан отдельной нотой.
  if (picking && [13,14].includes(full.n)) seq = seq.filter((_,i) => i % 4 === 0);
  const e = S.exercise = {...full, seq};
  const size = e.seq.length;
  const restore = !S.course && at?.begin >= 0 && at.end < size && at.begin <= at.end;
  S.begin = restore ? at.begin : 0;
  S.end = restore ? at.end : size-1;
  S.loop = restore && (S.begin !== 0 || S.end !== size-1);
  S.index = clamp(at?.index || 0, S.begin, S.end);
  preparePicks();
  S.cycle = Number.isInteger(at?.cycle) && at.cycle >= 0 && at.cycle < 4 ? at.cycle : 0;
  S.hit = clamp(at?.hit || 0, 0, Math.max(0, (S.picks[S.cycle]?.[S.index].hits || 1) - 1));
  $('p-count').textContent = S.training ? 'Тренировка' : S.plan ? (S.phase === 'rest' ? 'Дальше' : S.course ? 'Курс' : 'Свой план') + ' · ' + (shownSlot()+1) + ' из ' + S.ids.length : 'Свободная практика';
  if (S.training) trainingSelect.value = S.i;
  $('p-name').textContent = e.t;
  $('p-goal').textContent = e.hold || !picking ? e.g :
    [5,6,7,8,10].includes(e.n) ? 'На одной струне меняй штрих после прохода. Сначала ↓ Downstroke, затем ↑ Upstroke.' :
    'К 1-й струне — ↓ Downstroke, к 6-й — ↑ Upstroke.';
  $('p-vars').hidden = !raw.vars || S.course || !!S.training;
  if (raw.vars && !S.training) {
    $('p-vars').replaceChildren(...raw.vars.map((v,i) => {
      const b = document.createElement('button');
      b.textContent = v.name;
      b.setAttribute('aria-pressed', i === (current.variant ?? 0));
      b.onclick = () => {
        S.slots[S.i] = slot(current.id,i);
        S.vars[S.i] = i;
        renderEx();
        if (S.run) countIn();
      };
      return b;
    }));
  }
  const tips = picking ? pickingTips(e, S.legato) : e.tips;
  $('p-tips').replaceChildren(...tips.map(t => Object.assign(document.createElement('li'),{textContent:t})));
  $('p-watch').replaceChildren(Object.assign(document.createElement('b'), {textContent:'Частая ошибка. '}),
    picking && rightHand(e) ? 'Медиатор задевает соседнюю струну при возврате. Возвращай кисть свободно, над струной.' : e.w);
  $('p-q').textContent = e.q || '';
  $('p-q').hidden = !e.q;
  $('p-next').hidden = !S.training && S.i === S.ids.length-1;
  $('b-dn').hidden = $('b-up').hidden = S.course;
  $('p-bpm').readOnly = S.course;
  tempoDisplay($('p-bpm'), M.bpm);
  $('position').max = $('loop-a').max = $('loop-b').max = size;
  $('position').disabled = $('step-back').disabled = $('step-forward').disabled = S.course;
  $('loop').hidden = S.course;
  $('loop').open = S.loop;
  $('p-diag').inert = false;
  drawLoop();
  beats($('p-beats'));
  showStep(S.index);
  drawTimer();
}
function showStep(idx, hit = S.hit, cycle = S.cycle) {
  if (!S?.exercise) return;
  S.index = idx;
  S.hit = hit;
  S.cycle = cycle;
  const e = S.exercise, st = e.seq[idx];
  const pick = S.picks[cycle]?.[idx];
  $('pick-stroke').textContent = !pick ? 'Правая рука' : !pick.hits ? 'Легато' :
    pick.dir > 0 ? '↑ Upstroke' : '↓ Downstroke';
  $('pick-count').textContent = !pick ? '' : pick.hits ? `Удар ${pick.done + hit + 1} из ${pick.level}` : `Без медиатора · ${pick.done}/${pick.level}`;
  drawNotation(e, idx);
  const fg = st[5] ?? (e.fing && st[1] ? st[1]-e.fing+1 : null);
  const hint = e.hold ? (st[2] === 'h' ? 'ударь пальцем, продолжай держать 5-й лад' :
    pick && !pick.hits ? 'сними верхний палец, держи 5-й лад' : 'держи струну зажатой') :
    pick && rightHand(e) ? '' : e.hint ? e.hint(st) : TAG[st[2]];
  $('p-step').textContent = `${st[0]}-я струна · ${st[1] ? st[1] + '-й лад' : 'открытая'}` +
    (fg ? ' · палец ' + fg : '') + (hint ? ' · ' + hint : '') +
    (['tri','sq'].includes(st[2]) ? ', повтор ' + st[3] + ' из 10' : '') +
    (st[7] && $('o-shift').checked ? ' · круг ' + st[7] + ' из ' + e.seq.at(-1)[7] : '');
  setRange($('position'), idx + 1);
  $('step-number').textContent = (idx+1) + ' / ' + e.seq.length;
}
function selectNotation(tab) {
  store.set('notation', tab ? 'tab' : '');
  $('use-tab').setAttribute('aria-pressed',tab);
  $('use-neck').setAttribute('aria-pressed',!tab);
  if (S?.exercise) drawNotation(S.exercise, S.index);
}
$('use-tab').onclick = () => selectNotation(true);
$('use-neck').onclick = () => selectNotation(false);
selectNotation(store.get('notation') === 'tab');
$('p-diag').onclick = ev => {
  const step = ev.target.closest('[data-step]');
  if (step) seek(+step.dataset.step);
};
legatoToggle.onchange = () => {
  if (S.exercise.legatoRequired) return;
  store.set('legato', legatoToggle.checked ? '1' : '0');
  renderEx({index:S.index, begin:S.begin, end:S.end, cycle:S.cycle});
  if (S.run && !S.cd) startClock('play');
  keep();
};
pickMode.onchange = () => {
  const original = !S.picks[0];
  if (S.slots[S.i].picks) S.slots[S.i] = {...S.slots[S.i], picks:pickMode.value};
  else store.set(S.pickKey, pickMode.value);
  const resize = [13,14].includes(S.exercise.n) && original !== (pickMode.value === 'original');
  const index = resize ? (original ? Math.floor(S.index / 4) : S.index * 4) : S.index;
  renderEx(resize ? {index} : {index, begin:S.begin, end:S.end, cycle:S.cycle});
  if (S.run && !S.cd) startClock('play');
  keep();
};
function seek(i) {
  if (S.course || S.phase !== 'work') return;
  showStep(clamp(i, S.begin, S.end), 0);
  if (S.run && !S.cd) startClock('play');
}
function drawLoop() {
  $('loop-a').value = S.begin+1;
  $('loop-b').value = S.end+1;
  $('loop-title').textContent = S.loop ? 'Повтор · шаги ' + (S.begin+1) + '–' + (S.end+1) : 'Повтор фрагмента';
  $('loop-go').textContent = S.loop ? 'Сбросить' : 'Зациклить';
  $('loop-a').disabled = $('loop-b').disabled = S.loop;
}
$('loop-go').onclick = () => {
  const size = S.exercise.seq.length;
  const first = clamp(Math.round(+$('loop-a').value) || 1, 1, size);
  const last = clamp(Math.round(+$('loop-b').value) || size, first, size);
  S.loop = !S.loop;
  S.begin = S.loop ? first-1 : 0;
  S.end = S.loop ? last-1 : size-1;
  S.cycle = 0;
  preparePicks();
  drawLoop();
  seek(S.begin);
};
$('o-shift').checked = store.get('shift') !== '0';
$('o-cue').checked = store.get('cue') !== '0';
$('o-cue').onchange = () => store.set('cue', $('o-cue').checked ? '' : '0');
$('o-shift').onchange = () => {
  const shift = $('o-shift').checked;
  store.set('shift', shift ? '' : '0');
  const index = shift ? S.index : S.index % S.exercise.seq.findIndex(step => step[7] > 1);
  renderEx({index, cycle:S.cycle, hit:S.hit, ...(S.loop ? {begin:S.begin, end:S.end} : {})});
  if (S.run && !S.cd) startClock('play');
  keep();
};
$('position').oninput = e => seek(+e.target.value-1);
$('step-back').onclick = () => seek(S.index-1);
$('step-forward').onclick = () => seek(S.index+1);
function drawTimer() {
  const rest = S.phase === 'rest';
  if (S.training) $('training-time').textContent = mmss(Math.floor(S.played));
  const seconds = S.training ? Math.floor(S.elapsed) : Math.max(0, Math.ceil(S.left));
  $('p-time').textContent = S.cd > 0 ? Math.ceil(S.cd / S.tickLength) : mmss(seconds);
  const fraction = S.training ? S.elapsed % 60 / 60 : S.total ? S.left / S.total : 0;
  $('p-ring').style.strokeDashoffset = 339.3 * (1 - fraction);
  $('p-ringbox').classList.toggle('rest',rest);
  $('p-phase').textContent = S.cd > 0 ? 'Приготовься' : rest ? 'Отдых' : !S.run && S.started ? 'Пауза' : S.training ? 'Упражнение' : 'Работа';
  const cue = S.audioBlocked ? 'Браузер приостановил звук. Нажми «Вернуть звук», чтобы продолжить.' :
    rest ? (S.total >= 180 ? 'Перерыв: отложи гитару, встань, разомни кисти' : 'Расслабь кисти') : !prefs.sound ? 'Звук выключен в настройках' :
    S.run ? CUES[Math.floor((S.training ? S.elapsed : S.total - S.left) / 45) % CUES.length] : 'Пробел — играть или поставить на паузу';
  if ($('p-cue').textContent !== cue) $('p-cue').textContent = cue;
  const btn = $('p-go'), label = S.run ? 'Пауза' : S.audioBlocked ? 'Вернуть звук' : S.started ? 'Продолжить' : 'Старт';
  if (btn.textContent !== label) btn.innerHTML = icon(S.run ? 'pause' : 'play') + label;
}
function countIn() {
  S.tickLength = !FAST && prefs.lead === 'bar' ? 60/M.bpm : 1;
  S.ticks = FAST ? 1 : prefs.lead === 'bar' ? prefs.meter : Number(prefs.lead);
  S.cd = S.tickLength * S.ticks;
  startClock(S.cd ? 'count' : 'play');
}
async function screenLock() {
  if (!navigator.wakeLock || wake || !S?.run) return;
  try {
    const handle = await navigator.wakeLock.request('screen');
    if (!S?.run || wake) return handle.release();
    wake = handle;
    handle.onrelease = () => { if (wake === handle) wake = null; };
  } catch { /* Браузер может не разрешить блокировку экрана. */ }
}
function setRun(on) {
  if (on) archiveSession();
  if (S.training && S.run && !on) tickPlayer();
  S.run = on;
  S.ts = performance.now();
  S.cd = 0;
  if (on) {
    if (S.audioBlocked) {
      resetAudio();
      S.audioBlocked = false;
    }
    S.started = true;
    if (S.phase === 'work') countIn();
    screenLock();
  } else {
    stopClock();
    wake?.release().catch(() => {});
    wake = null;
    keep();
  }
  drawTimer();
}
// Номер занятия засчитываем после минуты игры, место в длинных упражнениях — на начало фигуры.
function saveProgram() {
  if (!S.plan || S.program == null || S.phase !== 'work' || !(S.i > 0 || S.total - S.left >= Math.min(60, S.total / 2))) return;
  const s = S.slots[S.i], spots = {...readData('program', null)?.spots};
  if (s.picks === 'auto') spots[spotKey(s)] = {index:S.index - S.index % 4, cycle:S.cycle};
  store.set('program', JSON.stringify({n:S.program, d:new Date().toDateString(), spots}));
}
function keep() {
  if (!S?.exercise || S.manual) return;
  if (!S.training) {
    store.set('pending', Object.keys(S.acc).length ? JSON.stringify({t:S.at,acc:S.acc,bpm:M.bpm}) : '');
    if (!S.plan) return;
    saveProgram();
  }
  const rest = S.phase === 'rest', i = shownSlot();
  const data = {
    d:new Date().toDateString(), ids:S.ids, vars:S.vars, course:S.course, i, bpm:M.bpm, work:S.work, rest:S.rest,
    left:rest ? 0 : Math.ceil(S.left), index:S.index,
    pickMode:pickMode.value, legato:S.legato, cycle:S.cycle, hit:S.hit,
    program:S.program, extra:S.slots.map(({work, rest, picks}) => ({work, rest, picks})),
    begin:S.begin, end:S.end
  };
  if (S.training) {
    if (S.played > 0 && !S.complete) store.set('training', JSON.stringify({...data,t:S.at,played:S.played,elapsed:S.elapsed,acc:S.acc}));
  } else store.set('resume', !S.complete && i < S.ids.length ? JSON.stringify(data) : '');
}
function advance(skip) {
  stopClock();
  saveProgram();
  if (!skip) chime();
  if (S.i >= S.ids.length-1) {
    S.complete = true;
    return finish();
  }
  if (S.phase === 'work' && !skip && S.rest) {
    setPhase('rest');
    renderEx();
    $('p-step').textContent = 'Начнёшь отсюда: ' + $('p-step').textContent +
      (pickMode.value === 'original' ? '' : ' · удары: ' + pickMode.selectedOptions[0].textContent.toLowerCase());
    $('legato-option').hidden = $('loop').hidden = $('p-vars').hidden = $('round-options').hidden = $('p-picking').hidden = true;
    $('p-diag').inert = true;
    $('position').disabled = $('step-back').disabled = $('step-forward').disabled = true;
    drawTimer();
  } else {
    S.i++;
    setPhase('work');
    renderEx();
    if (S.run) {
      // Экран гасили во время отдыха: без нажатия звук на iPhone не вернуть.
      if (staleAudio && prefs.sound) pauseAfterSleep();
      else countIn();
    }
  }
  keep();
}
// Во время игры таймер срабатывает много раз в секунду, в фоновой вкладке — раз в секунду.
// Больший разрыв значит, что телефон усыпил страницу: ноты молчали, это не игра.
const SLEEP_GAP = 5;
function pauseAfterSleep() {
  setRun(false);
  $('p-step').textContent = 'Экран был выключен, это время не засчитано. Нажми «Продолжить».';
}
function tickPlayer() {
  if (!S?.run) return;
  const now = performance.now(), dt = (now - S.ts) / 1000;
  S.ts = now;
  if (S.cd > 0) {
    S.cd = Math.max(0, S.cd-dt);
    if (!S.cd) startClock('play');
  } else if (S.phase === 'work' && dt > SLEEP_GAP) {
    return pauseAfterSleep();
  } else {
    const elapsed = S.training ? dt : Math.min(S.left, dt);
    if (S.training) {
      S.played += elapsed;
      S.elapsed += elapsed;
    } else S.left -= elapsed;
    if (S.phase === 'work') {
      const id = S.ids[S.i];
      S.acc[id] = (S.acc[id] || 0) + elapsed;
      S.at = Date.now();
    }
    if (now - S.saved > 4000) { S.saved = now; keep(); }
    if (!S.training && S.left <= 0) return advance(false);
  }
  drawTimer();
}
setInterval(tickPlayer, 60);
function adjustTempo(bpm) {
  if (S.course) return;
  M.bpm = bpmValue(bpm);
  tempoDisplay($('p-bpm'), M.bpm);
}
$('p-go').onclick = () => setRun(!S.run);
$('p-next').onclick = () => S.training ? changeTrainingExercise((S.i + 1) % S.slots.length) : advance(true);
$('p-fin').onclick = () => finish();
$('p-bpm').onchange = e => adjustTempo(e.target.value);
$('b-dn').onclick = () => adjustTempo(M.bpm-1);
$('b-up').onclick = () => adjustTempo(M.bpm+1);
function closePlayer() {
  if (S?.saving) return;
  if (S?.exercise && !$('p-live').hidden) setRun(false);
  S = null;
  pl.close();
  renderHero();
}
$('p-x').onclick = closePlayer;
pl.oncancel = e => { e.preventDefault(); closePlayer(); };
$('go').onclick = () => startPlan(getResume());
$('restart').onclick = () => { store.set('resume',''); P.from = 0; startPlan(); };
$('d-cont').onclick = () => { const rs = getResume(); if (rs) startPlan(rs); };
document.addEventListener('keydown', e => {
  if (!S?.exercise || $('p-live').hidden || $('prefs').open || e.altKey || e.metaKey || e.ctrlKey ||
    e.target.matches('input,select,textarea,summary') || e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setRun(!S.run);
  } else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !e.target.matches(':focus-visible')) {
    // Кнопку, выделенную с клавиатуры или пульта, стрелки покидают, а не листают шаги.
    e.preventDefault();
    seek(S.index + (e.code === 'ArrowLeft' ? -1 : 1));
  }
});
window.addEventListener('pagehide', keep);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // На отдыхе таймер идёт дальше: телефон можно отложить.
    fallAsleep();
  } else {
    heartbeat = Date.now();
    screenLock();
  }
});
function fallAsleep() {
  if (phone && S?.run && S.phase === 'work') { tickPlayer(); if (S.run) pauseAfterSleep(); }
  keep();
  dropAudio();
}
// Браузер может не сообщить об уходе в фон. Тогда сон виден по разрыву в секундном таймере.
setInterval(() => {
  const gap = Date.now() - heartbeat;
  heartbeat = Date.now();
  if (phone && gap > SLEEP_GAP * 1000 && !document.hidden && !staleAudio) fallAsleep();
}, 1000);
$('p-reload').onclick = () => { keep(); location.reload(); };
