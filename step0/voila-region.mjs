// Voila: choose a location using a generic V5K postal code and report the region,
// then search once to see if prices change. Not your real postal code.
import { chromium } from 'playwright';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';
const browser = await chromium.launch();
const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });
const page = await ctx.newPage();
const calls = [];
page.on('request', r => { if (/voila\.ca\/api\//.test(r.url()) && !/suggestions|telemetry|adverts|product-pages/.test(r.url())) calls.push(`${r.method()} ${r.url().slice(0, 170)} ${(r.postData() || '').slice(0, 200)}`); });
page.on('response', async r => { if (/voila\.ca\/api\/.*(region|delivery|destination|address|postal)/i.test(r.url())) { try { calls.push(`  <- ${r.status()} ${(await r.text()).slice(0, 300)}`); } catch {} } });
const region = () => page.evaluate(() => [...new Set([...document.documentElement.innerHTML.matchAll(/"regionName"\s*:\s*"[^"]*"|"retailerRegionId"\s*:\s*"[^"]*"/g)].map(m => m[0]))].join(' | '));
await page.goto('https://voila.ca/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(5000);
await page.locator('#onetrust-accept-btn-handler').click({ timeout: 3000 }).catch(() => {});
await page.locator('[data-test="delivery-destination-selector-button"]').click();
await page.waitForTimeout(3000);
const dialog = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] input, [role="dialog"] button, [role="dialog"] h1, [role="dialog"] h2, [role="dialog"] p')].slice(0, 20).map(e => `${e.tagName} test=${e.dataset.test || ''} ph=${e.getAttribute('placeholder') || ''} :: ${(e.textContent || '').trim().slice(0, 80)}`));
dialog.forEach(d => console.log('dialog: ' + d));
const input = page.locator('[role="dialog"] input').first();
if (await input.count()) {
  await input.fill('V5K 1A1');
  await page.waitForTimeout(1500);
  const submit = page.locator('[role="dialog"] button').filter({ hasText: /check|continue|confirm|submit|save|go|find|search/i }).first();
  if (await submit.count()) await submit.click(); else await input.press('Enter');
  await page.waitForTimeout(8000);
  const after = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] *')].filter(e => !e.children.length).map(e => e.textContent.trim()).filter(t => t && t.length < 160).slice(0, 15));
  after.forEach(t => console.log('after: ' + t));
}
await page.goto('https://voila.ca/products/search?q=cheez-it', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
console.log('region now: ' + await region());
const text = await page.evaluate(() => document.body.innerText);
const i = text.indexOf('Top results');
console.log('--- results ---\n' + text.slice(i, i + 500));
calls.slice(0, 25).forEach(c => console.log('api: ' + c));
await browser.close();
