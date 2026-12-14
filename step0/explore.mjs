// Exploration run:
//  A) One-time retry of Loblaw sites with the exact setup that worked before
//     (Playwright's bundled Chromium). One page each. If blocked, report and stop.
//  B) Voila: find how the delivery region is chosen from a postal code, so we can
//     price from BC. Uses only the 3-character area "V5K" plus a generic suffix.
import { chromium } from 'playwright';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0 Safari/537.36 VancouverGroceryCompare/0.1 (hobby price-comparison project)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();

console.log('===== A) Loblaw retry');
for (const [name, url] of [
  ['Superstore', 'https://www.realcanadiansuperstore.ca/en/search?search-bar=cheez-it'],
  ['No Frills', 'https://www.nofrills.ca/en/search?search-bar=cheez-it'],
  ['Loblaws', 'https://www.loblaws.ca/en/search?search-bar=cheez-it'],
]) {
  const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });
  const page = await ctx.newPage();
  try {
    const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    const n = await page.locator('[data-testid="product-title"]').count();
    console.log(`${name}: HTTP ${r?.status()} "${await page.title()}" products=${n}`);
    if (n) {
      const store = await page.evaluate(() => {
        const out = [];
        for (const [k, v] of Object.entries(localStorage)) if (/store|pickup|location|cart/i.test(k)) out.push(`ls ${k}=${v.slice(0, 200)}`);
        for (const m of document.documentElement.innerHTML.matchAll(/.{0,40}(storeId|pickupLocationId|"storeName")["':\s]+.{0,60}/g)) { out.push('html ' + m[0]); if (out.length > 10) break; }
        return out;
      });
      store.forEach(s => console.log('   ' + s));
      (await ctx.cookies()).filter(c => /store|pickup|loc/i.test(c.name)).forEach(c => console.log(`   cookie ${c.name}=${c.value.slice(0, 120)}`));
    }
  } catch (e) { console.log(name + ': ERROR ' + e.message.split('\n')[0]); }
  await ctx.close(); await sleep(6000);
}

console.log('\n===== B) Voila region');
const ctx = await browser.newContext({ userAgent: UA, locale: 'en-CA' });
const page = await ctx.newPage();
const calls = [];
page.on('request', r => { if (/voila\.ca\/api\//.test(r.url()) && !/suggestions|telemetry/.test(r.url())) calls.push(`${r.method()} ${r.url().slice(0, 160)} ${(r.postData() || '').slice(0, 160)}`); });
await page.goto('https://voila.ca/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(6000);
const regionInfo = await page.evaluate(() => {
  const h = document.documentElement.innerHTML;
  return [...h.matchAll(/"regionName"\s*:\s*"[^"]*"|"retailerRegionId"\s*:\s*"[^"]*"|"regionId"\s*:\s*"[0-9a-f-]{36}"/g)].map(m => m[0]).slice(0, 6);
});
console.log('default region:', [...new Set(regionInfo)].join(' | '));
// Look for anything that lets a visitor enter a postal code.
const controls = await page.evaluate(() => [...document.querySelectorAll('button, a, input')]
  .filter(e => /postal|deliver|region|location|address|check/i.test((e.textContent || '') + (e.getAttribute('placeholder') || '') + (e.getAttribute('aria-label') || '') + (e.dataset.test || '')))
  .slice(0, 15).map(e => `${e.tagName} test=${e.dataset.test || ''} aria=${e.getAttribute('aria-label') || ''} ph=${e.getAttribute('placeholder') || ''} :: ${(e.textContent || '').trim().slice(0, 60)}`));
controls.forEach(c => console.log('control: ' + c));
// Try the obvious path: click a delivery/postal control, type a generic V5K code, submit.
try {
  const btn = page.locator('button, a').filter({ hasText: /postal code|check.*deliver|delivery area|set.*location|enter.*address/i }).first();
  if (await btn.count()) { await btn.click(); await page.waitForTimeout(3000); }
  const input = page.locator('input[placeholder*="ostal" i], input[name*="ostal" i], input[aria-label*="ostal" i]').first();
  console.log('postal input found:', await input.count());
  if (await input.count()) {
    await input.fill('V5K 1A1'); await input.press('Enter'); await page.waitForTimeout(8000);
    const after = await page.evaluate(() => [...document.documentElement.innerHTML.matchAll(/"regionName"\s*:\s*"[^"]*"|"retailerRegionId"\s*:\s*"[^"]*"|"regionId"\s*:\s*"[0-9a-f-]{36}"/g)].map(m => m[0]));
    console.log('region after postal:', [...new Set(after)].slice(0, 6).join(' | '));
    const msg = await page.evaluate(() => document.body.innerText.split('\n').filter(l => /deliver|region|available|sorry|postal|BC|British/i.test(l) && l.length < 160).slice(0, 10));
    msg.forEach(m => console.log('text: ' + m.trim()));
  }
} catch (e) { console.log('postal attempt error: ' + e.message.split('\n')[0]); }
(await ctx.cookies()).filter(c => /region|postal|store|loc/i.test(c.name)).forEach(c => console.log(`cookie ${c.name}=${c.value.slice(0, 120)}`));
calls.slice(0, 15).forEach(c => console.log('api: ' + c));
await browser.close();
