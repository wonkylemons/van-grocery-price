/* "Grab prices" bookmark. Runs only when YOU tap it on a store page you are
   viewing. Reads the products already on your screen and sends them to the
   comparison page. It makes no requests to the store. */
(function () {
  var PAGE = 'https://wonkylemons.github.io/van-grocery-price/';
  var host = location.hostname.replace(/^www\./, '');
  var MAP = { 'realcanadiansuperstore.ca': 'superstore', 'nofrills.ca': 'nofrills', 'loblaws.ca': 'loblaws',
    'tntsupermarket.com': 'tnt', 'walmart.ca': 'walmart', 'saveonfoods.com': 'saveon' };
  var store = null;
  Object.keys(MAP).forEach(function (h) { if (host === h || host.slice(-h.length - 1) === '.' + h) store = MAP[h]; });
  if (!store) { alert('Grab prices: open a store search page first (Superstore, No Frills, Loblaws, T&T, Walmart or Save-On-Foods).'); return; }
  function txt(e) { return e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function q(c, s) { return c.querySelector(s); }
  function money(s) {
    var m = /\$\s?(\d{1,4}(?:[.,]\d{2})?)/.exec(s || '');
    if (m) return parseFloat(m[1].replace(',', '.'));
    var c = /(\d+(?:[.,]\d+)?)\s?¢/.exec(s || '');
    return c ? parseFloat(c[1].replace(',', '.')) / 100 : null;
  }
  var SIZE = /(\d+\s?[x×]\s?)?\d+(?:[.,]\d+)?\s?(kg|g|mg|ml|mL|l|L|lb|lbs|oz|ea|pk|un)\b/;
  var UNIT = /\$?\s?\d+(?:[.,]\d+)?\s?¢?\s?\/\s?(100\s?g|100\s?ml|100\s?mL|1\s?kg|kg|1\s?l|lb|ea)/i;
  var items = [];
  function add(it) {
    if (!it.name || !(it.price > 0) || items.length >= 24) return;
    for (var i = 0; i < items.length; i++) if (items[i].name === it.name && items[i].size === it.size) return;
    it.name = it.name.slice(0, 120); items.push(it);
  }
  if (store === 'superstore' || store === 'nofrills' || store === 'loblaws') {
    document.querySelectorAll('[data-testid="product-title"]').forEach(function (t) {
      var c = t;
      for (var i = 0; i < 10 && c.parentElement; i++) { c = c.parentElement; if (q(c, '[data-testid="price-product-tile"]')) break; }
      if (c.querySelectorAll('[data-testid="product-title"]').length > 1) return;
      var sale = money(txt(q(c, '[data-testid="sale-price"]')));
      var reg = money(txt(q(c, '[data-testid="regular-price"]')));
      var was = money(txt(q(c, '[data-testid="was-price"]')));
      var brand = txt(q(c, '[data-testid="product-brand"]'));
      var pkg = txt(q(c, '[data-testid="product-package-size"]'));
      add({ name: (brand ? brand + ' ' : '') + txt(t), size: pkg.split(',')[0], unit: pkg,
        price: sale || reg || money(txt(q(c, '[data-testid="price-product-tile"]'))), was: sale ? was : null });
    });
  }
  if (store === 'walmart') {
    document.querySelectorAll('[data-item-id]').forEach(function (c) {
      var name = txt(q(c, '[data-automation-id="product-title"]')) || txt(q(c, 'a span')) ;
      var ptxt = txt(q(c, '[data-automation-id="product-price"]'));
      var all = txt(c);
      var prices = (ptxt || all).match(/\$\s?\d+[.,]\d{2}(?![\d\s]*\/)|\d+\s?¢(?!\s*\/)/g) || [];
      var price = money(prices[0]), was = null;
      if (/was|reg|regular|formerly/i.test(ptxt || all) && prices.length > 1) { was = Math.max.apply(null, prices.map(money)); price = Math.min.apply(null, prices.map(money)); }
      var u = UNIT.exec(all), s = SIZE.exec(name) || SIZE.exec(all);
      add({ name: name, size: s ? s[0] : '', unit: u ? u[0] : '', price: price, was: was && was > price ? was : null });
    });
  }
  if (!items.length) {
    /* Generic reader for any store layout: find prices, climb to the product card. */
    var seen = [];
    var leaves = Array.prototype.filter.call(document.querySelectorAll('body *'), function (e) {
      return !e.children.length && /\$\s?\d+[.,]\d{2}(?![\d\s]*\/)/.test(e.textContent || '') && (e.textContent || '').length < 40 && e.offsetParent;
    });
    leaves.forEach(function (e) {
      var c = e;
      for (var i = 0; i < 8 && c.parentElement; i++) {
        c = c.parentElement;
        if (q(c, 'a[href]') && q(c, 'img') && txt(c).length > 15) break;
      }
      if (seen.indexOf(c) >= 0 || txt(c).length > 700 || !q(c, 'img')) return;
      seen.push(c);
      var all = txt(c);
      var lines = (c.innerText || '').split('\n').map(function (l) { return l.trim(); })
        .filter(function (l) { return l.length > 3 && !/\$|¢|add to|sponsored|^sale|^save|rating|review|cart|out of 5/i.test(l); });
      var img = q(c, 'img');
      var name = (img && img.alt && img.alt.length > 3 ? img.alt : '') || lines.sort(function (a, b) { return b.length - a.length; })[0] || '';
      var prices = all.match(/\$\s?\d+[.,]\d{2}(?![\d\s]*\/)/g) || [];
      var price = money(prices[0]), was = null;
      if (prices.length > 1 && /was|reg|regular|formerly|save/i.test(all)) {
        var ps = prices.map(money); price = Math.min.apply(null, ps); was = Math.max.apply(null, ps);
      }
      var u = UNIT.exec(all), s = SIZE.exec(name) || SIZE.exec(all);
      add({ name: name, size: s ? s[0] : '', unit: u ? u[0] : '', price: price, was: was && was > price ? was : null });
    });
  }
  if (!items.length) { alert('Grab prices: no prices found on this page. Make sure search results are showing (scroll down a little so they load), then tap again.'); return; }
  var payload = { s: store, t: Date.now(), items: items };
  location.href = PAGE + '#add=' + encodeURIComponent(JSON.stringify(payload));
})();
