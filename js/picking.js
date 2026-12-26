'use strict';

function pickingTips(ex, legato) {
  const tips = [
    'При движении от 6-й струны к 1-й веди медиатор вниз (↓ Downstroke). На обратном пути бей вверх (↑ Upstroke).',
    'В режиме «Авто» играй по одному удару на струну, затем по два, три и четыре. После четырёх начни снова с одного.',
    'Стрелка в табах означает удар. Точка означает легато. Если ударов больше, чем нот, повтори ноту по счёту на экране.'
  ];
  if (!legato) {
    tips.splice(1, 2, 'Играй каждую ноту медиатором. Число ударов выбирай под грифом. В режиме «Авто» оно растёт от одного до четырёх на каждую ноту.');
  }
  if (ex.n === 2 && legato) tips.push('При смене позиции на той же струне продолжай счёт. Пройди все шесть струн перед сменой числа ударов.');
  if (ex.n === 4) tips.push('Число ударов меняется после десяти повторов фигуры на паре струн.');
  if (ex.n >= 5 && ex.n <= 10 && ex.n !== 9) {
    tips.push('На одной струне чередуй направления по проходам. Первый проход — вниз, второй — вверх.');
  }
  if (rightHand(ex)) return [...tips, 'Здесь отрабатывай рисунок струн медиатором. Для исходной партии правой руки выбери «Как в уроке».'];
  const original = ex.n === 1 || ex.n === 3 ? ex.tips.slice(0, -1) :
    ex.n === 6 ? ['Заранее прижми обе ноты. Верхнюю ноту бери по подсказке, нижнюю извлекай сдёргиванием.', ...ex.tips.slice(1)] : ex.tips;
  return [...tips, ...original];
}

// Один проход включает разворот. В хроматике на одной струне проходим
// все струны, а в фигурах отрабатываем десять повторов на паре струн.
function pickPass(ex, i) {
  if (ex.n === 4) return Math.floor(i / 40);
  if ([1, 3, 17].includes(ex.n)) return ex.seq[i][7] - 1;
  return 0;
}

// Знак соответствует изменению номера струны. С 6-й к 1-й — вниз (−1), обратно — вверх (+1).
function pickDirection(ex, i, pass) {
  const st = ex.seq[i];
  // В крайних точках обе половины прохода начинаются на одной струне.
  if (ex.dir) return -ex.dir(st);
  if (ex.n === 1) return i % 48 < 24 ? -1 : 1;
  if (ex.n === 11) return i < 6 ? -1 : 1;
  if (ex.n === 17) return i % 6 < 3 ? -1 : 1;
  if (ex.n === 2 && ex.seq[0][0] !== ex.seq.at(-1)[0]) return -1;
  const string = st[0];
  // Направление задаёт переход на текущую струну. Для начальной
  // струны берём первый переход вперёд.
  for (let j = i - 1; j >= 0; j--) {
    if (ex.seq[j][0] !== string) return Math.sign(string - ex.seq[j][0]);
  }
  for (let j = i + 1; j < ex.seq.length; j++) {
    if (ex.seq[j][0] !== string) return Math.sign(ex.seq[j][0] - string);
  }
  return pass % 2 ? 1 : -1;
}

function pickGroupStart(ex, i) {
  const st = ex.seq[i], prev = ex.seq[i - 1];
  if (!prev || prev[0] !== st[0]) return true;
  switch (ex.n) {
    case 1: return i % 4 === 0;
    case 3: return prev[2] !== st[2];
    case 4: return pickPass(ex, i) !== pickPass(ex, i - 1);
    case 11: return true;
    case 16: return prev[6] !== st[6];
    case 17: return true;
    default: return false;
  }
}

// Сохраняем номера шагов левой руки. На каждом шаге возможны легато,
// один удар или несколько ударов подряд в темпе метронома.
function pickingPlan(ex, begin, end, mode, cycle, legato = false) {
  if (mode === 'original') return null;
  const notes = [];
  const firstPass = pickPass(ex, begin);
  const passes = pickPass(ex, end) - firstPass + 1;
  for (let i = begin; i <= end;) {
    let after = i + 1;
    while (after <= end && !pickGroupStart(ex, after)) after++;
    const pass = cycle * passes + pickPass(ex, i) - firstPass;
    const level = mode === 'auto' ? 1 + pass % 4 : mode === 'low' ? 1 + pass % 2 : mode === 'high' ? 3 + pass % 2 : Number(mode);
    const dir = pickDirection(ex, i, pass);
    if (!legato && !ex.legatoRequired) {
      for (let j = i; j < after; j++) notes[j] = {dir, level, done:0, hits:level};
      i = after;
      continue;
    }
    // Hammer-on и pull-off всегда звучат за счёт левой руки, даже
    // когда повтор фрагмента начинается со второй ноты пары.
    const canPick = st => st[2] !== 'h' && st[2] !== 'p';
    const span = ex.seq.slice(i, after).filter(canPick).length;
    let done = 0, available = 0;
    for (let j = i; j < after; j++) {
      if (canPick(ex.seq[j])) available++;
      const through = span ? Math.ceil(available * level / span) : 0;
      notes[j] = {dir, level, done, hits:through - done};
      done = through;
    }
    i = after;
  }
  return notes;
}

function pickStep(plan, index, hit, begin, end, cycle) {
  if (hit + 1 < plan?.[index].hits) return {index, hit:hit + 1, cycle};
  if (index === end) return {index:begin, hit:0, cycle:(cycle + 1) % 4};
  return {index:index + 1, hit:0, cycle};
}
