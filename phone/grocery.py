#!/usr/bin/env python3
"""Vancouver Grocery Compare: runs on your Android phone (Termux).

  python grocery.py            start the app, then open http://localhost:8765
  python grocery.py selftest   check which stores answer (paste the output to Claude)

Each search sends one request per store from your own phone, then compares
prices per 100 g. Python standard library only.
"""
import gzip, html, json, os, re, sys, threading, time, urllib.parse, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765
HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, 'web')
CONFIG = os.path.join(HERE, 'config.json')
UA = ('Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/131.0 Mobile Safari/537.36 VancouverGroceryCompare/1.0')
CACHE_SECONDS = 15 * 60
DEFAULT_CONFIG = {"saveon_store_id": "", "disabled": []}


def load_config():
    try:
        with open(CONFIG) as f:
            return {**DEFAULT_CONFIG, **json.load(f)}
    except Exception:
        return dict(DEFAULT_CONFIG)


# ---------------------------------------------------------------- fetching
class Blocked(Exception):
    pass


def fetch(url, data=None, headers=None, timeout=25):
    h = {'User-Agent': UA, 'Accept-Language': 'en-CA,en;q=0.9', 'Accept-Encoding': 'gzip, deflate',
         'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8'}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body, status, enc = r.read(), r.status, r.headers.get('Content-Encoding', '')
    except urllib.error.HTTPError as e:
        body, status, enc = e.read(), e.code, e.headers.get('Content-Encoding', '')
    if enc == 'gzip':
        body = gzip.decompress(body)
    elif enc == 'deflate':
        body = zlib.decompress(body)
    text = body.decode('utf-8', 'replace')
    low = text[:4000].lower()
    if status in (401, 403, 429) or 'verify your identity' in low or 'just a moment' in low \
            or 'access denied' in low or 'px-captcha' in low or 'robot or human' in low:
        raise Blocked(f'HTTP {status}: the store showed a block / "are you human" page')
    if status >= 400:
        raise RuntimeError(f'HTTP {status}')
    return text


