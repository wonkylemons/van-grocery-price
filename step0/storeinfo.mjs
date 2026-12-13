// Diagnostic: which store/region is each site pricing from? Prints cookies,
// localStorage and page text that mention store/region. One page load per site.
import { chromium } from 'playwright';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';
const SITES = [
  ['Superstore', 'https://www.realcanadiansuperstore.ca/en/search?search-bar=cheez-it'],
  ['No Frills', 'https://www.nofrills.ca/en/search?search-bar=cheez-it'],
  ['Voila', 'https://voila.ca/products/search?q=cheez-it'],
];
const browser = await chromium.launch({ channel: process.env.CI ? 'chrome' : undefined });
for (const [name, url] of SITES) {
  const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });
  const page = await ctx.newPage();
  const apiHits = [];
  page.on('request', r => { const u = r.url(); if (/store|region|location|pickup|banner/i.test(u) && !/\.(js|css|png|svg|woff2?)/.test(u)) apiHits.push(u.slice(0, 200)); });
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  console.log(`\n===== ${name}: HTTP ${resp?.status()} "${await page.title()}"`);
  for (const c of await ctx.cookies()) if (/store|region|loc|pickup|postal|banner|fulfil/i.test(c.name)) console.log(`cookie ${c.name} = ${c.value.slice(0, 150)}`);
  const ls = await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => /store|region|loc|pickup|postal|fulfil/i.test(k + v.slice(0, 300))).map(([k, v]) => `${k} = ${v.slice(0, 250)}`));
  ls.forEach(l => console.log('localStorage ' + l));
  const html = await page.content();
  const seen = new Set();
  for (const m of html.matchAll(/.{0,60}(storeId|store_id|"store"|pickupLocation|regionId|"region"|postalCode)["':=\s]+.{0,80}/gi)) { const s = m[0].replace(/\s+/g, ' '); if (!seen.has(s) && seen.size < 8) { seen.add(s); console.log('html: ' + s); } }
  const vis = await page.evaluate(() => document.body.innerText.split('\n').filter(l => /store|pickup|deliver|region|postal|location|B\.?C\.?|Vancouver|Ontario|Quebec/i.test(l) && l.length < 120).slice(0, 12));
  vis.forEach(l => console.log('text: ' + l.trim()));
  [...new Set(apiHits)].slice(0, 8).forEach(u => console.log('request: ' + u));
  if (name === 'Voila') {
    const tile = await page.evaluate(() => {
      const el = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && /^\$\d+\.\d\d$/.test(e.textContent.trim()));
      let t = el; for (let i = 0; i < 10 && t; i++) { t = t.parentElement; if (t && /per 100/i.test(t.innerText) && t.querySelector('a[href*="/products/"]')) break; }
      return t ? [...t.querySelectorAll('[data-test],[data-testid],[class]')].slice(0, 40).map(e => `${e.tagName} test=${e.dataset.test || e.dataset.testid || ''} class=${(e.className?.toString() || '').slice(0, 50)} :: ${e.children.length ? '' : e.textContent.trim().slice(0, 60)}`).concat(['HREF ' + t.querySelector('a[href*="/products/"]')?.getAttribute('href')]) : ['tile not found'];
    });
    console.log('--- voila tile ---\n' + tile.join('\n'));
  }
  await ctx.close();
  await new Promise(r => setTimeout(r, 5000));
}
await browser.close();
