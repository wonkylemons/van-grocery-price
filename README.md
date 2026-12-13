# Vancouver grocery price compare

Hobby project: compares grocery prices at Vancouver stores, per 100 g.
Runs only on free tiers (GitHub Actions + GitHub Pages). No logins, no personal data.

## Politeness rules
- Respect each store's robots.txt.
- At most one request every few seconds, small item list only.
- Identifies itself in the user agent as `VancouverGroceryCompare`.
- If a site blocks us, we stop. We never try to get around blocks.

## Status
- **Step 0 (feasibility):** `step0/feasibility.mjs`, run by hand via the
  "Step 0 feasibility test" workflow (Actions tab → Run workflow).
- Save-On-Foods, Walmart, Costco, T&T: manual entry.
