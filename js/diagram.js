'use strict';

function diagram(ex, act, big, width = 386) {
  const cur0 = ex.seq[act == null ? 0 : act], grp = cur0[4], steps = grp == null ? ex.seq : ex.seq.filter((x) => x[4] === grp);
  const fs = steps.flatMap((x) => x[2] === 'sl' ? [x[1], x[1] + x[3]] : [x[1]]);
  let lo = Math.max(0, Math.min(...fs) - 1), hi = Math.max(...fs);
  if (ex.seq.some((x) => x[2] === 'hm')) hi++;
  if (hi - lo < 4) hi = lo + 4;
  if (ex.win) [lo, hi] = ex.win(cur0);
  const n = hi - lo, W = big ? width : 226, H = big ? 179 : 110, L = big ? 42 : (fs.includes(0) ? 30 : 12), R = ex.dir ? (big ? 24 : 17) : 12, T = big ? 17 : 14, B = big ? 36 : 14, r = big ? 9.6 : 6.1;
  const cw = (W - L - R) / n, sy = (H - T - B) / 5;
  const X = (f, hm) => f === 0 ? L - (big ? 14 : 10) : L + (f - lo - (hm ? 0 : .5)) * cw, Y = (s) => T + (s - 1) * sy;
  let o = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Схема на грифе"><rect width="${W}" height="${H}" fill="#111214"/><rect x="${L}" y="${T - 6}" width="${W - L - R}" height="${H - T - B + 12}" fill="${big ? '#292323' : '#16171a'}"/>`;
  for (let f = lo + 1; f <= hi; f++) {
    const cx = L + (f - lo - .5) * cw, cy = (Y(1) + Y(6)) / 2;
    if (big && [3, 5, 7, 9].includes(f)) o += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#e9e2d0" opacity=".3"/>`;
    if (big && f === 12) o += `<circle cx="${cx}" cy="${Y(2) + sy / 2}" r="3.5" fill="#e9e2d0" opacity=".3"/><circle cx="${cx}" cy="${Y(4) + sy / 2}" r="3.5" fill="#e9e2d0" opacity=".3"/>`;
    o += `<line x1="${L + (f - lo) * cw}" x2="${L + (f - lo) * cw}" y1="${T - 6}" y2="${H - B + 6}" stroke="#646369" stroke-width="2"/>`;
    if (big) o += `<text x="${cx}" y="${H - 9}" text-anchor="middle" font-size="12" fill="#a19d95">${f}</text>`;
  }
  o += `<line x1="${L}" x2="${L}" y1="${T - 6}" y2="${H - B + 6}" stroke="${lo ? '#646369' : '#a09d9e'}" stroke-width="${lo ? 1.5 : 5}"/>`;
  for (let s = 1; s <= 6; s++) {
    o += `<line x1="${big ? 14 : 4}" x2="${W - R}" y1="${Y(s)}" y2="${Y(s)}" stroke="${big ? '#b1a6a4' : '#68696f'}" stroke-width="${1 + s * .22}"/>`;
    if (big) o += `<text x="5" y="${Y(s) + 4}" font-size="12" fill="#a19d95" text-anchor="middle">${s}</text>`;
  }
  const gh = ex.ghostFn ? ex.ghostFn(cur0) : ex.ghost;
  if (gh) gh.forEach(([gs, gf]) => { o += `<circle cx="${X(gf)}" cy="${Y(gs)}" r="${r}" fill="#b8a497" opacity=".27"/>`; });
  const seen = new Map();
  steps.forEach((st, i) => { const k = st[0] + '-' + st[1]; if (!seen.has(k)) seen.set(k, st); if (st[2] === 'sl') { const k2 = st[0] + '-' + (st[1] + st[3]); if (!seen.has(k2)) seen.set(k2, [st[0], st[1] + st[3], 'sl', 0]); } });
  const a = act == null ? null : ex.seq[act], ak = a && a[0] + '-' + a[1];
  let top = '';
  if (big && ex.hold) {
    const [s, f] = ex.hold;
    const x = X(f), y = Y(s);
    top += `<g class="held-note"><title>Держи ${s}-ю струну на ${f}-м ладу</title>
      <rect x="${x-16}" y="${y-16}" width="32" height="32" rx="7" stroke="#78d8b5" stroke-width="2" fill="none"/></g>`;
  }
  seen.forEach((st, k) => {
    const on = k === ak, x = X(st[1], st[2] === 'hm'), y = Y(st[0]), fill = on ? '#ff793e' : st[2] === 'root' ? '#78d8b5' : big ? '#faf1dd' : '#ff9258', tx = '#161314';
    let d = st[2] === 'hm' ? `<rect x="${x - r * .8}" y="${y - r * .8}" width="${r * 1.6}" height="${r * 1.6}" transform="rotate(45 ${x} ${y})" fill="${fill}"/>` : `<circle cx="${x}" cy="${y}" r="${on ? r + 1.5 : r}" fill="${fill}" ${st[2] === 'ref' && !on ? 'fill-opacity=".45"' : ''}/>`;
    const lab = st[5] != null ? st[5] : ex.fing && st[1] > 0 ? st[1] - ex.fing + 1 : st[1] === 0 ? 'о' : '';
    if (big && lab !== '') d += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${tx}">${lab}</text>`;
    if (on) top += `<circle cx="${x}" cy="${y}" r="${r+4}" stroke="#ff793e" fill="none"/>` + d; else o += d;
  });
  if (a && a[2] === 'sl') { const x1 = X(a[1]), x2 = X(a[1] + a[3]), y = Y(a[0]) - r - 5; top += `<path d="M${x1} ${y}L${x2} ${y}M${x2} ${y}l${a[3] > 0 ? -6 : 6} -4m${a[3] > 0 ? 6 : -6} 4l${a[3] > 0 ? -6 : 6} 4" stroke="#fff" stroke-width="2" fill="none"/>`; }
  if (a && (a[2] === 'b1' || a[2] === 'b2')) { const x = X(a[1]) + r + 4, y = Y(a[0]); top += `<path d="M${x} ${y}q10 0 10 -${a[2] === 'b1' ? 12 : 20}m0 0l-4 6m4 -6l4 6" stroke="#fff" stroke-width="2" fill="none"/>`; }
  if (ex.dir) { const up = ex.dir(cur0) > 0, ax = W - R / 2, y1 = up ? Y(6) : Y(1), y2 = up ? Y(1) : Y(6), h = up ? 7 : -7; top += `<path d="M${ax} ${y1}L${ax} ${y2}M${ax - 5} ${y2 + h}L${ax} ${y2}L${ax + 5} ${y2 + h}" stroke="#f0e6cf" stroke-width="${big ? 2.5 : 2}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; }
  const svg = o + top + '</svg>';
  if (!big || !prefs.lefty) return svg;
  // Отразить расположение ладов, сохраняя направление текста.
  return svg.replace('><rect', `><g transform="translate(${W} 0) scale(-1 1)"><rect`)
    .replace(/<text x="([\d.]+)"/g, (_, x) => `<text x="${x}" transform="translate(${2*x} 0) scale(-1 1)"`)
    .replace('</svg>', '</g></svg>');
}

// Табы получают порядок, струны, лады и приёмы из той же последовательности, что и аудио.
function drawNotation(ex, index) {
  const box = $('p-diag');
  const tab = $('use-tab').getAttribute('aria-pressed') === 'true';
  box.classList.toggle('tablature',tab);
  if (!tab) {
    box.innerHTML = diagram(ex,index,true,neckWidth);
    return;
  }
  const marks = {root:'●', h:'H', p:'P', b1:'½↑', b2:'1↑', v:'~', d:'↓', u:'↑', mid:'m', T:'p', i:'i', m:'m', a:'a', hm:'◇', ref:'◎'};
  const width = Math.min(S.end - S.begin + 1,8);
  const start = S.begin + Math.floor((index - S.begin)/width) * width;
  const steps = ex.seq.slice(start,Math.min(start + width,S.end + 1));
  const labels = ['e','B','G','D','A','E'].map((n,i) => `<span style="grid-row:${i+1}">${n}</span>`).join('');
  const columns = steps.map(([string,fret,tag,delta], i) => {
    const number = start+i;
    const pick = S.picks[S.cycle]?.[number];
    const stroke = !pick ? '' : !pick.hits ? '·' : (pick.dir > 0 ? '↑' : '↓') + (pick.hits > 1 ? pick.hits : '');
    const mark = pick && rightHand(ex) ? '' : tag === 'sl' ? (delta>0?'↗':'↘') + (fret+delta) : marks[tag] || '';
    const hand = !pick ? '' : !pick.hits ? ', легато' : ', медиатор ' + (pick.dir > 0 ? 'вверх' : 'вниз') + ', ударов ' + pick.hits;
    return `<button class="tab-col" data-step="${number}" ${S.course ? 'disabled' : ''}
      aria-label="Шаг ${number+1}, струна ${string}, лад ${fret}${hand}" aria-current="${number === index}">
      <span class="tab-mark">${stroke}${mark}</span><b style="grid-row:${string}">${fret}</b><small>${number+1}</small>
    </button>`;
  });
  box.innerHTML = `<div class="tab-labels">${labels}</div>` + columns.join('');
}

// Сохраняем круглые обозначения пальцев и расширяем сами лады.
let neckWidth = 386;
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(([entry]) => {
    const {width, height} = entry.contentRect;
    if (!height || !S?.exercise || $('p-live').hidden || $('p-diag').classList.contains('tablature')) return;
    const next = Math.max(386, Math.round(179 * width / height));
    if (next !== neckWidth) {
      neckWidth = next;
      drawNotation(S.exercise, S.index);
    }
  }).observe($('p-diag'));
}
