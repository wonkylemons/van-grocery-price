'use strict';
// Store colours. No purple, teal or brown.
const COLORS = { superstore: ['#ffc72c', 1], nofrills: ['#ff8a00', 1], loblaws: ['#ff4f8b', 0], tnt: ['#14a44d', 0], walmart: ['#0071dc', 0], saveon: ['#e21c2a', 0] };
const STALE_MS = 3 * 60 * 60 * 1000;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + n.toFixed(2);
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
const chip = (id, name) => `<span class="chip ${COLORS[id]?.[1] ? 'dark' : ''}" style="background:${COLORS[id]?.[0]}">${esc(name)}</span>`;

function parseSize(s) {
  s = (s || '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const conv = (n, u) => ({ kg: [n * 1000, 'g'], g: [n, 'g'], mg: [n / 1000, 'g'], l: [n * 1000, 'mL'], ml: [n, 'mL'], lb: [n * 453.6, 'g'], lbs: [n * 453.6, 'g'], oz: [n * 28.35, 'g'] }[u]);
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
  return per === '100g' ? [v, 'g'] : per === '100ml' ? [v, 'mL'] : /kg$/.test(per) ? [v / 10, 'g'] : /l$/.test(per) ? [v / 10, 'mL'] : per === 'lb' ? [v / 4.536, 'g'] : null;
}
function unitPrice(it) {
  const sz = parseSize(it.size) || parseSize(it.name);
  if (sz && sz[0] > 0) return { v: it.price / sz[0] * 100, u: sz[1] };
  const t = parseUnitText(it.unit);
  return t ? { v: t[0], u: t[1] } : null;
}
function relevant(name, q) {
  const flat = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '');
  const n = flat(name).replace(/ /g, '');
  return flat(q).split(' ').filter(w => w.length > 1).every(w => n.includes(w) || n.includes(w.replace(/s$/, '')));
}

function itemRow(i, win) {
  return `<div class="item ${win ? 'win' : ''}">
    <div class="n">${win ? '🏆 ' : ''}${esc(i.name)}</div><div class="p">${money(i.price)}</div>
    <div class="meta">${i.was ? `<span class="sale">SALE</span><span class="was">${money(i.was)}</span> ` : ''}${esc(i.size)}</div>
    <div class="u">${i.up ? `${money(i.up.v)}<span class="muted">/100 ${i.up.u}</span>` : '<span class="muted">size?</span>'}</div></div>`;
}

function render(r) {
  const stores = r.order.map(id => ({ id, ...r.stores[id] }));
  const all = [];
  for (const s of stores) for (const it of s.items || []) {
    all.push({ ...it, store: s.id, sname: s.name, t: (s.stale_from || s.fetched || r.fetched) * 1000, up: unitPrice(it), rel: relevant(it.name, r.query) });
  }
  const ranked = all.filter(i => i.rel && i.up).sort((a, b) => a.up.v - b.up.v);
  const win = ranked[0];
  let h = `<div class="card"><div class="storeHead"><h2>“${esc(r.query)}”</h2><button class="btn small ghost" id="refresh">↻ Refresh</button></div>
    <p class="muted">Checked ${ago(r.fetched * 1000)}</p><div class="stores">${stores.map(s => {
      const st = s.status === 'ok' ? `<span class="status got">✓ ${s.items.length}</span>`
        : s.status === 'empty' ? '<span class="status off">no matches</span>'
        : s.status === 'off' ? '<span class="status off">off</span>'
        : s.items?.length ? `<span class="status old">⚠ last known, ${ago(s.stale_from * 1000)}</span>`
        : `<span class="status bad">${s.status === 'blocked' ? 'blocked' : 'error'}</span>`;
      return `<div class="storeRow"><span class="dot" style="background:${COLORS[s.id][0]}"></span><span class="name">${esc(s.name)}</span>${st}</div>`;
    }).join('')}</div></div>`;
  if (win) {
    h += `<div class="card best"><div class="storeHead"><h2>🏆 Best value</h2>${chip(win.store, win.sname)}</div>
      <div style="font-weight:800">${esc(win.name)}</div>
      <div><span class="price">${money(win.up.v)}</span> <span class="muted">per 100 ${win.up.u}</span></div>
      <div class="meta">${win.was ? '<span class="sale">SALE</span>' : ''}${money(win.price)} for ${esc(win.size || '?')}</div>
      ${Date.now() - win.t > STALE_MS ? '<div class="warnline">⚠ Price older than 3 hours</div>' : ''}</div>`;
    const per = stores.map(s => ranked.find(i => i.store === s.id)).filter(Boolean);
    h += `<div class="card"><h2>Cheapest match per store</h2>${per.map(i => `<div class="storeRow" style="margin-bottom:6px">
      <span class="dot" style="background:${COLORS[i.store][0]}"></span><span class="name">${esc(i.sname)}${i === win ? ' 🏆' : ''}<br><span class="muted">${esc(i.name)}</span></span>
      <span style="text-align:right"><b>${money(i.up.v)}</b><span class="muted">/100 ${i.up.u}</span><br><span class="muted">${i.was ? '<span class="sale">SALE</span>' : ''}${money(i.price)}</span></span></div>`).join('')}</div>`;
  } else if (all.length) h += '<div class="card"><p>No product matched all your search words. See each store below.</p></div>';
  for (const s of stores) {
    const mine = all.filter(i => i.store === s.id);
    if (!mine.length) continue;
    const rel = mine.filter(i => i.rel).sort((a, b) => (a.up?.v ?? 1e9) - (b.up?.v ?? 1e9));
    const other = mine.filter(i => !i.rel);
    h += `<div class="card"><div class="storeHead">${chip(s.id, s.name)}<span class="muted">${s.stale_from ? '⚠ last known ' + ago(s.stale_from * 1000) : 'fetched ' + ago((s.fetched || r.fetched) * 1000)}</span></div>
      ${rel.length ? rel.map(i => itemRow(i, i === win)).join('') : '<p class="muted">Nothing matching all your words.</p>'}
      ${other.length ? `<details class="other"><summary>${other.length} other results</summary>${other.map(i => itemRow(i, false)).join('')}</details>` : ''}</div>`;
  }
  $('#out').innerHTML = h;
  $('#refresh').onclick = () => run(r.query, true);
}

const recent = () => JSON.parse(localStorage.getItem('vgc-recent') || '[]');
function showRecent() {
  const r = recent();
  $('#recentCard').hidden = !r.length;
  $('#recent').innerHTML = r.map(q => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join('');
}
async function run(q, fresh) {
  q = q.trim(); if (!q) return;
  $('#q').value = q;
  localStorage.setItem('vgc-recent', JSON.stringify([q, ...recent().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 10)));
  showRecent();
  $('#out').innerHTML = `<div class="card"><span class="spinner"></span>Checking every store for “${esc(q)}”…</div>`;
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}${fresh ? '&fresh=1' : ''}`);
    render(await res.json());
  } catch {
    $('#out').innerHTML = '<div class="card"><p class="status bad">Can’t reach the app. Open Termux and type <b>grocery</b>, then try again.</p></div>';
  }
}
$('#f').addEventListener('submit', e => { e.preventDefault(); run($('#q').value); });
document.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) run(b.dataset.q); });
showRecent();
