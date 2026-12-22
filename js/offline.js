'use strict';

let offlineState = 'loading';
const localOnly = () => !diaryLive || navigator.onLine === false;
function showAvailability() {
  const status = $('offline-status');
  const offline = navigator.onLine === false;
  const ready = offlineState === 'ready';
  status.hidden = false;
  status.dataset.state = offline ? 'offline' : offlineState;
  status.textContent = offline ? 'Без сети' : ready ? 'Доступно офлайн' :
    offlineState === 'loading' ? 'Готовим офлайн' : 'Только онлайн';
  $('offline-note').textContent = ready ?
    'Тренажёр готов к работе без сети. На iPhone можно добавить его на экран «Домой» и один раз открыть оттуда с интернетом.' :
    offlineState === 'loading' ? 'Сохраняем упражнения на устройстве…' :
    'Не удалось подготовить запуск без сети. Открой сайт по HTTPS с интернетом и обнови страницу.';
}
async function prepareOffline() {
  showAvailability();
  try {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) throw new Error();
    const reg = await navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'});
    const worker = reg.installing;
    if (!reg.active && worker) {
      await new Promise((resolve, reject) => {
        const check = () => {
          if (worker.state === 'redundant') reject();
          if (worker.state === 'activated') resolve();
        };
        worker.addEventListener('statechange', check);
        check();
      });
    }
    await navigator.serviceWorker.ready;
    offlineState = 'ready';
  } catch {
    offlineState = 'unavailable';
  }
  showAvailability();
}

// Храним прибавляемые минуты, без PIN и без старых сумм из таблицы.
function localDrafts() {
  const drafts = readData('drafts', []);
  return Array.isArray(drafts) ? drafts : [];
}
function writeDrafts(drafts) {
  const value = JSON.stringify(drafts);
  store.set('drafts', value);
  if (store.get('drafts') !== value) return false;
  renderDrafts();
  return true;
}
function renderDrafts() {
  const drafts = localDrafts();
  $('drafts').hidden = !drafts.length;
  $('draft-note').textContent = localOnly() ?
    'Занятия сохранены здесь. Когда появится связь, открой запись и перенеси её в дневник.' :
    'Эти занятия не попали в дневник. Проверь день и минуты перед отправкой или удали лишнее.';
  $('draft-list').replaceChildren(...drafts.map(draft => {
    const button = document.createElement('button');
    const total = Object.values(draft.minutes).reduce((a, b) => a+b, 0);
    const label = document.createElement('span'), action = document.createElement('b');
    label.textContent = new Date(draft.date).toLocaleDateString('ru-RU') + ' · ' + total + ' мин' +
      (draft.bpm ? ' · ' + draft.bpm + ' BPM' : '');
    action.textContent = localOnly() ? 'Открыть' : 'В дневник';
    button.append(label, action);
    button.onclick = () => {
      S = null;
      openDone(true, draft);
    };
    return button;
  }));
}
function updateConnection() {
  showAvailability();
  renderDrafts();
  if (S && pl.open && !$('p-done').hidden && !$('d-form').hidden && !S.saving) {
    updateSaveMode();
  }
}
addEventListener('offline', () => {
  diaryLive = false;
  showDiaryOffline();
  renderHero();
  updateConnection();
});
addEventListener('online', () => {
  updateConnection();
  load();
});
addEventListener('storage', event => {
  if (event.key === storagePrefix + 'drafts') renderDrafts();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!S) { archiveStale(); renderHero(); }
  if (!diaryLive && navigator.onLine !== false) load();
});
prepareOffline();
renderDrafts();
