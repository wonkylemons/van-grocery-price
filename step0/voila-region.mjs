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
await page.locator('#onetrust-accept-btn-handler').click({ timeout: 8000 }).catch(() => console.log('no cookie button'));
await page.waitForTimeout(1500);
await page.locator('[data-test="delivery-destination-selector-button"]').click();
await page.waitForTimeout(3000);
const modal = page.locator('.ReactModalPortal').filter({ has: page.locator('input, button') }).last();
const dump = async label => {
  const info = await page.evaluate(() => [...document.querySelectorAll('.ReactModalPortal')].map(m => m.innerText.replace(/\n+/g, ' / ').slice(0, 600) + '\n   INPUTS: ' + [...m.querySelectorAll('input,button')].map(e => `${e.tagName}[${e.type || ''}] test=${e.dataset.test || ''} name=${e.name || ''} ph=${e.placeholder || ''} "${(e.textContent || '').trim().slice(0, 30)}"`).join(' ; ')).join('\n'));
  console.log(`--- modal ${label} ---\n${info}`);
};
await dump('opened');
const input = modal.locator('input:not([type=checkbox]):not([type=radio]):not([type=hidden])').first();
if (await input.count()) {
  await input.fill('V5K 1A1');
  await page.waitForTimeout(3000);
  await dump('after typing');
  const opt = page.locator('.ReactModalPortal [role="option"], .ReactModalPortal li').first();
  if (await opt.count()) { await opt.click(); await page.waitForTimeout(3000); await dump('after picking suggestion'); }
  const submit = modal.locator('button[type=submit], button').filter({ hasText: /check|continue|confirm|submit|save|find|done|shop/i }).first();
  if (await submit.count()) { await submit.click(); await page.waitForTimeout(8000); await dump('after submit'); }
} else console.log('no text input in modal');
await page.goto('https://voila.ca/products/search?q=cheez-it', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
console.log('region now: ' + await region());
const text = await page.evaluate(() => document.body.innerText);
const i = text.indexOf('Top results');
console.log('--- results ---\n' + text.slice(i, i + 500));
calls.slice(0, 25).forEach(c => console.log('api: ' + c));
await browser.close();
