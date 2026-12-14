'use strict';
// Store list. Colours: no purple, teal or brown.
const STORES = [
  { id: 'superstore', name: 'Superstore', color: '#ffc72c', dark: true,
    url: q => `https://www.realcanadiansuperstore.ca/en/search?search-bar=${encodeURIComponent(q)}` },
  { id: 'nofrills', name: 'No Frills', color: '#ff8a00', dark: true,
    url: q => `https://www.nofrills.ca/en/search?search-bar=${encodeURIComponent(q)}` },
  { id: 'loblaws', name: 'Loblaws City Market', color: '#ff4f8b',
    url: q => `https://www.loblaws.ca/en/search?search-bar=${encodeURIComponent(q)}` },
  { id: 'tnt', name: 'T&T', color: '#14a44d',
    url: q => `https://www.tntsupermarket.com/eng/search.html?query=${encodeURIComponent(q)}` },
  { id: 'walmart', name: 'Walmart', color: '#0071dc',
    url: q => `https://www.walmart.ca/en/search?q=${encodeURIComponent(q)}` },
  { id: 'saveon', name: 'Save-On-Foods', color: '#e21c2a',
    url: q => `https://www.saveonfoods.com/sm/pickup/rsid/1982/results?q=${encodeURIComponent(q)}` },
];
const byId = Object.fromEntries(STORES.map(s => [s.id, s]));
const STALE_MS = 3 * 60 * 60 * 1000;
const KEY = 'vgc-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function load() {
  try { return Object.assign({ active: null, searches: {}, off: [], auto: true, order: [] }, JSON.parse(localStorage.getItem(KEY))); }
  catch { return { active: null, searches: {}, off: [], auto: true, order: [] }; }
}
let st = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(st));
const norm = s => s.trim().replace(/\s+/g, ' ');
const keyOf = q => norm(q).toLowerCase();
const enabled = () => STORES.filter(s => !st.off.includes(s.id));

// ---------- size and unit price ----------
function parseSize(s) {
  s = (s || '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const conv = (n, u) => ({ kg: [n * 1000, 'g'], g: [n, 'g'], mg: [n / 1000, 'g'], l: [n * 1000, 'mL'], ml: [n, 'mL'],
    lb: [n * 453.6, 'g'], lbs: [n * 453.6, 'g'], oz: [n * 28.35, 'g'] }[u]);
  let m = /(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|mg|ml|l|lb|lbs|oz)\b/.exec(s);
  if (m) return conv(+m[1] * +m[2], m[3]);
  m = /(\d+(?:\.\d+)?)\s*(kg|g|mg|ml|l|lb|lbs|oz)\b/.exec(s);
  return m ? conv(+m[1], m[2]) : null;
}
function parseUnitText(t) {
  t = (t || '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const m = /\$?\s?(\d+(?:\.\d+)?)\s*(¢)?\s*\/\s*(100\s*g|100\s*ml|1?\s*kg|1?\s*l\b|lb)/.exec(t);
  if (!m) return null;
  let v = +m[1]; if (m[2]) v /= 100;
  const per = m[3].replace(/\s/g, '');
  if (per === '100g') return [v, 'g'];
  if (per === '100ml') return [v, 'mL'];
  if (per === 'kg' || per === '1kg') return [v / 10, 'g'];
  if (per === 'l' || per === '1l') return [v / 10, 'mL'];
  if (per === 'lb') return [v / 4.536, 'g'];
  return null;
}
function unitPrice(it) {
  const sz = parseSize(it.size) || parseSize(it.name);
  if (sz && sz[0] > 0) return { v: it.price / sz[0] * 100, u: sz[1] };
  const t = parseUnitText(it.unit);
  return t ? { v: t[0], u: t[1] } : null;
}
// Does a product name match the search words? (ignores spaces, dashes, dots)
function relevant(name, q) {
  const flat = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '');
  const n = flat(name).replace(/ /g, '');
  return flat(q).split(' ').filter(w => w.length > 1).every(w => n.includes(w) || n.includes(w.replace(/s$/, '')));
}

// ---------- receiving prices from the bookmark ----------
function receive() {
  const m = /#add=(.+)$/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  let p;
  try { p = JSON.parse(decodeURIComponent(m[1])); } catch { return { err: 'Could not read the grabbed prices. Please try again.' }; }
  if (!p || !byId[p.s] || !Array.isArray(p.items)) return { err: 'That did not look like grabbed prices.' };
  if (!st.active) return { err: 'Start a search on this page first, then grab prices.' };
  const k = keyOf(st.active);
  const items = p.items.slice(0, 30).map(i => ({
    name: String(i.name || '').slice(0, 140), size: String(i.size || '').slice(0, 40), unit: String(i.unit || '').slice(0, 60),
    price: +i.price || 0, was: i.was ? +i.was : null })).filter(i => i.price > 0 && i.name);
  st.searches[k].stores[p.s] = { t: Date.now(), items };
  save();
  return { store: p.s, n: items.length };
}

