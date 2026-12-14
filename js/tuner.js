'use strict';

// Нормированная разность YIN. Первый глубокий минимум задаёт период основной частоты.
function detectPitch(samples, rate) {
  const max = Math.min(Math.ceil(rate / 65), Math.floor(samples.length / 2));
  const size = samples.length - max;
  let power = 0;
  for (let j=0; j<size; j++) power += samples[j] ** 2;
  if (power / size < .000025) return null;
  const diff = new Float32Array(max+1);
  let sum = 0;
  for (let lag=1; lag<=max; lag++) {
    let d = 0;
    for (let j=0; j<size; j++) d += (samples[j] - samples[j+lag]) ** 2;
    sum += d;
    diff[lag] = sum ? d * lag / sum : 1;
    if (lag <= rate/430 || diff[lag-1] >= .14 || diff[lag] < diff[lag-1]) continue;
    const a = diff[lag-2], b = diff[lag-1], c = diff[lag];
    const offset = .5 * (a-c) / (a+c-2*b || 1);
    return rate / (lag - 1 + offset);
  }
  return null;
}

{
  const dialog = $('tuner');
  const strings = [6,5,4,3,2,1].map((n,i) => ({
    n, label:['E2','A2','D3','G3','B3','E4'][i], hz:440 * 2 ** ((OPEN[n]-69)/12)
  }));
  let stream, input, timer, tone, generation = 0;
  const hint = 'Нажми на струну, чтобы услышать эталонную ноту.';
  const cents = (hz,s) => 1200 * Math.log2(hz/s.hz);
  function display(s, hz = null) {
    const c = hz ? Math.round(cents(hz,s)) : 0;
    $('pitch-name').textContent = s.label;
    $('pitch-hz').textContent = fmt(Number((hz || s.hz).toFixed(1))) + ' Гц';
    $('needle').style.left = clamp(50+c,0,100) + '%';
    $('needle').hidden = !hz;
    $('pitch').classList.toggle('tuned', !!hz && Math.abs(c) <= 4);
    for (const b of $('strings').children) b.setAttribute('aria-pressed', +b.dataset.n === s.n);
    if (hz) $('pitch-hint').textContent = Math.abs(c) <= 4
      ? s.n + '-я струна в строю'
      : (c > 0 ? 'Ослабь' : 'Подтяни') + ' ' + s.n + '-ю струну · ' + (c > 0 ? '+' : '−') + Math.abs(c) + ' ц.';
  }
  function stop() {
    generation++;
    clearInterval(timer);
    input?.disconnect();
    stream?.getTracks().forEach(t => t.stop());
    stream = input = null;
    tone?.stop();
    tone = null;
    $('listen').disabled = false;
    $('listen').textContent = 'Включить микрофон';
    $('needle').hidden = true;
    $('pitch').classList.remove('tuned');
    $('pitch-hint').textContent = hint;
  }
  for (const s of strings) {
    const b = document.createElement('button');
    b.dataset.n = s.n;
    b.innerHTML = `<small>${s.n}</small>${s.label}`;
    b.setAttribute('aria-label', 'Эталон · ' + s.n + '-я струна ' + s.label);
    b.onclick = () => {
      stop();
      display(s);
      if (!prefs.sound || !prefs.notes) {
        $('pitch-hint').textContent = 'Включи звук и громкость гитары в настройках.';
        return;
      }
      unlock();
      const audio = ctx(), t = audio.currentTime, gain = audio.createGain();
      tone = audio.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = s.hz;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.25 * prefs.notes/100,t+.014);
      gain.gain.exponentialRampToValueAtTime(.001,t+2.4);
      tone.connect(gain).connect(audio.destination);
      tone.start(t);
      tone.stop(t+2.5);
    };
    $('strings').append(b);
  }
  $('tuner-open').onclick = () => {
    stopClock();
    display(strings[0]);
    dialog.showModal();
  };
  dialog.addEventListener('close',stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) stop(); });
  $('listen').onclick = async () => {
    const listening = !!stream;
    stop();
    if (listening) { display(strings[0]); return; }
    const request = generation;
    $('listen').disabled = true;
    $('pitch-hint').textContent = 'Ожидаю доступ к микрофону…';
    try {
      const audio = ctx();
      const media = await navigator.mediaDevices.getUserMedia({audio:{
        echoCancellation:false, noiseSuppression:false, autoGainControl:false
      }});
      if (!dialog.open || request !== generation) {
        media.getTracks().forEach(t => t.stop());
        return;
      }
      stream = media;
      input = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      analyser.fftSize = audio.sampleRate > 60000 ? 8192 : 4096;
      input.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      $('listen').disabled = false;
      $('listen').textContent = 'Отключить микрофон';
      let lost = 5;
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const hz = detectPitch(samples,audio.sampleRate);
        if (!hz) {
          if (++lost >= 5) {
            $('pitch-hint').textContent = 'Сыграй одну открытую струну.';
            $('pitch-name').textContent = '—';
            $('pitch-hz').textContent = '';
            $('needle').hidden = true;
            $('pitch').classList.remove('tuned');
            for (const b of $('strings').children) b.setAttribute('aria-pressed',false);
          }
          return;
        }
        lost = 0;
        const closest = strings.reduce((a,b) => Math.abs(cents(hz,a)) <= Math.abs(cents(hz,b)) ? a : b);
        display(closest,hz);
      },90);
    } catch {
      if (request !== generation) return;
      stop();
      $('pitch-hint').textContent = 'Микрофон недоступен. Проверь разрешение или настрой гитару на слух.';
    }
  };
}
