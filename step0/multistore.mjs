// One-time feasibility test: search one term at several stores, politely.
// For each store: read robots.txt, skip if the search path is disallowed,
// otherwise load the search page once and report what came back. Stops on blocks.
import { chromium } from 'playwright';

const QUERY = process.argv[2] || 'Cheez-It';
const q = encodeURIComponent(QUERY);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';
const STORES = [
  { name: 'No Frills', origin: 'https://www.nofrills.ca', path: `/en/search?search-bar=${q}` },
  { name: 'Safeway (Voila)', origin: 'https://voila.ca', path: `/products/search?q=${q}` },
  { name: 'T&T', origin: 'https://www.tntsupermarket.com', path: `/eng/search.html?query=${q}` },
  { name: 'Costco', origin: 'https://www.costco.ca', path: `/CatalogSearch?keyword=${q}` },
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Minimal robots.txt check for "User-agent: *": longest matching Allow/Disallow wins.
function allowed(robots, path) {
  const rules = []; let inStar = false, sawRule = false;
  for (const raw of robots.split('\n')) {
    const line = raw.split('#')[0].trim(); if (!line) continue;
    const [k, ...rest] = line.split(':'); const key = k.trim().toLowerCase(); const v = rest.join(':').trim();
    if (key === 'user-agent') { if (sawRule) { inStar = false; sawRule = false; } if (v === '*') inStar = true; }
    else if (key === 'allow' || key === 'disallow') { sawRule = true; if (inStar && v) rules.push([key, v]); }
  }
  const toRe = p => new RegExp('^' + p.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$|\$$/, '$'));
  let best = null;
  for (const [k, p] of rules) if (toRe(p).test(path) && (!best || p.length > best[1].length)) best = [k, p];
  return { ok: !best || best[0] === 'allow', rule: best ? `${best[0]}: ${best[1]}` : 'no matching rule' };
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });
for (const s of STORES) {
  console.log(`\n===== ${s.name} =====`);
  try {
    const r = await ctx.request.get(s.origin + '/robots.txt', { timeout: 30000 });
    const body = await r.text();
    if (r.status() !== 200 || /<html/i.test(body.slice(0, 200))) { console.log(`robots.txt: HTTP ${r.status()}, not a normal robots file -> treating as BLOCKED, skipping`); await sleep(5000); continue; }
    const a = allowed(body, s.path);
    console.log(`robots.txt: ${a.ok ? 'search allowed' : 'search DISALLOWED'} (${a.rule})`);
    if (!a.ok) { await sleep(5000); continue; }
    await sleep(5000);
    const page = await ctx.newPage();
    const resp = await page.goto(s.origin + s.path, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(8000); // let prices render
    const title = await page.title();
    console.log(`search page: HTTP ${resp?.status()} title="${title}"`);
    if ((resp?.status() ?? 0) >= 400 || /access denied|just a moment|attention required|blocked/i.test(title)) { console.log('-> BLOCKED. Stopping for this store.'); await page.close(); await sleep(5000); continue; }
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\n{2,}/g, '\n');
    const prices = text.match(/\$\s?\d+\.\d\d/g) || [];
    console.log(`prices on page: ${prices.length}; mentions of "${QUERY.split('-')[0]}": ${(text.match(new RegExp(QUERY.split('-')[0], 'gi')) || []).length}`);
    const i = text.search(new RegExp(QUERY.split('-')[0], 'i'));
    console.log('--- page text sample ---\n' + text.slice(Math.max(0, i - 100), i + 900));
    await page.close();
  } catch (e) { console.log('ERROR:', e.message.split('\n')[0]); }
  await sleep(5000);
}
await browser.close();
