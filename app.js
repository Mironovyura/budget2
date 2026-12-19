// Семейный бюджет: читает опубликованный CSV листа «Приложение» и показывает остатки.
const LS_URL = 'budget_csv_url', LS_DATA = 'budget_data', LS_TIME = 'budget_time', LS_SCRIPT = 'budget_script', LS_TOKEN = 'budget_token';
let currentModel = null;

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

function num(s) {
  s = String(s == null ? '' : s).replace(/[\s\u00a0₽]/g, '').replace(',', '.');
  if (s === '') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

// строки таблицы -> { total, perDay, groups:[{name, now, end, spent, cats:[...]}] }
function buildModel(rows) {
  const model = { total: null, perDay: null, groups: [] };
  const byName = {};
  for (const r of rows.slice(1)) {
    const type = (r[0] || '').trim(), group = (r[1] || '').trim(), name = (r[2] || '').trim();
    if (!type || !name) continue;
    const item = { name, now: num(r[3]), end: num(r[4]), spent: num(r[5]) };
    if (type === 'Итого') model.total = item;
    else if (type === 'В день') model.perDay = item.now;
    else if (type === 'Группа') { const g = Object.assign(item, { cats: [] }); byName[name] = g; model.groups.push(g); }
    else if (type === 'Категория') {
      if (!byName[group]) { const g = { name: group || 'Без группы', now: 0, end: 0, spent: 0, cats: [] }; byName[group] = g; model.groups.push(g); }
      byName[group].cats.push(item);
    }
  }
  return model;
}

const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const money = v => v == null ? '—' : fmt.format(v) + ' ₽';
const cls = v => v != null && v < 0 ? 'neg' : '';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function cols(it) {
  return `<div class="cols">
    <div><div class="l">Сейчас</div><div class="v ${cls(it.now)}">${money(it.now)}</div></div>
    <div><div class="l">До конца мес.</div><div class="v ${cls(it.end)}">${money(it.end)}</div></div>
    <div><div class="l">Потрачено</div><div class="v">${money(it.spent)}</div></div>
  </div>`;
}

function render(model, note) {
  currentModel = model;
  const app = document.getElementById('app');
  const map = {};
  let h = '';
  const over = [];
  model.groups.forEach(g => g.cats.forEach(c => { if (c.now != null && c.now < 0) over.push({ g: g.name, c, sum: -c.now }); }));
  if (model.total) {
    h += `<div class="card hero"><div class="label">Потрачено в этом месяце</div>
      <div class="big">${money(model.total.spent)}</div>
      ${model.perDay != null ? `<div class="label">В день до конца месяца: <b>${money(model.perDay)}</b></div>` : ''}
      ${over.length ? `<div class="over"><div class="overh">Превышено: ${money(over.reduce((a, o) => a + o.sum, 0))}</div>` +
        over.map(o => `<div class="catrow exrow" data-k="${esc('c:' + o.g + '|' + o.c.name)}"><span>${esc(o.c.name)}</span><span class="neg">${money(o.sum)}</span></div>`).join('') + '</div>' : ''}</div>`;
  }
  let opts = '<option value="">Выберите группу или категорию…</option><optgroup label="Группы">';
  model.groups.forEach(g => { const k = 'g:' + g.name; map[k] = { item: g, kind: 'Группа', group: g }; opts += `<option value="${esc(k)}">${esc(g.name)}</option>`; });
  opts += '</optgroup>';
  model.groups.forEach(g => {
    if (!g.cats.length) return;
    opts += `<optgroup label="${esc(g.name)}">`;
    g.cats.forEach(c => { const k = 'c:' + g.name + '|' + c.name; map[k] = { item: c, kind: 'Категория · ' + g.name }; opts += `<option value="${esc(k)}">${esc(c.name)}</option>`; });
    opts += '</optgroup>';
  });
  h += `<div class="card"><select id="pick">${opts}</select></div><div id="detail"></div><div class="status">${note}</div>`;
  app.innerHTML = h;

  const pick = document.getElementById('pick'), detail = document.getElementById('detail');
  function show() {
    const e = map[pick.value];
    localStorage.setItem('budget_sel', pick.value);
    if (!e) { detail.innerHTML = ''; return; }
    const it = e.item;
    let d = `<div class="card"><div class="label">${esc(e.kind)}</div><div class="dname">${esc(it.name)}</div>
      <div class="label">Можно потратить сейчас</div><div class="big ${cls(it.now)}">${money(it.now)}</div>
      <div class="cols2"><div><div class="l">До конца мес.</div><div class="v ${cls(it.end)}">${money(it.end)}</div></div>
      <div><div class="l">Потрачено в этом мес.</div><div class="v">${money(it.spent)}</div></div></div></div>`;
    if (e.group && e.group.cats.length) {
      d += `<div class="card"><div class="label">Категории группы</div>` + e.group.cats.map(c =>
        `<div class="catrow" data-k="${esc('c:' + e.group.name + '|' + c.name)}"><span>${esc(c.name)}</span><span class="${cls(c.now)}">${money(c.now)}</span></div>`).join('') + '</div>';
    }
    detail.innerHTML = d;
    detail.querySelectorAll('.catrow').forEach(el => el.onclick = () => { pick.value = el.dataset.k; show(); window.scrollTo(0, 0); });
  }
  pick.value = map[localStorage.getItem('budget_sel')] ? localStorage.getItem('budget_sel') : '';
  pick.onchange = show;
  app.querySelectorAll('.exrow').forEach(el => el.onclick = () => { pick.value = el.dataset.k; show(); });
  show();
}

function when(ts) {
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const scriptMode = () => !!(localStorage.getItem(LS_SCRIPT) && localStorage.getItem(LS_TOKEN));

async function fetchRows() {
  if (scriptMode()) {
    const u = localStorage.getItem(LS_SCRIPT), t = localStorage.getItem(LS_TOKEN);
    const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(t) + '&t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j.ok) throw new Error(j.error === 'token' ? 'Неверный пароль' : 'Ошибка скрипта');
    return j.rows;
  }
  const url = localStorage.getItem(LS_URL);
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return parseCSV(await r.text());
}

async function load() {
  document.getElementById('add').style.display = scriptMode() ? '' : 'none';
  if (!scriptMode() && !localStorage.getItem(LS_URL)) {
    openSetup(); document.getElementById('app').innerHTML = '<div class="status">Укажите источник данных (⚙)</div>'; return;
  }
  const cached = localStorage.getItem(LS_DATA);
  if (cached) render(buildModel(JSON.parse(cached)), 'Обновление…');
  try {
    const rows = await fetchRows();
    if (!rows.length || rows[0][0] !== 'Тип') throw new Error('Не тот лист: нужен лист «Приложение»');
    localStorage.setItem(LS_DATA, JSON.stringify(rows)); localStorage.setItem(LS_TIME, Date.now());
    render(buildModel(rows), 'Обновлено ' + when(Date.now()));
  } catch (e) {
    if (cached) render(buildModel(JSON.parse(cached)), 'Нет связи, показаны данные от ' + when(+localStorage.getItem(LS_TIME)));
    else document.getElementById('app').innerHTML = `<div class="status err">Не удалось загрузить: ${esc(e.message)}</div>`;
  }
}

const $ = id => document.getElementById(id);
const show_ = (id, on) => $(id).classList[on ? 'add' : 'remove']('show');

function openSetup() {
  $('script').value = localStorage.getItem(LS_SCRIPT) || '';
  $('token').value = localStorage.getItem(LS_TOKEN) || '';
  $('url').value = localStorage.getItem(LS_URL) || '';
  $('seterr').textContent = '';
  show_('setup', true);
}

function openAdd() {
  if (!currentModel) return;
  const last = localStorage.getItem('budget_lastcat') || '';
  let o = '<option value="">Выберите категорию…</option>';
  currentModel.groups.forEach(g => {
    if (!g.cats.length) return;
    o += `<optgroup label="${esc(g.name)}">` + g.cats.map(c => `<option value="${esc(c.name)}"${c.name === last ? ' selected' : ''}>${esc(c.name)}</option>`).join('') + '</optgroup>';
  });
  $('ac').innerHTML = o;
  $('ad').value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $('aa').value = ''; $('am').value = ''; $('adderr').textContent = '';
  show_('addp', true);
  setTimeout(() => $('aa').focus(), 50);
}

async function submitExpense() {
  const category = $('ac').value, date = $('ad').value, amount = parseFloat($('aa').value.replace(',', '.'));
  const err = $('adderr');
  if (!category) { err.textContent = 'Выберите категорию'; return; }
  if (!date) { err.textContent = 'Укажите дату'; return; }
  if (!(amount > 0)) { err.textContent = 'Введите сумму больше нуля'; return; }
  const btn = $('addsave'); btn.disabled = true; err.textContent = 'Отправка…';
  let sentNote = 'Расход добавлен';
  try {
    const r = await fetch(localStorage.getItem(LS_SCRIPT), { method: 'POST',
      body: JSON.stringify({ token: localStorage.getItem(LS_TOKEN), date, category, amount, comment: $('am').value.trim() }) });
    const j = await r.json();
    if (!j.ok) throw new Error({ token: 'Неверный пароль', category: 'Категория не найдена в таблице', amount: 'Неверная сумма', date: 'Неверная дата', full: 'Лист «Расходы» заполнен' }[j.error] || 'Ошибка скрипта');
  } catch (e) {
    if (!(e instanceof TypeError)) { err.textContent = e instanceof SyntaxError ? 'Ответ скрипта не распознан: проверьте доступ «Все» в развёртывании' : e.message; btn.disabled = false; return; }
    sentNote = 'Отправлено, проверьте цифры';   // ответ прочитать не удалось, но запрос ушёл
  }
  localStorage.setItem('budget_lastcat', category);
  btn.disabled = false; show_('addp', false);
  await new Promise(r => setTimeout(r, 1200));
  await load();
  const st = document.querySelector('.status'); if (st) st.textContent = sentNote + ' · ' + st.textContent;
}

if (typeof document !== 'undefined') {
  $('gear').onclick = openSetup;
  $('refresh').onclick = load;
  $('add').onclick = openAdd;
  $('cancel').onclick = () => show_('setup', false);
  $('addcancel').onclick = () => show_('addp', false);
  $('addsave').onclick = submitExpense;
  $('save').onclick = () => {
    const sc = $('script').value.trim(), tk = $('token').value.trim(), v = $('url').value.trim();
    if (sc && !/^https:\/\/script\.google\.com\/.+\/exec/.test(sc)) { $('seterr').textContent = 'Ссылка скрипта должна заканчиваться на /exec'; return; }
    if (sc && !tk) { $('seterr').textContent = 'Введите пароль скрипта'; return; }
    if (!sc && !/^https:\/\/docs\.google\.com\/.+output=csv/.test(v)) { $('seterr').textContent = 'Укажите ссылку скрипта и пароль либо ссылку на CSV'; return; }
    localStorage.setItem(LS_SCRIPT, sc); localStorage.setItem(LS_TOKEN, tk); localStorage.setItem(LS_URL, v);
    localStorage.removeItem(LS_DATA);
    show_('setup', false); load();
  };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  load();
}
if (typeof module !== 'undefined') module.exports = { parseCSV, num, buildModel };
