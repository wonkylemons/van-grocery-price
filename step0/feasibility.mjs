// Step 0 feasibility test: look up one product at Real Canadian Superstore and
// print name / size / price. One page load, polite user agent, no tricks.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const QUERY = process.argv[2] || 'Cheez-It';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';

const browser = await chromium.launch();
const page = await browser.newPage({ userAgent: UA, locale: 'en-CA' });
const url = `https://www.realcanadiansuperstore.ca/en/search?search-bar=${encodeURIComponent(QUERY)}`;
const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
console.log(`Superstore: HTTP ${resp?.status()} ${url}`);
await page.waitForSelector('[data-testid="product-title"]', { timeout: 30000 }).catch(() => {});
writeFileSync('step0/superstore.html', await page.content());

const rows = await page.$$eval('[data-testid="product-title"]', titles => titles.map(t => {
  const tile = t.closest('[data-testid="product-tile"], div[class*="tile"], li') || t.parentElement;
  const q = s => tile?.querySelector(s)?.textContent?.trim() || '';
  return {
    name: t.textContent.trim(),
    brand: q('[data-testid="product-brand"]'),
    size: q('[data-testid="product-package-size"]'),
    price: q('[data-testid="sale-price"]') || q('[data-testid="regular-price"]') || q('[data-testid="price"]'),
    wasPrice: q('[data-testid="was-price"]'),
  };
}));
if (!rows.length) console.log('No products found (title selector missed or page blocked). Title:', await page.title());
for (const r of rows.slice(0, 10)) console.log(JSON.stringify(r));
// Diagnostics: show every labelled element inside the first two product tiles,
// and any text on the page that names the store prices are taken from.
const diag = await page.$$eval('[data-testid="product-title"]', titles => titles.slice(2, 4).map(t => {
  let tile = t; for (let i = 0; i < 8 && tile.parentElement; i++) { tile = tile.parentElement; if (tile.querySelector('[data-testid*="price"]')) break; }
  return [...tile.querySelectorAll('[data-testid]')].map(e => `${e.dataset.testid} = ${e.textContent.trim().slice(0, 80)}`);
}));
console.log('--- tile diagnostics ---'); for (const d of diag) console.log(d.join('\n'), '\n');
const storeText = await page.$$eval('header *, [data-testid*="store"], [data-testid*="location"], [data-testid*="fulfil"]',
  els => [...new Set(els.filter(e => e.children.length === 0 && /store|pickup|location|deliver/i.test(e.textContent)).map(e => `${e.dataset?.testid || e.tagName}: ${e.textContent.trim().slice(0, 100)}`))].slice(0, 15));
console.log('--- store text ---\n' + storeText.join('\n'));
await browser.close();
