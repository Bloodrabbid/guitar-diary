'use strict';

/* ---------- звук ---------- */
let ac, unlocked = false;
const phone = matchMedia('(pointer: coarse)').matches;
// staleAudio: звук закрыт, ждём нажатия.
let staleAudio = false, heartbeat = Date.now();
const canResume = () => !phone || !navigator.userActivation || navigator.userActivation.isActive;
const bufs = {};
function ctx() {
  if (!ac || ac.state === 'closed') {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    ac = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (ac.state !== 'running' && canResume()) ac.resume().catch(() => {});
  return ac;
}
function unlock() {
  if (unlocked) return; unlocked = true;
  try {
    ctx();
    const sr = 8000, n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => [...t].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    const au = new Audio(URL.createObjectURL(new Blob([b], {type: 'audio/wav'}))); au.setAttribute('playsinline', ''); au.play().catch(() => {});
  } catch (e) {}
}
function pluck(m) {
  if (bufs[m]) return bufs[m];
  const sr = ac.sampleRate, fr = 440 * 2 ** ((m - 69) / 12), len = Math.floor(sr * 2.2), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0), P = sr / fr, N = Math.floor(P), fr2 = P - N;
  let prev = 0; for (let i = 0; i <= N + 1; i++) { const x = Math.random() * 2 - 1; prev = prev * .45 + x * .55; d[i] = prev; }
  const decay = fr < 150 ? .9965 : fr < 300 ? .996 : .9945;
  for (let i = N + 2; i < len; i++) { const a = d[i - N] * (1 - fr2) + d[i - N - 1] * fr2, c = d[i - N - 1] * (1 - fr2) + d[i - N - 2] * fr2; d[i] = (a + c) * .5 * decay; }
  let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] = d[i] / pk * .6;
  const fade = Math.floor(sr * .05); for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  return bufs[m] = b;
}
function playStep(st, t, stepDur, pick) {
  const [s, f, tag, dl] = st;
  let m = OPEN[s] + f, gain = .85;
  if (tag === 'hm') { m = OPEN[s] + ({12: 12, 7: 19, 5: 24}[f] || 12); gain = .6; }
  if (tag === 'h' || tag === 'p' || tag === 'ref') gain = .55;
  const src = ac.createBufferSource(), g = ac.createGain(), lp = ac.createBiquadFilter(), r = src.playbackRate;
  const legato = pick?.hits === 0;
  src.buffer = pluck(m); lp.type = 'lowpass'; lp.frequency.value = legato ? 1700 : 4200;
  g.gain.value = (legato ? Math.min(gain, .55) : gain) * prefs.notes / 100;
  r.setValueAtTime(1, t);
  if (tag === 'b1' || tag === 'b2') { r.setValueAtTime(1, t + .12); r.linearRampToValueAtTime(2 ** ((tag === 'b1' ? 1 : 2) / 12), t + .12 + Math.min(.45, stepDur * .4)); }
  if (tag === 'sl') { const t2 = t + stepDur * .5; r.setValueAtTime(1, t2); r.linearRampToValueAtTime(2 ** (dl / 12), t2 + .12); }
  if (tag === 'v') { const n = 96, c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = 1 + .014 * Math.sin(i / n * Math.PI * 2 * 7) * Math.min(1, i / 20); r.setValueCurveAtTime(c, t + .15, 1.4); }
  src.connect(lp); lp.connect(g); g.connect(M.bus); src.start(t); src.stop(t + Math.max(1.2, stepDur + .6));
}
function click(t, strong) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = strong ? 1500 : 1000; g.gain.setValueAtTime((strong ? .3 : .18) * prefs.click / 100, t); g.gain.exponentialRampToValueAtTime(.001, t + .04); o.connect(g); g.connect(M.bus); o.start(t); o.stop(t + .05); }
function chime() { if (!prefs.sound || phone && (document.hidden || staleAudio)) return; try { ctx(); [0, .18, .36].forEach((d, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + d; o.frequency.value = [660, 880, 1320][i]; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .32); }); } catch (e) {} }

function blips(count, time) {
  for (let i = 0; i < count; i++) {
    const tone = ac.createOscillator(), gain = ac.createGain(), start = time + i * .13;
    tone.frequency.value = 2100;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.28 * prefs.click / 100, start + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .1);
    tone.connect(gain).connect(M.bus);
    tone.start(start);
    tone.stop(start + .11);
  }
}

