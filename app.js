// Семейный бюджет: читает опубликованный CSV листа «Приложение» и показывает остатки.
const LS_URL = 'budget_csv_url', LS_DATA = 'budget_data', LS_TIME = 'budget_time';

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

const opened = new Set(JSON.parse(localStorage.getItem('budget_open') || '[]'));

function render(model, note) {
  const app = document.getElementById('app');
  let h = '';
  if (model.total) {
    h += `<div class="card hero"><div class="label">Можно потратить сейчас</div>
      <div class="big ${cls(model.total.now)}">${money(model.total.now)}</div>${cols(model.total)}
      ${model.perDay != null ? `<div class="label" style="margin-top:8px">В день до конца месяца: <b>${money(model.perDay)}</b></div>` : ''}</div>`;
  }
  model.groups.forEach((g, i) => {
    h += `<div class="card group ${opened.has(g.name) ? 'open' : ''}" data-g="${esc(g.name)}">
      <div class="ghead"><div class="gname"><span>${esc(g.name)}</span><span class="arrow">›</span></div>${cols(g)}</div>
      <div class="cats">${g.cats.map(c => `<div class="cat"><div class="cname">${esc(c.name)}</div>${cols(c)}</div>`).join('')}</div></div>`;
  });
  h += `<div class="status">${note}</div>`;
  app.innerHTML = h;
  app.querySelectorAll('.group').forEach(el => el.querySelector('.ghead').addEventListener('click', () => {
    el.classList.toggle('open');
    const n = el.dataset.g;
    el.classList.contains('open') ? opened.add(n) : opened.delete(n);
    localStorage.setItem('budget_open', JSON.stringify([...opened]));
  }));
}

function when(ts) {
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function load() {
  const url = localStorage.getItem(LS_URL);
  if (!url) { openSetup(); document.getElementById('app').innerHTML = '<div class="status">Укажите источник данных (⚙)</div>'; return; }
  const cached = localStorage.getItem(LS_DATA);
  if (cached) render(buildModel(JSON.parse(cached)), 'Обновление…');
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = parseCSV(await r.text());
    if (!rows.length || rows[0][0] !== 'Тип') throw new Error('Не тот лист: нужен лист «Приложение»');
    localStorage.setItem(LS_DATA, JSON.stringify(rows)); localStorage.setItem(LS_TIME, Date.now());
    render(buildModel(rows), 'Обновлено ' + when(Date.now()));
  } catch (e) {
    if (cached) render(buildModel(JSON.parse(cached)), 'Нет связи, показаны данные от ' + when(+localStorage.getItem(LS_TIME)));
    else document.getElementById('app').innerHTML = `<div class="status err">Не удалось загрузить: ${esc(e.message)}</div>`;
  }
}

function openSetup() {
  document.getElementById('url').value = localStorage.getItem(LS_URL) || '';
  document.getElementById('seterr').textContent = '';
  document.getElementById('setup').classList.add('show');
}

if (typeof document !== 'undefined') {
  document.getElementById('gear').onclick = openSetup;
  document.getElementById('refresh').onclick = load;
  document.getElementById('cancel').onclick = () => document.getElementById('setup').classList.remove('show');
  document.getElementById('save').onclick = () => {
    const v = document.getElementById('url').value.trim();
    if (!/^https:\/\/docs\.google\.com\/.+output=csv/.test(v)) { document.getElementById('seterr').textContent = 'Нужна ссылка на опубликованный CSV (в конце output=csv)'; return; }
    localStorage.setItem(LS_URL, v); localStorage.removeItem(LS_DATA);
    document.getElementById('setup').classList.remove('show'); load();
  };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  load();
}
if (typeof module !== 'undefined') module.exports = { parseCSV, num, buildModel };
