# Vancouver grocery price compare

A free phone page that compares grocery prices across Vancouver stores per 100 g.
Page: https://wonkylemons.github.io/van-grocery-price/

## How it works
1. Type an item on the page and tap **Compare**.
2. The page opens each store's own search for that item, in your phone's browser.
3. On each store page, tap the **grab** bookmark. It reads the prices already on
   your screen and brings them back. The page then opens the next store.
4. The page shows the best value per 100 g (🏆), the cheapest match per store,
   sale prices, and how old each price is (⚠ after 3 hours).

Stores: Real Canadian Superstore, No Frills, Loblaws City Market, T&T, Walmart, Save-On-Foods.
Everything is saved only in your phone's browser. No server, no logins, no personal data.

## Why not automatic?
Step 0 tested automatic lookups from GitHub's cloud machines (see `step0/`):
Loblaw sites (Superstore, No Frills, Loblaws) worked briefly, then returned "Access Denied";
Save-On-Foods, Walmart and T&T block automated access; Costco's robots.txt disallows search;
Voila (Safeway online) does not serve BC. We do not try to get around blocks, so prices are
read only from pages a person is viewing.

## Files
- `docs/` – the GitHub Pages site (`index.html`, `app.js`, `style.css`)
- `docs/grab.js` – source of the bookmark; `npm run build` makes `docs/bookmarklet.txt`
- `step0/` – the feasibility tests (manual workflows only)
