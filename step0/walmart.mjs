// Walmart Canada test, within robots.txt: search pages are disallowed, so we do NOT
// search. Instead we read the product sitemap Walmart publishes for crawlers, match
// the term in product URLs ourselves, then open ONE allowed product page (/en/ip/<slug>/<id>).
import { chromium } from 'playwright';
import { gunzipSync } from 'node:zlib';

const TERM = (process.argv[2] || 'cheez-it').toLowerCase();
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });

async function getXml(url) {
  const r = await ctx.request.get(url, { timeout: 60000 });
  let buf = await r.body();
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  const text = buf.toString('utf8');
  console.log(`GET ${url} -> HTTP ${r.status()}, ${buf.length} bytes`);
  return { status: r.status(), text };
}

const index = await getXml('https://www.walmart.ca/sitemap-product-1p-en.xml');
if (index.status !== 200 || /<html/i.test(index.text.slice(0, 300))) { console.log('Sitemap BLOCKED or not XML. Stopping.\n' + index.text.slice(0, 300)); process.exit(0); }
let locs = [...index.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const isIndex = /<sitemapindex/i.test(index.text);
console.log(isIndex ? `Sitemap index with ${locs.length} parts` : `Sitemap with ${locs.length} product URLs`);
let matches = [];
if (isIndex) {
  for (const part of locs.slice(0, 3)) {          // read at most 3 parts for this test
    await sleep(5000);
    const p = await getXml(part);
    const urls = [...p.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    console.log(`  part has ${urls.length} URLs, e.g. ${urls[0]}`);
    matches.push(...urls.filter(u => u.toLowerCase().includes(TERM)));
    if (matches.length) break;
  }
} else matches = locs.filter(u => u.toLowerCase().includes(TERM));
console.log(`Matches for "${TERM}": ${matches.length}`); matches.slice(0, 8).forEach(u => console.log('  ' + u));

if (matches.length) {
  await sleep(5000);
  const page = await ctx.newPage();
  const resp = await page.goto(matches[0], { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(8000);
  const title = await page.title();
  console.log(`Product page: HTTP ${resp?.status()} title="${title}"`);
  if ((resp?.status() ?? 0) >= 400 || /robot or human|access denied|blocked|just a moment/i.test(title)) console.log('-> BLOCKED. Stopping.');
  else {
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\n{2,}/g, '\n');
    console.log('prices on page:', (text.match(/\$\s?\d+\.\d\d/g) || []).slice(0, 8).join(' '));
    const i = text.search(/\$\s?\d+\.\d\d/);
    console.log('--- text sample ---\n' + text.slice(Math.max(0, i - 400), i + 400));
  }
}
await browser.close();
