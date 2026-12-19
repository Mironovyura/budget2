// Скрипт для Google Таблицы: принимает расходы из приложения и отдаёт данные листа «Приложение».
// Вставьте в Расширения → Apps Script, задайте свой пароль ниже и разверните как веб-приложение.
const TOKEN = 'ПРИДУМАЙТЕ_ПАРОЛЬ';   // тот же пароль потом вводится в приложении

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Чтение: приложение запрашивает таблицу листа «Приложение»
function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== TOKEN) return out_({ ok: false, error: 'token' });
  const sh = SpreadsheetApp.getActive().getSheetByName('Приложение');
  const rows = sh.getRange(1, 1, sh.getLastRow(), 6).getValues();
  return out_({ ok: true, rows: rows });
}

// Запись: приложение присылает расход, он добавляется на лист «Расходы»
function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'json' }); }
  if (d.token !== TOKEN) return out_({ ok: false, error: 'token' });
  const amount = Number(d.amount);
  if (!(amount > 0)) return out_({ ok: false, error: 'amount' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date))) return out_({ ok: false, error: 'date' });
  const ss = SpreadsheetApp.getActive();
  const cats = ss.getSheetByName('Настройки').getRange('F5:F60').getValues().map(r => r[0]).filter(String);
  if (cats.indexOf(d.category) < 0) return out_({ ok: false, error: 'category' });
  const date = Utilities.parseDate(d.date, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = ss.getSheetByName('Расходы');
    const col = sh.getRange('A2:A2000').getValues();
    let i = 0;
    while (i < col.length && col[i][0] !== '') i++;
    if (i >= col.length) return out_({ ok: false, error: 'full' });
    sh.getRange(i + 2, 1, 1, 4).setValues([[date, d.category, amount, String(d.comment || '').slice(0, 200)]]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return out_({ ok: true });
}
