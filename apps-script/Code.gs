/**
 * Запись занятия с сайта «Дневник гитариста» в лист «Табличка».
 * Вставь в таблицу: Расширения → Apps Script, замени PIN ниже на свой,
 * затем Развернуть → Новое развёртывание → Веб-приложение,
 * «Запуск от имени: я», «Доступ: все».
 */
const PIN = 'ЗАДАЙ_PIN';
const SHEET = 'Табличка';

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (String(req.pin || '') !== PIN) return reply({ok: false, error: 'Неверный PIN'});
    lock.waitLock(10000);
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
    if (!sh) return reply({ok: false, error: 'Нет листа «' + SHEET + '»'});
    const v = sh.getDataRange().getDisplayValues();
    const b = (r) => String((v[r] || [])[1] || '').trim();
    const num = (s) => { const m = String(s).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };

    let t = 0, dateRow = -1;
    for (let i = 0; i < v.length; i++) {
      if (b(i) === 'Дата' && ++t === Number(req.table)) { dateRow = i; break; }
    }
    if (dateRow < 0) return reply({ok: false, error: 'Нет таблицы ' + req.table});
    let col = -1;
    for (let c = 2; c < v[dateRow].length; c++) if (num(v[dateRow][c]) === Number(req.day)) { col = c; break; }
    if (col < 0 && req.create) {
      const day = Number(req.day);
      if (!(day >= 1 && day <= 31)) return reply({ok: false, error: 'Неверное число месяца'});
      for (let c = 2; c < sh.getMaxColumns(); c++) if (String(v[dateRow][c] || '').trim() === '') { col = c; break; }
      if (col < 0) return reply({ok: false, error: 'В таблице ' + req.table + ' нет свободного столбца'});
      sh.getRange(dateRow + 1, col + 1).setValue(day);
    }
    if (col < 0) return reply({ok: false, error: 'В таблице ' + req.table + ' нет дня ' + req.day});

    const bpmRow = b(dateRow + 1) === 'BPM' ? dateRow + 1 : -1;
    const rows = {};
    for (let j = bpmRow >= 0 ? bpmRow + 1 : dateRow + 1; j < v.length && b(j) && b(j) !== 'Дата' && b(j) !== 'Задание'; j++) rows[b(j)] = j;

    let written = 0;
    const put = (row, val) => {
      const n = Number(val);
      if (!isFinite(n) || n < 0 || n > 1000) return;
      sh.getRange(row + 1, col + 1).setValue(n === 0 ? '' : n);
      written++;
    };
    if (req.bpm != null && bpmRow >= 0) put(bpmRow, req.bpm);
    const minutes = req.minutes || {};
    for (const name in minutes) if (rows[name] != null) put(rows[name], minutes[name]);
    return reply({ok: true, written});
  } catch (err) {
    return reply({ok: false, error: String(err && err.message || err)});
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