const prefs = {
  sound: true, click: 75, notes: 80, playNotes: true, accent: true, lead: '3', meter: 4, lefty: false,
  ...readData('settings', {})
};
const M = {mode: null, queue: [], bpm: 50, bus: null, tick: null, frame: null};
const nowSeconds = () => ac ? ac.currentTime : performance.now() / 1000;
function setSettings() {
  store.set('settings', JSON.stringify(prefs));
  $('mute').innerHTML = icon(prefs.sound ? 'sound' : 'mute');
  $('mute').title = prefs.sound ? 'Выключить звук' : 'Включить звук';
  $('mute').setAttribute('aria-label', $('mute').title);
  $('sound').checked = prefs.sound;
  if (M.bus && ac) M.bus.gain.setTargetAtTime(prefs.sound ? 1 : 0, ac.currentTime, .008);
  if ($('frame').src) $('frame').contentWindow.postMessage({
    type:'guitar-settings', sound:prefs.sound, lefty:prefs.lefty, volume:prefs.notes / 100
  }, '*');
}
function openPrefs() {
  $('restart-audio').hidden = !M.mode;
  $('prefs').showModal();
}
$('restart-audio').onclick = () => {
  $('prefs').close();
  // Прямое нажатие позволяет Safari заново разрешить воспроизведение.
  if (M.mode) {
    startClock(M.mode, true);
    M.retry = false;
  } else if (S?.audioBlocked) {
    setRun(true);
  }
};
$('prefs-open').onclick = $('p-settings').onclick = openPrefs;
for (const [id, key] of [['accent','accent'],['lefty','lefty'],['sound','sound'],['o-notes','playNotes'],['lead','lead'],['click-volume','click'],['note-volume','notes']]) {
  const el = $(id);
  if (el.type === 'range') setRange(el, prefs[key]);
  else if (el.type === 'checkbox') el.checked = prefs[key];
  else el.value = prefs[key];
  el.oninput = () => {
    prefs[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
    if (el.type === 'range') setRange(el, el.value);
    setSettings();
    if (key === 'lefty' && S?.exercise && !$('p-live').hidden) showStep(S.index);
  };
}
$('mute').onclick = () => { prefs.sound = !prefs.sound; setSettings(); };
setSettings();
function beats(box, beat = 0) {
  if (box.childElementCount !== prefs.meter) {
    box.replaceChildren(...Array.from({length:prefs.meter}, () => document.createElement('i')));
  }
  [...box.children].forEach((el, i) => el.classList.toggle('on', i === beat % prefs.meter));
}
function stopClock() {
  cancelAnimationFrame(M.frame);
  clearInterval(M.tick);
  M.mode = null;
  M.queue = [];
  if (M.bus) {
    M.bus.gain.setTargetAtTime(0, ac.currentTime, .005);
    const old = M.bus;
    setTimeout(() => old.disconnect(), 50);
    M.bus = null;
  }
  drawMetro();
}
function resetAudio() {
  const previous = ac;
  ac = null;
  unlocked = false;
  if (previous && previous.state !== 'closed') previous.close().catch(() => {});
}
function startClock(mode, retry = false) {
  stopClock();
  if (retry) resetAudio();
  try {
    unlock();
    ctx();
    M.bus = ac.createGain();
    M.bus.gain.value = prefs.sound ? 1 : 0;
    M.bus.connect(ac.destination);
  } catch {
    M.bus = null;
    $('sync-note').textContent = 'Браузер не поддерживает звук. Визуальный метроном доступен.';
  }
  M.mode = mode;
  M.retry = retry;
  M.lastProgress = performance.now();
  M.resumeRequested = false;
  M.next = nowSeconds() + .045;
  M.beat = 0;
  M.index = mode === 'play' ? S.index : 0;
  M.hit = mode === 'play' ? S.hit : 0;
  M.cycle = mode === 'play' ? S.cycle : 0;
  M.lastTime = nowSeconds();
  M.tick = setInterval(schedule, 25);
  schedule();
  pulse();
  drawMetro();
}
// Таймер занятия идёт по системным часам. После сна вкладки часы
// Web Audio могут остановиться даже при состоянии running.
function checkAudioClock(now) {
  if (!M.bus || !ac) return true;
  if (now !== M.lastTime && ac.state === 'running') {
    M.lastProgress = performance.now();
    M.retry = M.resumeRequested = false;
    return true;
  }
  if (document.hidden) return true;
  if (phone && prefs.sound) {
    // Новый контекст без нажатия будет немым: останавливаемся и просим нажать.
    if (performance.now() - M.lastProgress < 2500) return true;
    if (M.mode !== 'metro' && S?.run) { S.audioBlocked = true; setRun(false); }
    dropAudio();
    return false;
  }
  if (ac.state !== 'running' && ac.state !== 'closed' && !M.resumeRequested) {
    M.resumeRequested = true;
    ac.resume().catch(() => {});
  }
  if (ac.state !== 'closed' && performance.now() - M.lastProgress < 900) return true;
  if (!M.retry) {
    // Перестраиваем цепочку с отображаемой ноты, без перехода на следующий удар.
    startClock(M.mode, true);
  } else if (M.mode !== 'metro' && S?.run && prefs.sound) {
    S.audioBlocked = true;
    setRun(false);
  } else {
    // В беззвучном режиме сохраняем движение подсветки по системным часам.
    M.bus.disconnect();
    M.bus = null;
    resetAudio();
    M.queue.length = 0;
    M.next = M.lastTime = nowSeconds();
  }
  return false;
}
function wakeAudio() {
  // На телефоне resume() без нажатия может заклинить звук до закрытия страницы.
  if (phone || document.hidden || !M.mode || !ac || ac.state === 'running') return;
  if (ac.state === 'closed') startClock(M.mode, true);
  else ac.resume().catch(() => {});
}
document.addEventListener('visibilitychange', wakeAudio);
window.addEventListener('pageshow', wakeAudio);
// После блокировки экрана iPhone может оставить аудиоконтекст «рабочим», но немым: из кода
// это не видно. Поэтому при уходе в фон закрываем звук совсем, а новый создаём только
// внутри нажатия, как на свежей странице.
function dropAudio() {
  if (!phone || !ac) return;
  staleAudio = true;
  $('p-reload').hidden = false;
  stopClock();
  resetAudio();
  try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {}
}
document.addEventListener('click', () => {
  heartbeat = Date.now();
  if (!staleAudio) return;
  staleAudio = false;
  if (M.mode) startClock(M.mode, true);
  // Занятие идёт само, например отдых: звук для следующего упражнения разрешает это нажатие.
  else if (S?.run) unlock();
}, true);
// Звук запланирован заранее, разметка меняется только с наступлением доли.
function schedule() {
  if (!M.mode) return;
  const now = nowSeconds();
  if (!checkAudioClock(now)) return;
  if (now < M.lastTime || now - M.lastTime > .35) {
    M.next = now + .02;
    M.queue.length = 0;
  }
  M.lastTime = now;
  const solo = M.mode === 'metro', count = M.mode === 'count';
  const seconds = count ? S.tickLength : 60 / (solo ? metro.bpm : M.bpm);
  while (M.next < now + .12) {
    if (count && M.beat >= S.ticks) break;
    const strong = prefs.accent && M.beat % prefs.meter === 0;
    if (M.bus && (solo || $('o-click').checked)) click(M.next, strong);
    let idx = null;
    const {hit = 0, cycle = 0} = M;
    if (M.mode === 'play') {
      const per = S.exercise.per || 1;
      if (M.beat % per === 0) {
        idx = M.index;
        const plan = S.picks[cycle];
        if (!hit && M.bus && prefs.click && $('o-cue').checked) {
          blips(changeCue(S.exercise, idx, S.begin, S.end), M.next);
        }
        if (M.bus && $('o-notes').checked) playStep(S.exercise.seq[idx], M.next, seconds * per, plan?.[idx]);
        Object.assign(M, pickStep(plan, idx, hit, S.begin, S.end, cycle));
      }
    }
    M.queue.push({at: M.next, beat: M.beat++, idx, hit, cycle});
    M.next += seconds;
  }
}
function pulse() {
  if (!M.mode) return;
  const now = nowSeconds();
  while (M.queue.length && M.queue[0].at <= now) {
    const {beat, idx, hit, cycle} = M.queue.shift();
    beats($(M.mode === 'metro' ? 'beats' : 'p-beats'), beat);
    if (idx != null) showStep(idx, hit, cycle);
  }
  M.frame = requestAnimationFrame(pulse);
}

// Свободный метроном не меняет темп курса.
const metro = {bpm: 50, touched: false, taps: []};
function drawMetro() {
  const on = M.mode === 'metro';
  $('metro-go').innerHTML = on ? icon('pause') + 'Стоп' : icon('play') + 'Старт';
  $('metro-go').setAttribute('aria-label', on ? 'Остановить метроном' : 'Запустить метроном');
  beats($('beats'));
  $('meter').value = prefs.meter;
  tempoDisplay($('t-val'), metro.bpm);
  setRange($('tempo-range'), metro.bpm);
}
function syncTempo() {
  if (!metro.touched && M.mode !== 'metro') metro.bpm = plan().bpm;
  drawMetro();
}
function setMetro(v) {
  metro.bpm = bpmValue(v);
  metro.touched = true;
  tempoDisplay($('t-val'), metro.bpm);
  setRange($('tempo-range'), metro.bpm);
}
$('meter').onchange = e => {
  prefs.meter = +e.target.value;
  setSettings();
  if (M.mode === 'metro') startClock('metro');
  else drawMetro();
};
$('t-val').onchange = e => setMetro(e.target.value);
$('tempo-range').oninput = e => setMetro(e.target.value);
$('t-dn').onclick = () => setMetro(metro.bpm - 1);
$('t-up').onclick = () => setMetro(metro.bpm + 1);
$('metro-go').onclick = () => M.mode === 'metro' ? stopClock() : startClock('metro');
$('tap').onclick = () => {
  const t = performance.now();
  if (t - metro.taps.at(-1) > 2100) metro.taps = [];
  if (t - metro.taps.at(-1) < 150) return;
  metro.taps.push(t);
  if (metro.taps.length > 6) metro.taps.shift();
  if (metro.taps.length > 1) setMetro(60000 * (metro.taps.length - 1) / (t - metro.taps[0]));
  $('tap').classList.add('marked');
  setTimeout(() => $('tap').classList.remove('marked'), 120);
};
