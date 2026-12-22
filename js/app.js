'use strict';

const stars = new Set(readData('favorites', []));
function renderGrid() {
  const only = $('only-stars').getAttribute('aria-pressed') === 'true';
  const query = $('find').value.trim().toLowerCase();
  const list = EX.filter(e => (!only || stars.has(e.n)) &&
    [e.t, e.k, e.g, e.n, ...(e.vars || []).map(v => v.name)].join(' ').toLowerCase().includes(query));
  $('no-results').hidden = !!list.length;
  $('no-results').textContent = only && !stars.size ? 'Отметь упражнения звёздочкой, чтобы собрать избранное.' : 'Ничего не найдено. Попробуй другое название.';
  $('exgrid').replaceChildren(...list.map(e => {
    const card = document.createElement('article');
    card.className = 'excard card';
    const mins = last?.ex[e.n-1]?.minutes;
    card.innerHTML = `<button class="exercise">
      <span class="index">${padded(e.n)}</span>
      <b>${e.t}</b>
      <span class="diag">${diagram(e, null, false)}</span>
      <span class="mut">${e.g}</span>
      <span class="ft">${mins ? mins + ' мин в дневнике' : e.k}<span class="play">${icon('play')}</span></span>
    </button>
    <button class="tool star" aria-label="Избранное · ${e.t}" aria-pressed="${stars.has(e.n)}">${icon('star')}</button>`;
    card.querySelector('.exercise').onclick = () => startSolo(slot(e.n));
    card.querySelector('.star').onclick = ev => {
      stars.has(e.n) ? stars.delete(e.n) : stars.add(e.n);
      store.set('favorites', JSON.stringify([...stars]));
      if (only) renderGrid();
      else ev.currentTarget.setAttribute('aria-pressed',stars.has(e.n));
    };
    return card;
  }));
}
$('find').oninput = renderGrid;
$('only-stars').onclick = e => {
  const b = e.currentTarget;
  b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  renderGrid();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('[data-retry]').forEach(b => b.onclick = load);
const VIEWS = ['today', 'technique', 'progress', 'fretboard', 'course'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today';
  if (M.mode === 'metro' && v !== 'today') stopClock();
  VIEWS.forEach(id => { $(id).hidden = id !== v; });
  document.querySelectorAll('.nav a').forEach(a => {
    if (a.hash === '#' + v) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  const fr = $('frame');
  if (v === 'fretboard' && !fr.src) {
    fr.onload = setSettings;
    fr.src = 'trainer.html';
  }
  if (fr.src) fr.contentWindow.postMessage({type:'guitar-active', active:v === 'fretboard'}, '*');
  if (v === 'progress') renderCharts();
  if (v === 'today') renderHero();
  scrollTo(0,0);
}
addEventListener('message', e => {
  if (e.source === $('frame').contentWindow && e.data?.type === 'guitar-height' && Number.isFinite(e.data.height)) {
    $('frame').style.height = clamp(e.data.height, 500, 15000) + 'px';
  }
});
addEventListener('hashchange',route);
let rt;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => { if (!$('progress').hidden) renderCharts(); }, 120);
});
renderPlan();
renderGrid();
if (last) renderProgress();
renderRem();
route();
load();