// ---------- flow ----------
function startSearch(q) {
  q = norm(q); if (!q) return;
  const k = keyOf(q);
  st.searches[k] = st.searches[k] || { q, created: Date.now(), stores: {} };
  st.active = q;
  st.order = [k, ...st.order.filter(x => x !== k)].slice(0, 12);
  save(); render();
}
function nextStore() {
  if (!st.active) return null;
  const got = st.searches[keyOf(st.active)].stores;
  return enabled().find(s => !got[s.id] || Date.now() - got[s.id].t > STALE_MS) || null;
}
function go(storeId) { location.href = byId[storeId].url(st.active); }

let timer = null;
function showBanner(html, cls) { const b = $('#banner'); b.className = 'card banner ' + (cls || ''); b.innerHTML = html; b.hidden = false; }

// ---------- rendering ----------
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const $$ = n => '$' + n.toFixed(2);
const chip = s => `<span class="chip ${s.dark ? 'dark' : ''}" style="background:${s.color}">${esc(s.name)}</span>`;

function itemRow(it, s, isWin, q) {
  const up = it.up;
  return `<div class="item ${isWin ? 'win' : ''}">
    <div class="n">${isWin ? '🏆 ' : ''}${esc(it.name)}</div>
    <div class="p">${$$(it.price)}</div>
    <div class="meta">${it.was ? `<span class="sale">SALE</span><span class="was">${$$(it.was)}</span> ` : ''}${esc(it.size)}</div>
    <div class="u">${up ? `${$$(up.v)}<span class="muted">/100 ${up.u}</span>` : '<span class="muted">size?</span>'}</div>
  </div>`;
}

function render() {
  $('#storeToggles').innerHTML = STORES.map(s => `<label class="check"><input type="checkbox" data-store="${s.id}" ${st.off.includes(s.id) ? '' : 'checked'}> <span class="dot" style="background:${s.color}"></span>${esc(s.name)}</label>`).join('');
  $('#autoNext').checked = st.auto;
  const recent = st.order.filter(k => st.searches[k]);
  $('#recentCard').hidden = !recent.length;
  $('#recent').innerHTML = recent.map(k => `<button type="button" data-q="${esc(st.searches[k].q)}">${esc(st.searches[k].q)}</button>`).join('');

  if (!st.active || !st.searches[keyOf(st.active)]) { $('#active').innerHTML = ''; $('#results').innerHTML = ''; return; }
  const S = st.searches[keyOf(st.active)];
  $('#q').value = S.q;
  const nxt = nextStore();
  $('#active').innerHTML = `<div class="card">
    <h2>“${esc(S.q)}” at each store</h2>
    <div class="stores">${enabled().map(s => {
      const g = S.stores[s.id];
      const status = !g ? '<span class="status">not yet</span>'
        : Date.now() - g.t > STALE_MS ? `<span class="status old">⚠ ${ago(g.t)}</span>`
        : `<span class="status got">✓ ${g.items.length} · ${ago(g.t)}</span>`;
      return `<div class="storeRow"><span class="dot" style="background:${s.color}"></span><span class="name">${esc(s.name)}</span>${status}
        <button type="button" class="btn small ghost" data-open="${s.id}">Open</button></div>`;
    }).join('')}</div>
    ${nxt ? `<button type="button" class="btn primary big" data-open="${nxt.id}">Go to ${esc(nxt.name)} →</button>
    <p class="muted">On the store page, tap your <b>grab</b> bookmark. ${st.auto ? 'You will come back here and move on to the next store.' : ''}</p>`
    : '<p class="status got">All stores done ✓</p>'}
  </div>`;

  // Collect items, compute per-100 prices, split relevant vs other.
  const all = [];
  for (const s of enabled()) {
    const g = S.stores[s.id]; if (!g) continue;
    for (const it of g.items) all.push(Object.assign({}, it, { store: s.id, t: g.t, up: unitPrice(it), rel: relevant(it.name, S.q) }));
  }
  if (!all.length) { $('#results').innerHTML = ''; return; }
  const ranked = all.filter(i => i.rel && i.up).sort((a, b) => a.up.v - b.up.v);
  const win = ranked[0];
  let html = '';
  if (win) {
    const s = byId[win.store];
    html += `<div class="card best"><div class="storeHead"><h2>🏆 Best value</h2>${chip(s)}</div>
      <div class="n" style="font-weight:800">${esc(win.name)}</div>
      <div><span class="price">${$$(win.up.v)}</span> <span class="muted">per 100 ${win.up.u}</span></div>
      <div class="meta">${win.was ? '<span class="sale">SALE</span>' : ''}${$$(win.price)} for ${esc(win.size || '?')} · ${ago(win.t)}</div>
      ${Date.now() - win.t > STALE_MS ? '<div class="warnline">⚠ Older than 3 hours, may have changed</div>' : ''}</div>`;
    // Cheapest per store, side by side.
    const perStore = enabled().map(s => [s, ranked.find(i => i.store === s.id)]).filter(x => x[1]);
    html += `<div class="card"><h2>Cheapest match per store</h2>${perStore.map(([s, i]) => `
      <div class="storeRow" style="margin-bottom:6px"><span class="dot" style="background:${s.color}"></span>
      <span class="name">${esc(s.name)}${i === win ? ' 🏆' : ''}<br><span class="muted">${esc(i.name)}</span></span>
      <span style="text-align:right"><b>${$$(i.up.v)}</b><span class="muted">/100 ${i.up.u}</span><br><span class="muted">${i.was ? '<span class="sale">SALE</span>' : ''}${$$(i.price)}</span></span></div>`).join('')}</div>`;
  }
  for (const s of enabled()) {
    const g = S.stores[s.id]; if (!g) continue;
    const mine = all.filter(i => i.store === s.id);
    const rel = mine.filter(i => i.rel).sort((a, b) => (a.up ? a.up.v : 1e9) - (b.up ? b.up.v : 1e9));
    const other = mine.filter(i => !i.rel);
    html += `<div class="card"><div class="storeHead">${chip(s)}<span class="muted">fetched ${ago(g.t)}</span></div>
      ${Date.now() - g.t > STALE_MS ? '<div class="warnline">⚠ Older than 3 hours. Tap Open and grab again.</div>' : ''}
      ${rel.length ? rel.map(i => itemRow(i, s, i === win, S.q)).join('') : '<p class="muted">No products matching all your words.</p>'}
      ${other.length ? `<details class="other"><summary>${other.length} other results (ads or partial matches)</summary>${other.map(i => itemRow(i, s, false, S.q)).join('')}</details>` : ''}
    </div>`;
  }
  $('#results').innerHTML = html;
}