# ---------------------------------------------------------------- parsing helpers
def num(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    if isinstance(v, str):
        m = re.search(r'(\d+(?:[.,]\d+)?)', v.replace(',', '.') if v.count(',') == 1 and '.' not in v else v.replace(',', ''))
        if m:
            x = float(m.group(1))
            return x / 100 if '¢' in v and '$' not in v else x
    if isinstance(v, dict):
        for k in ('value', 'price', 'amount'):
            if k in v:
                return num(v[k])
    return None


def dig(d, *path):
    for p in path:
        if isinstance(d, dict) and p in d:
            d = d[p]
        else:
            return None
    return d


SIZE_RE = re.compile(r'(\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(kg|g|mg|ml|l|lb|lbs|oz)\b', re.I)


def product_from_json(d):
    """Recognise a product dict from any of the store data formats."""
    name = d.get('name') or d.get('title') or d.get('productName')
    if not isinstance(name, str) or len(name) < 3:
        return None
    price = None
    for path in (('prices', 'price'), ('priceInfo', 'currentPrice'), ('price_range', 'minimum_price', 'final_price'),
                 ('priceNumeric',), ('currentPrice',), ('salePrice',), ('price',)):
        price = num(dig(d, *path))
        if price:
            break
    if not price or price <= 0 or price > 2000:
        return None
    was = None
    for path in (('prices', 'wasPrice'), ('priceInfo', 'wasPrice'), ('price_range', 'minimum_price', 'regular_price'),
                 ('wasPriceNumeric',), ('wasPrice',), ('regularPrice',)):
        was = num(dig(d, *path))
        if was:
            break
    if was and was <= price + 0.001:
        was = None
    brand = d.get('brand') if isinstance(d.get('brand'), str) else dig(d, 'brand', 'name')
    size = d.get('packageSize') or d.get('size') or d.get('productSize') or ''
    if not isinstance(size, str):
        size = ''
    if not size:
        m = SIZE_RE.search(name)
        size = m.group(0) if m else ''
    unit = ''
    cp = dig(d, 'prices', 'comparisonPrices')
    if isinstance(cp, list) and cp and isinstance(cp[0], dict):
        unit = f"${num(cp[0].get('value')) or 0:.2f}/{cp[0].get('quantity', '')}{cp[0].get('unit', '')}"
    unit = unit or dig(d, 'priceInfo', 'unitPrice', 'priceString') or d.get('unitPrice') or d.get('pricePerUnit') or ''
    if not isinstance(unit, str):
        unit = ''
    full = f'{brand} {name}' if isinstance(brand, str) and brand and brand.lower() not in name.lower() else name
    return {'name': html.unescape(full)[:140], 'size': size[:40], 'unit': unit[:60], 'price': round(price, 2),
            'was': round(was, 2) if was else None}


def products_in(obj, limit=30):
    out, seen = [], set()

    def walk(o, depth=0):
        if depth > 40 or len(out) >= limit:
            return
        if isinstance(o, dict):
            p = product_from_json(o)
            if p:
                key = (p['name'], p['size'], p['price'])
                if key not in seen:
                    seen.add(key)
                    out.append(p)
                return
            for v in o.values():
                walk(v, depth + 1)
        elif isinstance(o, list):
            for v in o:
                walk(v, depth + 1)
    walk(obj)
    return out


def next_data(text):
    m = re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', text, re.S)
    return json.loads(m.group(1)) if m else None


class LoblawTiles(HTMLParser):
    """Reads product tiles from Loblaw-family search pages (Superstore, No Frills, Loblaws)."""
    FIELDS = {'product-brand', 'product-title', 'product-package-size', 'sale-price', 'regular-price',
              'was-price', 'price-product-tile', 'product-badge'}

    def __init__(self):
        super().__init__()
        self.items, self.cur, self.active = [], {}, []   # active: [field, depth] pairs being read

    VOID = {'img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'col', 'embed', 'track', 'base', 'param'}

    def handle_starttag(self, tag, attrs):
        if tag in self.VOID:
            return
        for a in self.active:
            a[1] += 1
        tid = dict(attrs).get('data-testid')
        if tid in self.FIELDS:
            has_title = 'product-title' in self.cur
            if has_title and tid in ('price-product-tile', 'product-badge', 'product-brand', 'product-title') \
                    and not any(a[0] == 'price-product-tile' for a in self.active):
                self.flush()
            self.active.append([tid, 1])
            self.cur.setdefault(tid, '')

    def handle_endtag(self, tag):
        if tag in self.VOID:
            return
        for a in self.active:
            a[1] -= 1
        self.active = [a for a in self.active if a[1] > 0]

    def handle_data(self, data):
        for f, _ in self.active:
            self.cur[f] = (self.cur[f] + ' ' + data.strip()).strip()

    def flush(self):
        c, self.cur = self.cur, {}
        if 'product-title' not in c:
            return
        sale, reg = num(c.get('sale-price', '')), num(c.get('regular-price', ''))
        price = sale or reg or num(c.get('price-product-tile', ''))
        if not price:
            return
        pkg = c.get('product-package-size', '')
        brand = c.get('product-brand', '')
        name = c['product-title']
        self.items.append({'name': html.unescape(f'{brand} {name}'.strip())[:140], 'size': pkg.split(',')[0].strip(),
                           'unit': pkg, 'price': price, 'was': num(c.get('was-price', '')) if sale else None,
                           'ad': 'sponsored' in c.get('product-badge', '').lower()})

    def close(self):
        super().close()
        self.flush()


# ---------------------------------------------------------------- stores
def loblaw(domain):
    def run(q, cfg):
        url = f'https://www.{domain}/en/search?search-bar={urllib.parse.quote(q)}'
        text = fetch(url)
        p = LoblawTiles()
        p.feed(text)
        p.close()
        items = p.items
        if not items:
            nd = next_data(text)
            items = products_in(nd) if nd else []
        return url, items, f'{len(text)} bytes'
    return run


def walmart(q, cfg):
    url = f'https://www.walmart.ca/en/search?q={urllib.parse.quote(q)}'
    text = fetch(url)
    nd = next_data(text)
    items = products_in(dig(nd, 'props', 'pageProps', 'initialData', 'searchResult') or nd) if nd else []
    return url, items, f'{len(text)} bytes, page data {"found" if nd else "missing"}'


def tnt(q, cfg):
    gql = ('{products(search:%s,pageSize:24){items{name sku price_range{minimum_price{'
           'regular_price{value} final_price{value}}}}}}') % json.dumps(q)
    url = 'https://www.tntsupermarket.com/graphql?query=' + urllib.parse.quote(gql)
    text = fetch(url, headers={'Accept': 'application/json', 'Store': 'default'})
    data = json.loads(text)
    items = products_in(data)
    page = f'https://www.tntsupermarket.com/eng/search.html?query={urllib.parse.quote(q)}'
    return page, items, f'{len(text)} bytes'


def saveon(q, cfg):
    sid = cfg.get('saveon_store_id') or ''
    if not sid:
        sid = saveon_find_store()
    url = (f'https://storefrontgateway.saveonfoods.com/api/stores/{sid}/search'
           f'?q={urllib.parse.quote(q)}&take=24&skip=0')
    text = fetch(url, headers={'Accept': 'application/json', 'Origin': 'https://www.saveonfoods.com',
                               'Referer': 'https://www.saveonfoods.com/'})
    items = products_in(json.loads(text))
    return f'https://www.saveonfoods.com/sm/pickup/rsid/{sid}/results?q={urllib.parse.quote(q)}', items, f'store {sid}'


_saveon_sid = None


def saveon_find_store():
    """Find a Save-On-Foods store near V5K (East Vancouver) from their store list."""
    global _saveon_sid
    if _saveon_sid:
        return _saveon_sid
    text = fetch('https://storefrontgateway.saveonfoods.com/api/near/49.2797/-123.0436/10/50/stores',
                 headers={'Accept': 'application/json', 'Origin': 'https://www.saveonfoods.com'})
    data = json.loads(text)
    stores = data.get('items') or data.get('stores') or data if isinstance(data, (dict, list)) else []
    if isinstance(stores, dict):
        stores = list(stores.values())
    for s in stores if isinstance(stores, list) else []:
        if isinstance(s, dict):
            sid = s.get('retailerStoreId') or s.get('id') or s.get('storeId')
            if sid:
                _saveon_sid = str(sid)
                return _saveon_sid
    raise RuntimeError('could not find a Save-On-Foods store id (set saveon_store_id in config.json)')


STORES = [
    ('superstore', 'Superstore', loblaw('realcanadiansuperstore.ca')),
    ('nofrills', 'No Frills', loblaw('nofrills.ca')),
    ('loblaws', 'Loblaws City Market', loblaw('loblaws.ca')),
    ('tnt', 'T&T', tnt),
    ('walmart', 'Walmart', walmart),
    ('saveon', 'Save-On-Foods', saveon),
]

_cache, _lock = {}, threading.Lock()


def search(q, fresh=False):
    q = ' '.join(q.split())[:80]
    key = q.lower()
    with _lock:
        hit = _cache.get(key)
    if hit and not fresh and time.time() - hit['fetched'] < CACHE_SECONDS:
        return hit
    cfg = load_config()

    def one(store):
        sid, name, fn = store
        if sid in cfg.get('disabled', []):
            return sid, {'name': name, 'status': 'off', 'items': []}
        t0 = time.time()
        try:
            url, items, note = fn(q, cfg)
            return sid, {'name': name, 'status': 'ok' if items else 'empty', 'items': items, 'url': url,
                         'note': note, 'seconds': round(time.time() - t0, 1), 'fetched': time.time()}
        except Blocked as e:
            return sid, {'name': name, 'status': 'blocked', 'error': str(e), 'items': []}
        except Exception as e:
            return sid, {'name': name, 'status': 'error', 'error': f'{type(e).__name__}: {e}'[:200], 'items': []}

    with ThreadPoolExecutor(max_workers=len(STORES)) as ex:
        results = dict(ex.map(one, STORES))
    out = {'query': q, 'fetched': time.time(), 'stores': results, 'order': [s[0] for s in STORES]}
    with _lock:
        old = _cache.get(key)
        # Keep last good prices for a store that failed this time, marked stale.
        if old:
            for sid, r in results.items():
                o = old['stores'].get(sid)
                if r['status'] in ('blocked', 'error') and o and o.get('items'):
                    r['items'], r['stale_from'] = o['items'], o.get('fetched')
        _cache[key] = out
    return out


# ---------------------------------------------------------------- web server
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/search':
            qs = urllib.parse.parse_qs(u.query)
            q = (qs.get('q') or [''])[0].strip()
            if not q:
                return self.send(400, '{"error":"empty search"}', 'application/json')
            return self.send(200, json.dumps(search(q, fresh='fresh' in qs)), 'application/json')
        name = 'index.html' if u.path in ('/', '') else u.path.lstrip('/')
        path = os.path.realpath(os.path.join(WEB, name))
        if not path.startswith(os.path.realpath(WEB)) or not os.path.isfile(path):
            return self.send(404, 'not found', 'text/plain')
        ctype = {'html': 'text/html; charset=utf-8', 'js': 'text/javascript', 'css': 'text/css'}.get(name.rsplit('.', 1)[-1], 'text/plain')
        with open(path, 'rb') as f:
            self.send(200, f.read(), ctype)


def selftest(term):
    print(f'Self-test: searching "{term}" at each store (one request each)...\n')
    r = search(term, fresh=True)
    for sid in r['order']:
        s = r['stores'][sid]
        print(f"== {s['name']}: {s['status'].upper()}  {s.get('note', '')} {s.get('error', '')}")
        for it in s['items'][:3]:
            print(f"   {it['name'][:60]} | {it['size']} | ${it['price']:.2f}" + (f" (was ${it['was']:.2f})" if it.get('was') else ''))
    print('\nCopy everything above and paste it to Claude.')


def main():
    if len(sys.argv) > 1 and sys.argv[1] == 'selftest':
        return selftest(' '.join(sys.argv[2:]) or 'cheez-it')
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'Grocery Compare is running at http://localhost:{PORT}')
    os.system(f'termux-open-url http://localhost:{PORT} >/dev/null 2>&1 &')
    print('Leave this window open while you shop. Press Ctrl+C to stop.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
