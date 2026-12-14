# Vancouver grocery price compare

Type an item on your Android phone; your phone fetches prices from Superstore, No Frills,
Loblaws City Market, T&T, Walmart and Save-On-Foods and compares them per 100 g.

- Setup guide (open on your phone): https://wonkylemons.github.io/van-grocery-price/
- Runs in Termux on the phone (`phone/grocery.py`, Python standard library only) and serves
  the results page at http://localhost:8765. No server, no account, no personal data.
- One request per store per search; results cached 15 minutes; a store that fails keeps its
  last known prices, marked with their age.

Why on the phone? The stores refuse requests from cloud computers (GitHub Actions was blocked),
but answer normal requests from a home or mobile connection.

Commands in Termux: `grocery` (start), `grocery selftest` (check stores), `grocery-update` (update).