// ---------- events ----------
$('#searchForm').addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); $('#banner').hidden = true; startSearch($('#q').value); });
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) { clearTimeout(timer); go(o.dataset.open); return; }
  const r = e.target.closest('[data-q]'); if (r) { startSearch(r.dataset.q); window.scrollTo(0, 0); return; }
  if (e.target.id === 'stopAuto') { clearTimeout(timer); $('#banner').hidden = true; }
});
document.addEventListener('change', e => {
  if (e.target.dataset.store) { const id = e.target.dataset.store; st.off = e.target.checked ? st.off.filter(x => x !== id) : [...st.off, id]; save(); render(); }
  if (e.target.id === 'autoNext') { st.auto = e.target.checked; save(); render(); }
});
$('#clearAll').addEventListener('click', () => { if (confirm('Clear all saved searches and prices?')) { st = load(); st.searches = {}; st.active = null; st.order = []; save(); render(); } });
$('#copyBm').addEventListener('click', async () => {
  try {
    const code = (await (await fetch('bookmarklet.txt', { cache: 'no-store' })).text()).trim();
    await navigator.clipboard.writeText(code);
    $('#copied').textContent = ' Copied ✓';
  } catch { $('#copied').textContent = ' Could not copy, open bookmarklet.txt and copy it by hand.'; }
});
window.addEventListener('hashchange', boot);

function boot() {
  const r = receive();
  render();
  if (!r) { if (!localStorage.getItem('vgc-setup-seen')) { $('#setup').open = true; localStorage.setItem('vgc-setup-seen', '1'); } return; }
  if (r.err) { showBanner(`<b>${esc(r.err)}</b>`, 'err'); return; }
  const s = byId[r.store], nxt = nextStore();
  if (!r.n) { showBanner(`No prices came back from ${esc(s.name)}.`, 'err'); return; }
  if (nxt && st.auto) {
    let n = 3;
    const tick = () => {
      showBanner(`✓ Got <b>${r.n}</b> prices from ${esc(s.name)}. Opening <b>${esc(nxt.name)}</b> in ${n}… <button type="button" class="btn small ghost" id="stopAuto">Stop</button>`, 'ok');
      if (n-- <= 0) go(nxt.id); else timer = setTimeout(tick, 1000);
    };
    tick();
  } else showBanner(`✓ Got <b>${r.n}</b> prices from ${esc(s.name)}.${nxt ? '' : ' All stores done!'}`, 'ok');
}
boot();
