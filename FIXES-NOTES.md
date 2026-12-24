# FinPath — Fixer pass notes (Agent 7)

Fixer pass on 2026-10-24. **These changes are local only. Nothing has been committed or pushed.**
I only edited `index.html`. I didn't touch `sw.js`.
I checked the syntax of all 3 inline `<script>` blocks with `node --check`, and each one passed.
I also ran a quick node test of `sanitizeSharedList` and `escapeHtml` against an XSS payload, negative shares, Infinity and a non-array input. Each bad input was rejected or escaped.

## What changed (index.html, approximate line numbers after the patch)

| # | Fix | Where |
|---|-----|-------|
| P0 XSS | Added `isValidTicker()` (`/^[A-Z.\-]{1,10}$/`, a hoisted function) and `sanitizeSharedList()`. These require positive, finite share counts (no more than 1e9), at most 100 rows, and no duplicate tickers. `handleSharedLink` rejects bad `#p=` payloads straight away (it cleans the hash and shows a toast). `importShared` validates the list again and skips holdings that have no live price. The shared-list modal escapes ticker and share values. | ~5831–5880 |
| P0 XSS | `escapeHtml()` now wraps the ticker, company and share values in the portfolio rows (`renderPortfolio`), in `renderAlerts` (both the Gold and non-Gold paths, including `adv.action` and `adv.text`) and in the paper-positions list | ~3761, ~3805, ~3818, ~5390 |
| P0 XSS (defense in depth) | `loadFromDB` drops holdings with an invalid ticker or share count, whether they come from localStorage or from Supabase rows | ~3612–3621 |
| P0 fake charts | Removed the `Math.random` random-walk fallbacks in `renderPortfolioChart` and `renderDetailChart`. A new `chartUnavailable()`/`chartAvailable()` pair hides the canvas and shows the message "Chart unavailable — historical price data isn't available right now…" | ~3861–3895, ~3964 |
| P0 fake charts | The Gold hourly modal (`openHourly`) no longer simulates hourly values. It says plainly that hour-by-hour data isn't available on the current data plan and shows only the live value and today's change. | ~3913 |
| P1 Gold bypass | Deleted the `onAuthStateChange` block that set `IS_GOLD=true` on `?gold=success`. Gold is now granted only through `checkGoldStatus` (the `gold_users` table) or `verifyStripeSession` (the `payments` table). | ~4004 |
| P1 Search | `handleSearch` now searches every key in `COMPANIES` (so BTC, ETH, SOL, DOGE, UBER, SHOP and the rest are all reachable), returning up to 12 results. A query with no results shows a "No matches" empty state. A match with no quote shows "Price unavailable" instead of disappearing. **I did not change POP, COMPANIES or SECTORS. Coder A owns those.** | ~3644–3670 |
| P1 Price guards | `openAddShares` treats a missing, stale or zero quote as "price unavailable". `confirmAdd` blocks the add or buy when there is no valid price. Adding to an existing holding now uses a weighted-average `buyPrice`, the same way `paperBuy` does. `paperBuy` rejects a price or share count that is ≤0 or not a finite number. `paperSell` is now async: it clears the cache entry, waits for a fresh `fetchQ`, and blocks the sale if the quote is stale or missing. | ~3681–3706, ~5412–5440 |
| P2 Counts | `LESSONS` has a sparse hole at index 15 (a stray `,` on its own line at ~2613), so `LESSONS.length` was 35 even though there are 34 real lessons (20 free and 14 Gold). The progress label, the progress bar and the certificate milestone now use `LESSONS.filter(Boolean).length`. I left the hole in place on purpose, because lesson progress is keyed by index and removing it would shift saved progress for lessons 16 and later. I changed "15 Gold lessons" and "15 premium lessons" to **14**. The "34 lessons" meta text was already correct. | ~1761, ~3112, ~3128, ~3314 |
| TODO markers | Added `TODO(siddharth)` above `const FK` (rotate the key and move it behind a proxy) and above the Stripe **test** Payment Link (swap it for the live link). I added no new keys or URLs. | ~2311, ~3381 |

## Blocked on Siddharth (dashboards only, nothing to code here)
1. **Stripe live Payment Link.** Replace `https://buy.stripe.com/test_…` in `openGoldPayment()` with the live link. In the live Payment Link settings, set the after-payment redirect to `https://finpathdev.github.io/FinPath/?gold=success&session_id={CHECKOUT_SESSION_ID}`. Without that, `checkPaymentReturn` never sees a `session_id`, and paying users won't get Gold until `gold_users` is updated.
2. **Finnhub key.** The current key (`d8pn…`, redacted) is public in the repo, so treat it as leaked. Rotate it in Finnhub. Ideally, proxy `/quote` and `/stock/candle` through a Supabase Edge Function so the key never ships to the browser. Candle (history) calls appear to fail on the current plan, which is why the charts now say "unavailable".
3. **Supabase webhook and tables.** Check these in the dashboard:
   - The Stripe webhook (Edge Function or other) writes **both** of these:
     - `payments` (`session_id`, `user_id`, `status='paid'`), which `verifyStripeSession` reads
     - `gold_users` (`user_id`, `active`), which `checkGoldStatus` reads
   - One code comment mentions `profiles.is_gold`, but the code actually reads `gold_users`. Decide which table is the source of truth, then make the webhook and the code agree.
   - **RLS:** `gold_users` and `payments` should allow SELECT only where `user_id = auth.uid()` and should allow **no** INSERT or UPDATE from the anon or authenticated roles (only the service role). `portfolio` should allow SELECT, INSERT, UPDATE and DELETE only on the user's own rows.
   - How the webhook links a Stripe customer to a Supabase user (for example, by email or `client_reference_id`).

## Hunter bugs NOT fixed in this pass
- The Stripe live-link swap, Finnhub key rotation or proxy, and the webhook and RLS checks listed above.
- I didn't expand COMPANIES, SECTORS or POP. That's Coder A's job, and my search fix will pick up new keys automatically.
- The search doesn't accept arbitrary tickers that aren't in `COMPANIES` (for example, through Finnhub symbol search).
- Other `innerHTML` sinks that render only static or trusted data (news headlines are already escaped, but `n.url` goes into `href` unvalidated, so a `javascript:` URL from the API is a theoretical risk). I didn't do a full app-wide audit of `innerHTML`.
- `renderPortfolio` still shows a stale or `buyPrice` value when a quote fails, without labelling it as stale.
- `fetchCandles` doesn't use the `CRYPTO` symbol map, so crypto charts always show "unavailable".
- The stray `,` hole in `LESSONS` itself. Removing it needs a progress-index migration.
- The share-link URL is hardcoded to the GitHub Pages origin.

## Coder A — stocks
- COMPANIES expanded (GOOG, CVX, BABA, AVGO, LLY, WMT, MA, COST, AMD, MU, NFLX, ORCL, PLTR, PG, HD, BAC, ABBV, MCD, PEP, DIS, NEE, LIN, PLD + 8 ETFs: VOO, VTI, SPY, QQQ, IWM, SCHD, VT, BND); GOOGL relabelled "Class A".
- Added `ETFS` Set; `POP` is now an explicit array (incl. VOO/QQQ/SPY/AVGO) instead of `Object.keys(COMPANIES).slice(0,14)`.
- SECTORS replaced: UBER → Industrials; GOOG/CVX/BABA + all new names; ETFs → "Index Fund"; new Utilities/Materials/Real Estate sectors.
- handleSearch: searches all COMPANIES keys, ranks exact > prefix > name match, allows a typed unknown ticker matching /^[A-Z.]{1,6}$/, "No matches" empty state kept (Fixer's).
- Search results show "(last known)" when a quote is stale.
- AI_INSIGHT: added VOO, QQQ, AVGO, LLY (neutral, educational).
- Copy: meta/og/twitter "live billionaire trades" → "the latest billionaire 13F trades"; globe header "Live market pulse" → "Global exchanges"; globe city fake % values → "—" (neutral colour); Gold gate "all 19 investor moves" → `${MOVES.length}`; earnings error no longer mentions a Finnhub upgrade.
- Screener: universe = COMPANIES minus crypto/ETFs; uncached metric calls throttled 1100 ms; metric cache now 24h in localStorage (`fp_metric_cache`); sector dropdown hides Crypto/Index Fund.
- Demo portfolio diversified: VOO×2, AAPL×3, JPM×2, KO×5, LLY×1.
- Chart Math.random fallbacks were already removed by Fixer — not touched.

## Coder B — content/pricing
- Roth IRA lesson (Tax Basics): "Limit $7,000 per year in 2026" → "The IRS limit is $7,500 per year in 2026 (higher if you are 50 or older)." The 401(k) text gives no dollar limit, so I left it (the 2026 limit is $24,500 if one is ever added).
- Gold pricing card: removed the "or $39.99/year — save 33%" line, which had no checkout behind it. It now says "Billed monthly · annual plan coming soon". $4.99/mo is still the only plan you can buy. I didn't add or change any Stripe URL.
- Safety Net card: "4–5% APY" → "~3–5% APY (rates vary)".
- Terms ("Last updated: July 2026"): not changed.
- Added a short README.md (what FinPath is, plans, stack, how to run it locally, disclaimer, support@finpath.app).
- TODO(siddharth): once annual Stripe checkout exists, put the annual price back on the card at index.html around line 1771, and in the README.

## Coder A — 13F Q2 2026
- `MOVES` replaced verbatim with /workspace/agent2/moves.js (with its source comment header): 50 moves, 6 investors (Buffett, Ackman, Tepper, Druckenmiller, Li Lu, Klarman), all dated Q2 2026.
- New `INVESTORS` const (unique investors from MOVES) drives the Gold filter tabs, the screener "Guru-owned" dropdown (now populated in JS) and the deep-analysis `gurus` tally.
- Hero: copy now says the latest 13F trades from 6 legendary investors; stat "3 Billionaires you can copy" → "6 Legendary investors tracked".
- Landing investor preview: title → "What legendary investors just reported"; subtitle → Q2 2026, as of June 30, filed Aug 14, next after Nov 16 (dropped "the moment they drop"); cards → WB Alphabet ADD 83%, BA Visa BUY, DT Amazon ADD 15.7%, plus a 4th SD Natera ADD 4% card (grid is auto-fit).
- Copy that named only Buffett/Ackman/Tepper (how-it-works, Gold feature card, both pricing bullets, Gold page hero, Gold gate, guru-alignment empty state) → 6 legendary investors. "See billionaire moves" CTA → "See investor moves".
- Added a 13F disclaimer under the Investor Moves grid (45-day delay, long U.S. positions only, educational).
- AI_INSIGHT MSFT/GOOGL/AMZN/META and AI_ADVISOR GOOGL/AMZN: replaced the stale "tripled / this quarter / just bought" lines with Q2 2026 facts.
- "What Billionaires Actually Invest In" lesson: refreshed the Buffett/Ackman/Tepper holdings to Q2 and added short Druckenmiller, Li Lu and Klarman sections.
- COMPANIES + SECTORS: added TSM, BA, NTRA, STM, PDD, EWBC, ELV, GPC, CME, HHH, QSR, SPGI, LEN, KR, STZ. ETFS set unchanged.
- sw.js CACHE → finpath-v5.

## 2026-10-24 — Live prices outage diagnosis + polish pass (finpath-v6)
**Root cause of "no live prices":** the Finnhub key `FK` in index.html (`d8pn5n…d7g`) is rejected. Finnhub returns
`HTTP 401 {"error":"Invalid API key."}` for AAPL, SPY and BINANCE:BTCUSDT (tested 2026-10-24 from the box with Origin
https://finpathdev.github.io). CORS is fine (`access-control-allow-origin: *`), and symbol mapping is fine. The price-guard/stale
logic didn't cause this; it was masking the failure. Every quote came back with no `c`, so rows fell back silently.
- **TODO(siddharth):** create a new free key at https://finnhub.io/dashboard and replace `FK` (TODO comment added there).
  Better: proxy it via a Supabase Edge Function. No replacement key was invented.

**Outage UX**
- New `apiKeyInvalid()`: on a 401, a red "Market data unavailable" banner (dismissible) shows right away. `fetchQ` stops
  calling Finnhub (it serves last-known/`null`). The scheduled SPY retry stops, the WebSocket is closed and its 6s reconnect
  loop is disabled, and the green `.live-dot`s turn grey (`.is-offline`).
- Market pulse and sector heat map now show an explicit "Market data unavailable" message instead of an empty grid.
  Pulse tiles show a "last known" flag on stale quotes. The Markets pulse subtitle changed to "live when market data is available".
- Portfolio rows: a `price-flag` badge reads "no live price" (valued at cost basis) or "last known" (stale quote).

**Polish**
1. `renderMoves`: photo, investor, stock, ticker, notes, amount and date now go through `escapeHtml`. `getActionBadge` escapes its label too.
2. Portfolio stale badge (see above).
3. Hash router: `ROUTES = home|portfolio|lessons|gold|markets|legal`. `showPage` pushes `#page` (home → clean path) and never touches
   `#p=` share links. `routeFromHash` runs on load, `hashchange` and `popstate`. Back/forward works, and `#p=` links still open the import modal.
4. `renderSearchResults` priced branch: `COMPANIES[t]` is now escaped.
5. Added `robots.txt` and `sitemap.xml` (https://finpathdev.github.io/FinPath/). Note: crawlers only read robots.txt at the domain root,
   so for a project page submit the sitemap in Google Search Console.
6. Markets header: "Live market pulse…" → "Market pulse (live when data is available)… Some figures are reference snapshots".
7. New badge styles: `badge-sold` (red), `badge-put` (orange) and `badge-new`. "Sold out" and "New put (bearish)" no longer use the generic reduce style.
- sw.js CACHE → finpath-v6. The Stripe test link was not changed.
- Verified: `node --check` on all 3 inline scripts and on sw.js. A headless Chrome smoke test showed the banner on a 401, the pulse message,
  the #markets deep link, pushState plus Back, hashchange, the #p= modal and the portfolio "no live price" flag, with no page errors.

## 2026-10-25 — Finnhub key rotation
- Replaced the dead (401) Finnhub key in index.html with a new free key; live quotes, candles, news and WebSocket restored.
- sw.js CACHE → finpath-v7 so clients fetch the new HTML.

## 2026-10-25 — Polish pass: speed, link safety, privacy, PWA (finpath-v8)
- **Faster first load:** removed the render-blocking `js.stripe.com/v3` script from `<head>`. It wasn't used, because Gold checkout opens a hosted Payment Link via `window.open`. That's one less third-party script on every page view. The Stripe **test** Payment Link was not changed (live link still deferred).
- **News link safety:** new `safeUrl()` lets through only `http(s)` URLs, HTML-escaped. It's used for news-card links and images (`loadNews`) and "Why it might be moving" headlines (`loadWhyMoved`), so a bad feed item can't inject `javascript:` URLs or break the markup. Both now check `r.ok` and drop items with no URL or headline. News images use `decoding="async"` and `referrerpolicy="no-referrer"`.
- **Privacy:** the legacy `?user=<email>` URL param is now ignored and removed from the address bar. Before, it was saved as `fp_uid` in localStorage and stayed in any copied link. Any old `fp_uid` that looks like an email is cleared. (`UID` isn't used by cloud sync; signed-in sync uses `currentUser.id`.)
- **Shared portfolio links:** links are built from the current origin/path, so they work on previews and localhost too (falls back to the main site). The preview modal marks holdings with no price as "no price" instead of silently counting $0, and the total says how many have no price. A plain-English note explains that links hold tickers and share counts only, and that a shared portfolio is a snapshot, not a recommendation. Esc now closes this modal (and any other id-less overlay) and clears `#p=`. Late quote responses after closing no longer throw an error.
- **PWA manifest:** the description is honest now: "latest 13F filings… live prices when available" instead of "live billionaire trades / real-time". Also added `id`, set `orientation: any` (tablets/landscape), renamed the shortcut to "Investor Moves" (13F, 45-day delay) and added a Markets shortcut.
- **Offline:** the SW precaches the maskable icon, apple-touch icon and logo mark (dropped og-image, which only crawlers need). Google Fonts CORS responses are now runtime-cached, so offline lessons keep their typography. `CACHE` → `finpath-v8`.
- Verified: `node --check` on all 3 inline scripts and on sw.js, and manifest JSON parses. Finnhub AAPL quote with the current FK → HTTP 200. Headless Chrome on the `#p=` link with `?user=`: the modal rendered with the new note, with no page errors.

**Deferred / for Siddharth**
- The Finnhub key is still client-side, as before. A Supabase Edge Function proxy is the real fix and is out of scope for a static pass.
- Gold status checks the `gold_users` table, payment verification checks `payments`, and comments mention `profiles.is_gold`. Make sure the Stripe webhook writes the tables the client reads before going live.
- Stripe live Payment Link: still deferred.

## 2026-10-25 — 13F freshness + beginner clarity pass (finpath-v9)
**Data review:** `MOVES` still has the latest public 13F data, for Q2 2026 (positions as of Jun 30, filed Aug 13–14). The Q3 2026 deadline is Nov 16, 2026 (45 days after Sep 30, rolled to a business day), so there are no newer filings yet. MOVES was **not** changed and nothing was invented. COMPANIES covers every MOVES ticker. When Q3 filings land, refresh `MOVES` and the new `F13` constant (quarter / asOf / filed / nextQuarter / nextDue).

**Investor Moves (Gold page)**
- Freshness line computed from `F13`: "Latest available data: Q2 2026… Q3 filings due by Nov 16, 2026 (in N days)". Once the deadline passes it switches to an honest "Q3 filings are now due/out — moves below are still Q2 until reviewed". The landing-page 13F subtitle (`#landing13fNote`) switches the same way.
- New collapsible explainer, "How to read these investor moves": what a 13F is, BUY/NEW/ADD/REDUCE/SOLD OUT/HOLD, what "$37.8B — 12.6%" means, and why the 45-day delay means these are ideas to research, not trades to copy.
- Fixed a dead UI piece: move cards showed a pointer cursor but did nothing on click. Clicking a card (or pressing Enter/Space) now expands it to show the full note, which was cut off at 2 lines. It has role=button and aria-expanded.
- "+ Track TICKER" button on each card opens Add-stock search with the ticker filled in.

**Markets**
- New market-status chip next to Market pulse ("Market open / Pre-market / After hours / Market closed"), worked out in New York time with `Intl` (`usMarketStatus()`). Exchange holidays aren't modelled.
- The pulse note no longer says "Broad market is having a strong day" on weekends or overnight. When the market is closed it says so and describes the last session in the past tense.
- `isMarketHours()` (refresh cadence) now uses the accurate ET status instead of a fixed UTC window, which used to drift by an hour across DST.
- Each pulse tile shows its ticker and a one-line beginner description (e.g. SPY = 500 of the largest U.S. companies). The section subtitle explains what an index ETF is.

**Portfolio**
- The empty state is now a beginner on-ramp: a short explanation plus three choices (demo portfolio, add a stock, practice with paper money), and a note that the demo is a sample, not a recommendation.

- sw.js CACHE → finpath-v9. The Stripe test link was not changed.
- Verified: `node --check` on all 3 inline scripts and on sw.js. Finnhub AAPL → 200. Headless Chrome check (Gold forced on in a temp copy only): freshness line + explainer rendered, the card expanded (aria-expanded=true), Track filled search with "KO", the Markets chip showed "Market closed" on a Sunday with ticker/description tiles, the new portfolio empty state rendered, no page errors.

## 2026-10-25 — Crypto candle symbol wiring (finpath-v10)
Market data only. No Stripe, 13F, lesson, or pricing edits. Rebased onto the 13F freshness pass above; that pass's notes and MOVES content are unchanged.

- `fetchCandles` called `/stock/candle` with the raw ticker. Quotes already remap BTC/ETH/SOL/DOGE through `CRYPTO` to `BINANCE:*USDT`; candles did not. Verified the same day: raw `BTC` quotes at ~$36 and raw `ETH` at ~$23 (different listings). `BINANCE:BTCUSDT` / `ETHUSDT` / `SOLUSDT` / `DOGEUSDT` are the live coins (~$80.6k / ~$2,355 / ~$102 / ~$0.077).
- Finnhub crypto history is `GET /crypto/candle?symbol=BINANCE:BTCUSDT` (resolutions `1, 5, 15, 30, 60, D, W, M`), not `/stock/candle`. Docs mark both stock and crypto candles as premium. `fetchCandles` now picks `/crypto/candle` when `CRYPTO[t]` is set and otherwise `/stock/candle`, and encodes the symbol the same way `fetchQ` does. A non-OK response (the free key returns HTTP 403 `You don't have access to this resource.` for AAPL, BRK.B, and every crypto candle tried, daily and 5-minute) still returns null, so the existing "Chart unavailable" state stays. No synthetic series.
- `BRK.B` and `BRK-B` both returned the same live quote, so nothing remaps class shares. Market pulse and the sector heat map go through `fetchQ` with plain ETF tickers (SPY, QQQ, DIA, sector ETFs) — no crypto gap. `stock/metric` and `company-news` are stock endpoints; the screener and dividend card already skip crypto, and an empty headline list stays hidden. Not remapped onto `BINANCE:*`.
- WebSocket subscribe already sent the exchange pair; unsubscribe sent the raw ticker (`BTC`), so a crypto unwatch never left the socket. Unsubscribe now uses `finnhubSymbol` too.
- `index.html` is a precached shell asset, so sw.js `CACHE` goes `finpath-v9` → `finpath-v10`. It is not rolled back.

## 2026-10-25 — Bug hunt + fixes (finpath-v10)
**Scan results:** every inline handler (`onclick` / `oninput` / …) calls a function that exists. `innerHTML` writes were checked for unescaped data.

**Fixed**
1. **Stored XSS in Savings Goals:** the goal name went into `innerHTML` raw (goal card and milestone toast). Typing `<img src=x onerror=…>` as a name ran script on every Portfolio visit. Now escaped. Also escaped tickers in the transaction history and price-alert list (they come from localStorage, so they shouldn't be trusted).
2. **Goal validation:** rejects a target of $0 or less, a deadline in the past, or a name over 60 characters. "Add to goal" uses `isFinite`, guards a missing index, and handles older goals with no `hit` map (that used to throw). Deleting a goal now asks for confirmation first.
3. **Gold honesty, "AI Suggestions":** the "instructions" textarea was fake. The output said "Taking into account your instruction… suggestion adjusted accordingly" while nothing changed, and the instruction was also injected unescaped. The textarea and that sentence are removed. The disclaimer now says suggestions are rule-based educational notes, not a live AI. The Gold pricing bullets "AI buy/hold/sell suggestions with full reasoning / Give AI specific trading instructions / Priority alerts and notifications" became "Buy/hold/sell suggestions with plain-English reasoning (rule-based, educational)" and "Holding alerts with the reasoning behind each suggestion". The feature-card copy was updated the same way. This now matches the Legal page, which already called it rule-based. No Stripe or payment code was touched.
4. **NaN P&L:** `runAI`, the portfolio analytics and the deep-analysis valuation used `q.c` even when a cached quote had no price. They now fall back to cost basis unless `q.c` is a finite number > 0.
5. **Market holidays:** `usMarketStatus()` now knows the NYSE 2026–2027 full-day holidays and 1 PM ET early closes (source: nyse.com/markets/hours-calendars). On those days it shows e.g. "Market closed — closed today for Thanksgiving" and "Open · closes 1 PM ET". `NYSE_HOLIDAYS` needs extending each year (TODO in code).
6. **Lessons nav:** clicking "Lessons" while reading a lesson now closes the lesson and shows the list. Before, nothing visibly happened.
7. **Accessibility:** new `a11yLabelFields()` links sibling `<label>Text</label><input id>` pairs with `for` (screener, backtest, calculators, parent-consent form). It also gives unlabeled fields an `aria-label` from their placeholder (login email, goal name/target, price alert). A debounced MutationObserver re-applies this to calculators rendered later.
- sw.js CACHE → finpath-v10.
- Verified: `node --check` on all 3 inline scripts and on sw.js. Finnhub AAPL → 200. Headless Chrome on a temp copy: the goal-name payload rendered as text (did not run); 13 labels linked; runAI output had no instruction text and no textarea; Thanksgiving 2026 → closed (holiday), Nov 27 2026 at 1:30 PM ET → after hours (early close), Mon Oct 26 at 11 AM ET → open; Lessons nav closes an open lesson; no page errors.

**Documented, not changed — Gold backend mismatch (for Siddharth)**
- `checkGoldStatus()` reads **`gold_users`** (`user_id`, `active`).
- `verifyStripeSession()` reads **`payments`** (`session_id`, `user_id`, `status='paid'`), then re-checks `gold_users`.
- Code comments say the webhook flips **`profiles.is_gold`**, but no client code reads that column.
- So a real purchase only unlocks Gold if the Stripe webhook (server side) writes **both** a `payments` row (status `paid`, keyed by Checkout `session_id` and the Supabase `user_id`) **and** an active `gold_users` row. If it only sets `profiles.is_gold`, paying users won't get Gold. Also, a Payment Link only sends `session_id` back when its success URL includes `?gold=success&session_id={CHECKOUT_SESSION_ID}`. Check this before switching to the live link. RLS must stop clients from writing either table.

**Deferred**
- Finnhub key is still client-side (proxy out of scope). The 13F refresh waits until after Nov 16, 2026. The live Stripe link is still deferred.
- The cached ticker-tape row can show prices up to 5 minutes old with no "last known" flag during an outage (minor).

## 2026-10-25 — Beginner learning pass (finpath-v11)
1. **Beginner path:** a "New to investing? Start here" card at the top of Lessons. It's a fixed order of 6 existing free lessons: stock market basics → compound interest → emergency fund → budgeting → inflation → money psychology. It shows a done count, ✓ marks and a "Continue: …" button, and hides while you search. No new lesson content was written.
2. **Lesson UX:**
   - Each lesson card shows an estimated read time (about 200 words per minute).
   - Lesson pages show "Lesson N of 34 · ~X min read · Free/Gold" at the top and Previous/Next buttons at the bottom. Free users skip past Gold lessons. Next turns primary once the lesson is marked complete.
   - Closing a lesson refreshes the list, so checkmarks and the path update.
   - Lesson cards and glossary terms now open with the keyboard (role=button + tabindex + a global Enter/Space handler).
3. **Glossary:**
   - 15 beginner terms added (stock, ticker, portfolio, brokerage account, expense ratio, dollar cost averaging, Roth IRA, 401(k), emergency fund, inflation, bond, credit score, net worth, 13F), for 28 in total.
   - A browsable "📖 Glossary" section sits under the lesson grid.
   - `glossaryWrap` now makes a single pass over the text, so one term can no longer match inside the markup added for another. Popups escape their text.
4. **Onboarding:**
   - New 4th card, "Good to know": not advice, notes are rule-based, 13F filings are weeks old, paper trading is virtual.
   - The last button changed from "Browse lessons" to "Start the beginner path", which opens path lesson 1.
5. **Paper trading and demo clarity:**
   - A "Practice mode" note on Paper Trading: virtual money, no brokerage, instant fills at the latest quote with no fees, taxes or slippage.
   - The demo portfolio now shows a toast explaining the holdings are samples "bought" at today's price and are not a recommendation.
6. **Honesty: removed the remaining "AI" overclaims.** The app has no LLM or AI API calls. Everything is rule-based, so user-facing labels changed:
   - "AI Suggestions" → "Stock Suggestions (rule-based)"
   - "AI analyzer" → "Portfolio check-up"
   - "AI Alerts" → "Holding alerts"
   - "AI insight" → "Quick take (general info, not advice)"
   - "AI SUGGESTION" → "RULE-BASED SUGGESTION"
   - The landing, pricing and upgrade copy dropped "personalised AI".
   - Legal §3 is renamed "Automated ("AI") Features Disclaimer". It now says no LLM generates the content and notes the old feature name. The liability bullets are unchanged.
- sw.js CACHE → finpath-v11.
- Verified: `node --check` on all 3 inline scripts and on sw.js. Finnhub AAPL → 200. Headless Chrome on a temp copy confirmed:
  - The path card renders, then shows "1 of 6 done" after completing a lesson.
  - 28 glossary entries; no nested terms; Enter on a term opens its popup.
  - Lesson meta and the Previous/Next nav are correct; the practice note shows; the new labels appear.
  - No horizontal overflow at the narrowest headless width (500px) on home, lessons, a lesson page and portfolio. No page errors.

**Deferred:** real-device check at 320–375px (headless Chrome can't go below 500px). Per-lesson glossary links in the Gold lesson content. The 13F refresh waits until after Nov 16, 2026. Stripe live link and Finnhub proxy are still out of scope.

## Pass 5 — Mobile + PWA polish (finpath-v12, 2026-10-25)

**Shipped**
- Safe-area / notch support: `viewport-fit=cover`; sticky nav, mobile menu, page top padding, offline bar, toasts, modals, install pill and iOS tip all offset by `env(safe-area-inset-*)`.
- Mobile menu bug fix: tapping a menu link used to leave the menu open (`showPage` closed it, then the link's `toggleMenu()` reopened it). Links now call `toggleMenu(false)`; `showPage`/Escape use it too, so `aria-expanded` stays in sync.
- Menu also closes on an outside tap or Escape; hamburger gets `aria-expanded`, a 44×44 tap target, and a label that changes with its state. Menu links are 44px tall and scroll if the screen is short.
- Keyboard: nav anchors are `role=button tabindex=0`, and the global Enter/Space handler now activates `<a>` without href (it used to skip all anchors).
- ≤640px: form fields are 16px (no iOS zoom on focus); chips, tabs and the theme button get ≥40px tap targets; toasts span the screen width.
- Offline: a clearer `role=status` bar ("Lessons, the glossary and your saved portfolio still work; live prices, news and sign-in pause…") plus a "Back online" toast.
- Install: the pill copy now explains the benefit ("Opens like an app · lessons work offline · free"); `beforeinstallprompt` no longer double-counts `fp_visits`.
- sw.js: navigations are cached only under `./index.html`, and only for same-origin responses, so `?gold=success&session_id=…` / `?p=…` URLs no longer pile up in the cache. Cache bumped to `finpath-v12`.

**Verified**: node --check (3 inline scripts + sw.js); Finnhub AAPL 200; headless Chrome (500px minimum): menu open/close/outside/Escape/link tap, keyboard Enter navigation, 16px inputs, offline/online bar + toast, no horizontal overflow, no page errors.

**Deferred**
- Real-device check at 320–375px with a notch (headless can't go below 500px).
- No bottom tab bar (the hamburger menu is enough for now; adding one would be a bigger UX change).
- Gold `gold_users`/`payments` mismatch is still documented only (Stripe untouched).

## 2026-10-25 — Investor move cards (finpath-v13)
Rebased onto the mobile/PWA pass (`finpath-v12`). The freshness line, "How to read these moves" explainer, and "+ Track" button stay.

- Gold move cards split **action** (badge + colour bar) from **position size** (dollar figure) and **% of portfolio**. `parseMoveAmount` reads the existing `amount` string (`$37.8B — 12.62%`, `$0 (was $94.9M)`, `$242M notional`). `getActionBadge` styles are unchanged (sold out, put, buy, new, add, hold, reduce).
- Initials use the shared `.inv-avatar` chip (landing preview and Gold grid). Notes render in full; `escapeHtml` still covers investor, stock, ticker, notes, size, and date.
- Gold grid defaults to non-Hold moves. A secondary **Show holds** toggle (not an investor tab) reveals the unchanged positions still stored in `MOVES`. Landing preview still shows the same four real moves.
- sw.js CACHE → finpath-v13 (main was already at v12). Stripe, pricing, auth, Finnhub key, COMPANIES, SECTORS, and POP were not touched.

## 2026-10-25 — Q2 2026 MOVES accuracy audit (finpath-v14)

Checked all 50 `MOVES` rows against the SEC Form 13F-HR information tables for the quarter ended June 30, 2026 (filed Aug 13–14, 2026). Share-count changes are quarter over quarter. "% of portfolio" uses reported value divided by that filer's long-equity total, with put/call rows left out of the denominator. Baupost (CIK 1061768) and Duquesne (CIK 1536411) report info-table values in thousands of dollars; the other four report dollars. Scaled values match share count × quarter-end price. Dataroma's Q2 2026 holdings pages match these SEC aggregates, with the Howard Hughes exception below.

### Fixed
- **Druckenmiller / Delta (DAL):** reported value is $56,477,000, which rounds to **$56.5M**, not $56.6M. Weight stays 1.30% of the $4.35B long-equity book. It is a new equity buy (603,000 shares). United Airlines equity went from 262,495 to 794,795 shares (3.03×), so "also tripled" stays.
- **Tepper / Taiwan Semiconductor note:** "His biggest add of the quarter" was wrong. The TSM add is real (1,327,500 → 1,650,000 shares, +24.29%, $788.0M, 10.55%), but the Amazon add was larger by quarter-end dollars (680,000 shares, about $162M vs about $154M) and by portfolio-weight change. The new Boeing stake ($173M) was a larger new buy. Note now says he added about 24% more shares. Action, dollar amount, and weight were already right. No AI insight or lesson cited the old sentence.

### Verified correct
Portfolio totals in the `MOVES` comments match the filings: Berkshire $299.25B (CIK 1067983), Pershing Square Inc. $19.47B (CIK 2026053), Appaloosa long equity $7.47B / 13F $7.73B including puts (CIK 1656456), Duquesne long equity $4.35B / 13F $5.21B including calls (CIK 1536411), Himalaya $3.70B (CIK 1709323), Baupost $5.42B (CIK 1061768).

- **Buffett:** AAPL hold $66.0B / 22.04% (shares flat; value rose from $57.84B on price). AXP hold $51.3B / 17.14%. KO hold $32.5B / 10.86%, exactly 400,000,000 shares. BAC reduce 5.89% to 483,394,015 shares, $27.5B / 9.20%. CVX hold $14.0B / 4.67%; value fell about $3.47B from $17.46B with shares unchanged. OXY hold, same 264,941,431 shares, $12.9B / 4.30%. DAL add 43.99% (shown as 44%), $5.4B / 1.79%; Q1 was a new buy. Schedule 13G/A filed Aug 14, 2026 reports **8.7%** of Delta. LEN Class A add 29.82%, $1.19B shown as $1.2B / 0.40% (Class B is a separate $26.4M add, not in that figure). NVR was unchanged; DHI is a new 3,564-share buy ($581k). KR reduce exactly 22% (sold 11,000,000 shares), $2.2B / 0.72%. STZ sold out; Q1 value was $94.9M. Combined Alphabet (GOOGL + GOOG) is $37.76B / 12.62% and about +83% in shares, third behind Apple and American Express. The GOOGL ticker with the Class A + Class C note matches the filing.
- **Ackman:** Compared Q2 Pershing Square Inc. with Q1 Pershing Square Capital Management (CIK 1336528) plus Pershing Square Inc. The old manager filed a 13F-NT for Q2 (holdings moved). UBER add 14.58% $2.48B / 12.72% (largest). BN reduce 3.71% $2.45B / 12.58%. MSFT add 9.77% $2.32B / 11.89%. AMZN reduce 25.22% $2.04B / 10.49%. META add 20.11% $1.80B / 9.25%. QSR add 14.02% $1.87B / 9.62%. New buys: V $1.12B / 5.76%, MA $1.09B / 5.61%, SPGI $1.06B / 5.43%, NFLX $934M / 4.80%. **HHH is a Hold**, not an add: Q1 was 18,852,064 shares at the old manager plus 9,000,000 at Pershing Square Inc.; Q2 Pershing Square Inc. reports the same 27,852,064 shares ($1.99B / 10.23%) on two lines. Dataroma's "Add 47.74%" compares only the old filer's Q1 line to the combined Q2 total. The card's note is the right reading. Pershing's Aug 12, 2026 shareholder letter (linked from the Aug 13 8-K) says Alcon and ICE were initiated after June 30, and neither CUSIP is in the 13F.
- **Tepper:** AMZN add 15.74% $1.19B / 15.95%. MU reduce 41.44% $1.13B / 15.06%; value went from $562.5M to $1,125.4M with fewer shares. GOOG is Class C only (CUSIP 02079K107), add 6.77% $654M / 8.75%, no Class A row. UBER add 21.50% $555M / 7.43%. META add 54.64% $380M / 5.09% after a Q1 trim of 27.25%. NVDA add 3.64% $305M / 4.08% after a Q1 trim of 13.44%. BABA reduce 42.28% $192M / 2.57%. Q2 equity table has no PDD, JD.com, or KraneShares CSI China Internet (KWEB; Q1 was 1,080,000 shares). BA new $173M / 2.32%, plus new American Airlines. AAPL is a put, not shares: 835,000 underlying shares, reported value $241,615,600 (shown as $242M notional), excluded from the equity weight. MSFT sold out; Q1 value $33.3M (shown as $33M).
- **Druckenmiller:** NTRA add 4.01% $864.9M (shown as $865M) / 19.86%, largest equity line. TSM add 19.06% $282M / 6.47%. STM add 18.75% $232M / 5.34%. AMZN equity 45,800 → 541,600 shares (+1082.53%, shown as 1083%) $129M / 2.96%, with a separate call row (459,300 underlying shares, $109.5M notional) that is not in that dollar figure. GOOGL is new Class A only (CUSIP 02079K305), $120.2M shown as $120M / 2.76%. No Class C row.
- **Li Lu:** GOOGL and GOOG shares both unchanged; combined $1,775M (shown as $1.78B) / 47.94%. PDD add 133.53% $821M / 22.17%. BRK.B add 23.46% $555M / 14.98%. EWBC hold $358M / 9.68%. BAC sold out; Q1 value $146.2M (shown as $146M). The other five exits are OXY, H&R Block, Moody's, S&P Global, and MSCI. Q2 has 8 equity names.
- **Klarman:** AMZN add 20.04% $892M / 16.48%. ELV hold $493M / 9.11%. GOOG is Class C only, add 16.15% $485M / 8.95%, no Class A. QSR reduce 16.42% $490M / 9.04%. GPC add 88.96% (shown as 89%) $332M / 6.13%. CME new $136.7M shown as $137M / 2.52%.
- Lesson and insight copy that repeats these Q2 facts (Alphabet +83% and top-3, Li Lu ~48%, Ackman Microsoft ~10% / ~$2.3B, Tepper sold Microsoft, Amazon adds vs Ackman's trim, Meta +20% and +55%, Buffett weights, Natera ~20%) still matches the filings. No new investors and no card redesign. Stripe, pricing, auth, Finnhub, COMPANIES, SECTORS, and POP were not touched. Cache bumped to finpath-v14.

### Not added (coverage, not a wrong row)
Highlight cards are not the full 13F. Left as-is and not treated as errors: Ackman fully sold a small Alphabet stake (Q1 about $98.7M across both classes); Tepper opened a new Berkshire Class B put worth $12.5M notional; both books have other positions and exits the cards do not list.

### Could not use as a source
WhaleWisdom filer pages returned a JavaScript shell with no holdings table, so they were not used. Dataroma does not list Duquesne; that book was checked from the SEC info table only.

## 2026-10-25 — Three more Q2 2026 investors (finpath-v15)

Added 17 moves for three filers whose June 30, 2026 Form 13F-HR information tables are clean equity books. Share changes are versus each filer's own March 31, 2026 table. Weights are reported value ÷ that filer's long-equity total. None of these three tables has a put or call row. `MOVES` is now 67 rows and 9 investors. Cache is `finpath-v15`.

### Added
- **Bill Gates / Gates Foundation Trust (CIK 1166559), 5 cards, 13F total $34,424,791,932.** BRK.B reduce 13.83% (17,048,304 → 14,689,844) $7,350,651,039 / 21.35%. CAT hold, 6,353,614 shares, value $4,501,281,374 → $6,765,963,549 / 19.65%. WM reduce 3.33% (27,642,344 → 26,720,744) $5,955,519,423 / 17.30%. HD new, exactly 1,000,000 shares, $352,680,000 / 1.02%. FDXF is labeled **New spin-off**, not Buy: FedEx shares stayed 2,384,362 and FedEx Freight shares are exactly half (1,192,181), matching the June 1, 2026 one-for-two spin-off (ticker FDXF, CUSIP 314352105), value $180,019,331 / 0.52%. Berkshire + Caterpillar + Canadian National (unchanged 51,826,786 shares, 17.95%) + Waste Management = 76.25%.
- **Chase Coleman / Tiger Global Management LLC (CIK 1167483), 6 cards, equity $23,981,506,027.** GOOGL Class A only (CUSIP 02079K305) reduce 45.39% (10,631,402 → 5,805,687) $2,074,778,363 / 8.65%. AVGO reduce 51.07% (3,584,814 → 1,754,062) $662,596,921 / 2.76%. CBRS new 2,999,000 Class A shares (CUSIP 15675D103, IPO May 2026) $662,779,000 / 2.76%. INTC add 159.52% (1,638,700 → 4,252,690) $593,803,105 / 2.48%. APP sold out; Q1 value exactly $398,000,000. AMD new 674,727 shares, $391,955,662 / 1.63%.
- **Terry Smith / Fundsmith LLP (CIK 1569205), 6 cards, equity $13,648,923,682.** MTD sold out; Q1 value $717,012,379. UBER new 8,943,151 shares, $645,337,776 / 4.73%. MA new $639,458,194 / 4.68%. TSM new $548,464,789 / 4.02%. GOOGL Class A only reduce 40.01% (2,956,198 → 1,773,354) $633,743,519 / 4.64%. NFLX new $499,110,633 / 3.66%. The Mettler note also says Zoetis was sold; Q1 Zoetis value was $458,366,249 and it is absent in Q2.

Copy that said "6 legendary investors" now says 9 and names Gates, Coleman and Smith (hero, hero stat, how-it-works, feature card, both pricing bullets, Gold hero). The Gold paywall already uses `INVESTORS.length`. The portfolio check-up empty state now uses that count too. The lesson "What Billionaires Actually Invest In" has a short Q2 paragraph for each new manager. The moves disclaimer says nine managers. No Stripe, price, auth, or Finnhub edits.

### Not added to COMPANIES / SECTORS
New tickers on the cards (FDXF, CBRS, MTD, and AMD/APP/AVGO/HD/CAT/WM/INTC where they were already absent) still render, because a card reads `MOVES` fields directly. Track search already accepts a typed symbol that is not in `COMPANIES`. The market-universe lists were left to the stocks owner.

### Considered and not added
- **Michael Burry / Scion Asset Management (CIK 1649339):** no 2026 Form 13F-HR. The newest 13F is for the quarter ended September 30, 2025, filed November 3, 2025. An EDGAR search for a 2026 Scion or Burry 13F-HR returned nothing.
- **Ray Dalio / Bridgewater (CIK 1350694):** filed, but the Q2 table is about 997 positions and the largest lines are S&P 500 ETFs. That is not a short, concentrated story.
- **Howard Marks / Oaktree (CIK 949509):** filed, but the table is about 145 rows of distressed names, convertibles and ETF puts. Left out rather than pick a misleading handful.
- **Mohnish Pabrai / Dalal Street LLC (CIK 1549575):** filed August 13, 2026, and the book is real and concentrated ($326,749,980, four lines). Warrior Met Coal 1,810,831 → 1,744,050 (−3.69%, $141.5M, 43.32%), Transocean essentially unchanged (20,392,672 → 20,398,659, $99.7M, 30.53%), Alpha Metallurgical 579,738 → 517,194 (−10.79%, $85.3M, 26.11%), plus a new Kaspi stub of 1,702 shares ($150k, 0.05%). The quarter does not have four meaningful moves without padding, so he was not added.
- **Fundsmith Investment Services Ltd (CIK 1868537)** filed its own Q2 13F of overlapping names. Cards use Fundsmith LLP only, so a second reporting entity is not counted as a fresh set of buys.

## 2026-10-25 — Calculators, Gold honesty, sharing (finpath-v16)

**Shipped**
1. **Lesson calculators were blank on open (bug).** All five (compound interest, rent vs buy, 401k match, credit score, DRIP) only filled their result after you typed. `runLessonCalc()` now runs right after the lesson body renders.
2. **Calculator clarity and input safety.** Inputs are clamped through `_cv()` (negative, blank or huge values no longer give nonsense like negative years). Each result now has a one-line assumptions note. Compound interest also shows the result in today’s dollars (~3%/yr inflation). Rent vs buy dropped "strong buy signal" for neutral wording and lists its assumptions (20% down, 30-year fixed, tax/insurance/maintenance rates, what it ignores). The 401k note mentions vesting. The credit-score note says it is a teaching model, not FICO/VantageScore. DRIP notes taxes and dividend cuts. Inputs get `min="0" inputmode="decimal"` for phone keypads.
3. **Free vs Gold honesty: the "hourly breakdown".** Pricing promised "Full profit tracking with hourly breakdown", but the modal only showed one live total, because hour-by-hour history isn't on the data plan. The Gold modal now shows **today’s change by holding** (sorted by dollar impact, with % and "no price" handling), and the pricing bullets, feature card, portfolio hint, modal title and aria-label all describe that instead. Free users get a toast and the Gold page instead of a blocking `alert()`.
4. **Share a lesson deep-links to it.** `shareLesson` used to share the home page. It now shares `…#lesson/N` from the current origin, which the hash router already opens. Gold lessons show their preview/lock.
5. **Share portfolio on phones** uses the native share sheet (Android/iOS), with copy-to-clipboard kept on desktop. The import toast now explains that imported holdings use today’s price as the buy price, so P/L starts at $0.
6. **Performance:** merged the separate Caveat Google Fonts stylesheet into the main fonts request (one fewer render-blocking request).

**Verified:** node --check (3 inline scripts + sw.js); Finnhub AAPL 200; headless Chrome checked that all calculators render on open, clamping works, the share URL is `#lesson/6`, the Gold today's-change modal is sorted with a no-price row, free users are sent to Gold, there is one fonts link and no horizontal overflow. Stripe test link unchanged. `sw.js` CACHE → `finpath-v16`.

**Deferred**
- Supabase JS is still a render-blocking `<script>` pinned only to `@2`. Deferring it needs `initAuth` reordered, so it was left alone this pass.
- Real intraday/hourly portfolio history (needs a data plan with candles).
- `LESSONS[15]` is an empty slot (sparse array). Code already skips it; leaving the indices stable avoids breaking saved progress and `#lesson/N` links.
- Gold `gold_users`/`payments` mismatch: still documented only. Stripe is untouched.

## 2026-10-25 — Search, keyboard access, news, faster load (finpath-v17)

**Shipped**
1. **Lesson search actually works for phrases.** It used to match the raw lesson HTML as one exact string, so tag names (`strong`, `class`, `div`) matched almost everything, and "credit score" missed lessons that had both words apart. Now every word must appear in the title, summary, category or tag-stripped text (cached per lesson). Title hits rank first, and an `aria-live` status line reads "N lessons match …". An exact glossary term (or a prefix of 4+ letters) shows its plain-English definition above the results. No matches gets suggestions and a **Clear search** button. The input is `type="search"`.
2. **Keyboard / screen-reader access for clickable cards.** 15 static cards (logo, How-it-works, feature cards, daily-change row, screener presets) and dynamic rows (stock, watchlist, heat-map, search results) were `<div onclick>` with no role or focus. `a11yLabelFields()` now gives any non-interactive `[onclick]` element `role="button" tabindex="0"`, skipping `.modal-overlay`. The existing global Enter/Space handler activates them. The compare dropdowns and the alert-direction select got `aria-label`s (they were the only unlabelled fields).
3. **News: retry and a beginner cue.** The failure state explains why (offline or a busy free feed) and has a **Try again** button (resets `newsLoadedAt`). Under the grid there is a note: headlines come from outside sources via Finnhub, are not advice, and link to the existing lesson "How to Read a Financial News Article Without Being Misled".
4. **Supabase SDK no longer blocks first paint.** The CDN `<script>` is now `defer`. The client is made by `ensureSupabase()` in a `bootAuth()` that runs on `DOMContentLoaded` (after deferred scripts), then `initAuth()` and `checkPaymentReturn()` run in the same order as before. `sendMagicLink` also calls `ensureSupabase()`. If the CDN is blocked, the app still boots with sign-in unavailable, as before.

**Verified:** node --check (3 inline scripts + sw.js); Finnhub AAPL 200; headless Chrome checked that the Supabase client exists after boot, search ranking/status/glossary/clear works, 15/15 static cards have role+tabindex, no overlay got a role, Enter on a feature card navigates, and the news lesson link opens. Stripe test link unchanged. `sw.js` CACHE → `finpath-v17`.

**Deferred**
- `LESSONS[15]` empty slot: left on purpose. Every counter already uses `filter(Boolean)`/`lessonOrder()`, and compacting the array would shift `#lesson/N` links, saved progress keys and `BEGINNER_PATH`. That isn't worth the risk.
- Supabase CDN is still pinned only to `@2` with no SRI. Pinning an exact version + integrity hash should be done when someone can test sign-in end-to-end.
- Real-device check of keyboard focus outlines on the newly focusable cards.

## 2026-10-25 — Watchlist, alerts, compare, playground, contrast (finpath-v18)

Small client fixes only. No Stripe, Finnhub key, Q3 13F, Legal copy, or `LESSONS[15]` edits. Lessons, glossary, the Markets heat map, and watchlist empty-state tips were left alone.

**Shipped**
1. **Watchlist no longer blanks on a partial quote.** `renderWatchlist` called `toFixed` on `q.dp` whenever a quote object existed. A missing day-change threw and the whole list stayed empty. A price is shown only when `q.c > 0` and `q.dp` is a finite number.
2. **Price alerts.** `checkAlerts` ignores a quote with no timestamp or one older than five minutes. Setting an alert refuses a target the latest quote has already crossed, and refuses a duplicate that is still watching. The checker runs after `fetchQ` resolves instead of a fixed 2.5s wait. The detail form and the portfolio section say alerts only run while this FinPath tab is open.
3. **Compare stocks.** Today’s move and market cap are no longer painted green as “better.” Market cap uses M / B / T (Finnhub reports millions). Ticker headers and text cells are escaped. A short line under the table explains each measure.
4. **Strategy Playground.** Copy describes a steady yearly rate, not a historical backtest, and notes that the listed averages are hindsight. Monthly amount is clamped to $1–$50,000, years to 1–40, and the selected rate to 0–40%. A non-positive or blank input still shows the existing error.
5. **Muted text.** Dark `--muted` is `#7d8f7f`; light `--muted` is `#5a705d`. Light-theme rules that hardcoded `#546b58` now use `var(--muted)`. Page footers that hardcoded `#5a6b5c` use `var(--muted)` so they follow the theme.

**Verified:** `node --check` on the inline scripts and `sw.js`. A headless check covered the watchlist guard, alert rules, compare formatting, playground clamp and wording, and the muted CSS variables.

**Still deferred (not this pass)**
- Finnhub key stays client-side (proxy / rotation is server work).
- Live Stripe Payment Link, and the `gold_users` / `payments` webhook mismatch, are untouched.
- Q3 2026 13F refresh waits until after Nov 16, 2026. Nothing was invented.
- `LESSONS[15]` empty slot stays so saved indexes and `#lesson/N` links do not shift.
- Real intraday/hourly portfolio history, a bottom tab bar, real-device checks, and pinning the Supabase CDN with SRI are still out of scope.
- Supabase script `defer` + `bootAuth` from finpath-v17 is unchanged.

## 2026-10-25 — Bug hunter delta vs finpath-v17 (finpath-v19)

Follow-up to the v18 list above, against the delta audit (PR #9 notes only; that PR is not merged). Same branch. No Stripe Payment Link, webhook, billing, Finnhub key, Q3 13F, lesson content, glossary, heat-map features, or watchlist empty-state tips.

**Already on this branch before the delta (re-checked, left as-is)**
- **2 / 3 / 5 / 6 / 7, and the footer half of 9.** Watchlist only prints a day-change when `quoteDp` is a finite number. Price alerts ignore quotes older than five minutes, refuse a target a fresh quote has already crossed, block a duplicate that is still watching, and do not wait a fixed 2.5s. Compare does not paint Today or market cap green, escapes tickers, and formats caps as M/B/T. The playground describes a steady rate (not a historical backtest) and clamps years to 1–40, amount to $1–$50,000, and rate to 0–40%. Page footers use `var(--muted)` instead of `#5a6b5c`.

**Shipped in this pass**
1. **Lesson Back and a second `#lesson/N`.** `showPage('lessons')` no longer calls `closeLessonDetail` while the hash is already `#lesson/N`. That close used to rewrite the hash to `#lessons`, and the follow-up hash change hid the lesson Back or a pasted hash had just opened. The in-page back button still closes the detail.
2. **Sibling `dp` guards.** Search, holding alerts, the portfolio day line, pulse, and the heat map use `quoteDp`. A stub `{c:123.45, dp:null}` shows the price and omits the percent instead of throwing.
4. **Alert toast XSS.** `notify` escapes the title and body before the toast `innerHTML`. Setting an alert escapes the ticker the same way. The system notification still gets the raw string (plain text). Other toasts that pass trusted HTML are unchanged.
5. **Screener caps.** The screener used `(cap/1000)+'B'`, so 3.8e6 million rendered as `$3800B`. It now uses the same `fmtMcap` as compare (`$3.80T`, `$400M`).
8. **Light-mode green.** `#4ade80` on white is about 1.74:1. Light theme sets `.up`, `.t-up`, `.plan-free`, `.daily-up`, `.act-buy`, `.alert-pct`, and `.badge-buy` to `#15803d`. Dark mode keeps `#4ade80`.
9. **`--muted2`.** Dark `#738675` and light `#5e7264` clear small text on the page backgrounds. `--muted` is unchanged (`#7d8f7f` / `#5a705d`). Light placeholders use `var(--muted2)` instead of `#8ba28d`.
10. **Start with Gold.** The pricing-card button calls `openGoldPayment()`, same as the other upgrade buttons. The test Payment Link URL is unchanged.
11. **Honesty copy.** Founder text no longer says Investor Moves and the tracker are all free. Meta, Open Graph, and Twitter descriptions say 13F filings lag by weeks and prices show when market data is available. Legal §3 bullets describe the rule-based notes instead of an LLM. A locked holding row no longer blurs a fake “Hold ·” label.
12. **Cold `#l-*` scroll.** `routeFromHash` repeats `scrollIntoView` after layout and on `window` load, and skips the scroll if the hash has already moved on. In-app hash changes still scroll. `.legal-section` has `scroll-margin-top: 100px` so the heading clears the fixed nav.

**Verified:** `node --check` on the three inline scripts and `sw.js`. Headless Chrome, 35/35: toast XSS stays text (`window.__xss` stays 0), `{c:123.45, dp:null}` does not throw in search, holding alerts, pulse, heatmap, watchlist, or portfolio, lesson Back returns to `#lesson/0` and a pasted `#lesson/3` stays open, cold `#lesson/2` opens, “Start with Gold” calls `openGoldPayment()` and the test Payment Link is unchanged, compare shows `$3.80T` / `$400M` with Today and market cap not green, playground clamps years 500 / amount 1e20 / rate 100000 to 40 / $50,000 / 40% and does not say “would have”, light `.up` is `#15803d` (5.02:1 on white) while dark stays `#4ade80`, `--muted2` clears 4.5:1, a 3-day-old AAPL quote does not fire an “above $100” alert and a second add is blocked, and both a cold and an in-app `#l-no-fiduciary` land with the heading about 100px from the top.

**Still deferred**
- Finnhub proxy / key rotation.
- Live Stripe Payment Link, webhooks, billing, and the `gold_users` / `payments` mismatch.
- Q3 2026 13F / MOVES refresh (nothing invented; deadline Nov 16, 2026).
- `LESSONS[15]` and new lesson or glossary content.
- Real intraday/hourly history, a bottom tab bar, real-device checks, and a pinned Supabase CDN with SRI.
- Supabase `defer` + `bootAuth` from finpath-v17.

## 2026-10-25 — Markets learner cues (finpath-v18)

Shipped on main in PR #7, and kept in this branch. Market UI only. Stripe, 13F / MOVES, and lessons were not edited.

**Shipped**
1. **Sector heat map legend.** `#heatLegend` sits under the heat-map subtitle: green = up today, red = down, and a stronger swatch means a larger move. Tap-for-detail is unchanged. Sector names and holding tickers written into the detail line are escaped.
2. **Watchlist empty state.** An empty list used to set `#watchWrap` to `display:none`. It now stays visible with a short note: star a name from search (+ Add stock); browse on Markets first if you want, then star it there. Stocks you already hold stay under Your stocks.
3. **Pulse tiles when a quote is missing.** A failed quote no longer drops the tile. The tile still shows the index name, ticker, and the existing one-line “why this index,” plus “Price unavailable.” A saved quote still shows the number with the existing “last known” flag. No stand-in prices.
4. **Rate-limit copy.** HTTP 429, 403, 503, or an error body about a limit uses a busy-feed banner: last known prices may show, and retry is automatic. A rejected key (401) still uses `apiKeyInvalid` and does not retry. Other outages keep the generic “temporarily unavailable” banner.
5. **How to read a quote.** A collapsed tip on Market pulse and next to portfolio live prices explains price, the day’s % change, and that “last known” is a saved quote.

**Verified:** node --check (3 inline scripts + sw.js). Headless Chrome checked the heat-map legend and tap-for-detail (sector names and a hostile ticker are escaped), the quote tip on Markets and Portfolio, five priced pulse tiles, missing quotes still showing the why-line and “Price unavailable”, a stale SPY price flagged “last known” next to unavailable siblings, 429/403/503 and a limit error body showing the busy-feed banner, and 401 showing the separate hard-failure banner that does not retry. Empty watchlist stays visible, search opens from it, a starred row renders, and unstarring or already owning the name returns the empty state. No horizontal overflow at 1280 or 390. Light mode keeps the legend. Stripe was not edited. `sw.js` CACHE → `finpath-v18`.

## 2026-10-25 — Merged with main after PR #7 (finpath-v19)

Main was `finpath-v18`. This branch moved to `finpath-v19`, then to `finpath-v20` when PR #10 also used `finpath-v19`.

The learner cues above stay. The audit guards sit inside them:
- A pulse tile with no quote still shows the name, the why-line, and “Price unavailable.”
- A pulse tile with a price but no numeric day-change shows that price and “Day change unavailable” instead of calling `toFixed` on null.
- A heat-map cell with no day-change is a gray “—”. Sector names and holding tickers stay escaped. The legend stays.
- An empty watchlist stays visible with the star-from-search note. A row with a partial quote still shows the price and omits the percent.
- The Markets header still says “steady-rate playground,” and it keeps the quote tip and the heat-map legend.

**Re-checked after the PR #7 merge:** `node --check` on the three inline scripts and `sw.js`. Headless Chrome 40/40, including the earlier audit repros plus a missing pulse quote (tile stays, “Price unavailable”), the heat-map legend, both quote tips, the visible empty watchlist, and the busy-feed rate-limit copy.

## 2026-10-25 — Investor Moves UX (finpath-v19)

Shipped on main in PR #10 and kept here. UX and copy only. `MOVES` is still the 67 Q2 2026 rows / 9 investors. No Q3 positions were added. Stripe, pricing, auth, the Finnhub key, `COMPANIES`, `SECTORS`, and `POP` were not touched.

- Filing-lag timeline on the Gold page (full for members, short above the upgrade gate) and a shorter one on the landing investor section. Dates come from `F13`.
- Trust strip above the moves grid: research, do not copy; delayed up to 45 days; long U.S. stocks only; not a buy signal. The old disclaimer paragraph is now the source line (`f13SourceLine`).
- Action filters Buy / Add / Reduce / Sold out, combined with the investor tabs and Show holds. Default is still all non-Hold moves. Puts and spin-offs stay under All actions.
- Glossary chips and dotted terms on the moves page (13F, Buy, Add, Reduce, Sold out, % of portfolio, put/call, filing lag). Short words live in `F13_TERMS`, not in `GLOSSARY`, so lessons do not underline “Buy”. The 13F glossary sentence is a bit longer.
- Refresh checklist: `docs/Q3-13F-REFRESH.md`.

## 2026-10-25 — Merged with main after PR #10 (finpath-v20)

Main’s cache is `finpath-v19`. This branch is `finpath-v20`.

Investor Moves surfaces from PR #10 stay: timeline, “Research, do not copy” trust strip, action filters, `F13_TERMS` chips, and `docs/Q3-13F-REFRESH.md`. No Q3 rows were added. The landing timeline init stays next to the pulse helpers. On this branch the price check is `_pulseHasPrice` (a numeric price, day-change optional) so a partial quote does not throw. Audit honesty that does not sit on those surfaces stays: Founder “all free,” Legal §3 rule-based notes, the unlocked “Hold ·” blur, and the share-text lag line.

**Re-checked after this merge:** `node --check` on the three inline scripts and `sw.js`. Headless Chrome 43/43, including the audit repros, the Markets learner cues, the landing trust strip, `F13_TERMS`, and the Gold action filters plus filing-lag steps.

## 2026-10-25 — Paper journal lows from the v22 scan (finpath-v24)

Fixes for the low findings in the thesis-journal scan. Rebased onto main after PR #14 (onboarding intake), which already shipped `finpath-v23`. Stripe was not changed. Investor Moves, `F13_TERMS`, and the lesson glossary were not changed.

- **F1.** Transaction history escapes the share count before it is placed in the row HTML. A planted `fp_txns[].sh` string no longer runs as markup. Ticker and thesis in that row were already escaped. Price still goes through `fmt`.
- **F2.** `toast()` treats its message as text. Callers that intentionally pass markup (price-alert notifications, achievement unlocks, goal milestones) opt in, and those strings are escaped first. Paper buy and sell toasts can no longer run a stored ticker.
- **F3.** Escape does nothing while a paper-sell confirm is waiting on a quote. When that sale finishes, the dialog closes only if it is still the same sell, so a later draft is left alone.
- **F5.** Escape and Cancel move focus back to that row’s Sell button before the dialog index is cleared. The dialog’s delayed focus timer does not pull focus back onto the hidden field after it has closed.
- **F4.** No product change. Keeping the first thesis on an existing paper position is intentional. A later buy of the same symbol still stores its own note on the transaction row.
- `sw.js` cache is `finpath-v24`.

## 2026-10-25 — Cancel mid-quote paper sell (finpath-v26)

Rebased onto main after PR #17 (paycheck dismiss and scroll). Main’s cache was still `finpath-v25`; this branch is `finpath-v26`. Stripe was not changed. Investor Moves, `F13_TERMS`, and the lesson glossary were not changed.

Cancel while a paper sell was waiting on a quote closed the dialog (Escape already refused). Opening Sell on a later row stored that row’s index. When the first quote came back it still sold the original index and shifted the book, and the next Confirm sold whatever now sat at the stored index (or did nothing if that index was gone).

- Cancel is ignored while `PAPER_SELLING`, same as Escape. Sell and Cancel stay disabled until the quote returns, and another row’s Sell cannot retarget the open dialog.
- The fill is bound to the ticker the dialog was opened for. After the quote, that ticker is removed even if its index moved. Confirm does not sell a different name that now occupies the old index.
- A finished sale still closes the dialog only when it is still that same sell.
- `sw.js` cache is `finpath-v26`.

## 2026-11-09 — FinPath is free (finpath-v40)

The paid FinPath Gold plan is gone. Every lesson, Investor Moves, rule-based holding notes, and the today’s-change breakdown open for everyone, signed in or not. Sign-in is still required for Ask FinPath and for account sync. Ask FinPath uses one cap for every signed-in account: 50 questions per UTC day and about 5 per minute. The edge function no longer reads `gold_users` to pick a limit. The client no longer calls `gold_users` or `payments`, and the Stripe test Payment Link is gone. Home pricing now says FinPath is 100% free. Legal section 8 no longer describes a subscription, and the 18+ purchase rule is gone. Under-13 and under-18 consent rules stay. `plan:"gold"` remains a curriculum label so the beginner path and the foundations certificate still use the original shorter set. Tables were not dropped. `sw.js` cache is `finpath-v40`. Older notes in this file still describe the retired checkout.

## 2026-11-17 — Q3 2026 13F refresh (finpath-v48)

All nine tracked managers had a Form 13F-HR on EDGAR for the quarter ended September 30, 2026. `MOVES` went from 67 Q2 rows to 85 Q3 rows. No filer was left on Q2, and no "Q3 not yet filed" note was needed. Share changes are versus that filer's own June 30, 2026 information table. Dollars on the cards are rounded. "% of portfolio" is the reported value divided by that filer's long-equity total, with puts and calls left out. Stripe, pricing, auth, the Finnhub key, `COMPANIES`, `SECTORS`, and `POP` were not touched.

Direct requests to sec.gov and data.sec.gov returned 403 from this network. The same EDGAR URLs were read with User-Agent `FinPath finpathdev@users.noreply.github.com` through a fetch that returned the raw submission JSON and the information-table XML. Every card was then checked again against those XML share counts and values. Cover-page `tableValueTotal` matches the sum of the value column except Duquesne, where the cover is 4,470,866 (thousands) and the lines sum to 4,470,867.

Filings opened:

| Investor | Filer | CIK | Filed | Accession |
| --- | --- | --- | --- | --- |
| Warren Buffett | Berkshire Hathaway | 1067983 | 2026-11-16 | 0001193125-26-463399 |
| Bill Ackman | Pershing Square Inc. | 2026053 | 2026-11-16 | 0001172661-26-005427 |
| David Tepper | Appaloosa LP | 1656456 | 2026-11-16 | 0001656456-26-000004 |
| Stanley Druckenmiller | Duquesne Family Office | 1536411 | 2026-11-16 | 0001536411-26-000011 |
| Li Lu | Himalaya Capital Management | 1709323 | 2026-11-16 | 0002043585-26-000030 |
| Seth Klarman | Baupost Group | 1061768 | 2026-11-13 | 0001061768-26-000015 |
| Bill Gates | Gates Foundation Trust | 1166559 | 2026-11-16 | 0001104659-26-128337 |
| Chase Coleman | Tiger Global Management | 1167483 | 2026-11-16 | 0000919574-26-008062 |
| Terry Smith | Fundsmith LLP | 1569205 | 2026-11-16 | 0001569205-26-000014 |

Q2 comparison filings were the Aug 13–14 13F-HRs, plus Pershing's Nov 16 13F-HR/A (accession 0001172661-26-005426). That amendment is type NEW HOLDINGS. It adds 184,289,699 shares of Pershing Square Inc. and does not replace the August table. Pershing Square Capital Management (CIK 1336528) filed a 13F-NT for Q3, not a holdings table. The Q3 cards use Pershing Square Inc.

Baupost and Duquesne still report the value column in thousands of dollars (same pattern as Q2: a value divided by the share count is about 1/1000 of a real price, and the cover total equals the unscaled sum). Those values are multiplied by 1,000. Duquesne's five call rows are excluded from the $4.149B long-equity total. Appaloosa has no put or call row in Q3. The June Apple put (835,000 shares, $241,615,600 notional) is a sold-out card.

Same-CUSIP lines are summed across sub-managers. Berkshire and Himalaya Alphabet cards combine Class A and Class C. Lennar's percent is Class A only; Class B is described in the note. Tepper, Tiger, Fundsmith, and Baupost Alphabet cards are the single class on the form.

`F13` is now Q3 2026, as of September 30, 2026, filed Nov 13–16, 2026. Next quarter is Q4 2026, due 2027-02-16 (December 31 plus 45 days is Sunday February 14, and Monday February 15 is Presidents Day). Landing preview cards are Apple Hold, ICE Buy, Micron Add 28.2%, and Natera Reduce 0.8%, each copied from a `MOVES` row. The lesson, the four `AI_INSIGHT` lines, and the glossary "Add 28.2%" example were updated. `AI_ADVISOR` was already gone.

Left off the cards, on purpose: the rest of each book. Examples include Berkshire's unchanged Moody's, Chubb, and Kraft lines and a small Capital One trim; Pershing Square USA Ltd (4,000,000 shares, unchanged, $148M) and a small Hertz exit; Tepper's smaller new lines and exits (Whirlpool, Qualcomm, Goodyear, Broadcom); most of Duquesne's 65 lines and the call rows other than the notes on the Amazon and Seagate calls; Himalaya's Crocs and Apple holds; Baupost's smaller lines (SiteOne is a new $112M stake and is not a card); Gates's unchanged Deere, Ecolab, Walmart, and FedEx lines; most of Tiger's and Fundsmith's smaller trims. No new manager was added. Fundsmith Investment Services Ltd was not added. Burry, Bridgewater, Oaktree, and Pabrai stayed off.

Ticker notes: OpenFIGI mapped Pershing Square Inc. to PS, SpaceX Class A to SPCX, Honeywell Aerospace to HONA, Cerebras to CBRS, and Bending Spoons to BSP. Alcon's CUSIP H01301128 did not resolve there; the card uses ALC, the U.S. listing, and the note names the CUSIP. Seagate's CUSIP G7997R103 did not resolve; the issuer is Seagate Technology Holdings and the U.S. ticker is STX. Canadian National's U.S. ticker on that CUSIP is CNI.

`node --check` passed on all three inline scripts and on `sw.js`. Cache is `finpath-v48`.

## 2026-12-01 — Accessible lesson calculators and quiz feedback (finpath-v63)

- The five lesson calculators (compound interest, rent vs buy, 401k match, credit score, DRIP) tie each label to its input with `for`, so screen readers name every field and tapping a label focuses its box on phones.
- Each calculator result is a polite live region (`role="status"`), so the updated numbers are read out after an edit.
- After answering a knowledge-check question, the answer buttons are disabled; focus now moves to the feedback ("Correct."/"Not quite." plus the explanation) instead of falling to the page, and Tab reaches Next question.
- Stripe was not changed. `sw.js` cache is `finpath-v63`.

## 2026-12-02 — Balanced Real Estate Playbook and accurate lesson subtitles (finpath-v64)

- The Real Estate Playbook lesson no longer claims real estate "created more millionaires than any other asset class" or that tenants let you "live for free." The leverage example now shows the downside too (a 10% drop on $50k down loses $25k, half the down payment) and notes costs come out of gains. House hacking mentions landlord work; the cash-flow section adds vacancy, ~1%/yr upkeep, and repair reserves; REITs note stock-like swings; crowdfunding notes accredited-investor limits, fees, and lock-ups. Ends with an education-not-a-recommendation line.
- Its quiz explanations match (leverage cuts both ways; rent covers part or all of the mortgage; investment-property down payments about 15–25%). Answer keys unchanged.
- Lesson subtitles now match the lesson text: Compound Interest says "starting at 18" (the lesson's example), Building Credit From Zero says "a solid score in about a year" (the lesson says ~670 within a year or so, no promise). Lesson names (used as keys) unchanged.
- Stripe was not changed. `sw.js` cache is `finpath-v64`.

## 2026-12-03 — Accurate How Credit Scores Work lesson (finpath-v65)

- The lesson no longer says your score "will follow you for life," that loan rates are "determined almost entirely" by it, that employers check the score (they can view your report with written permission, not the score), or that a 750+ score beats "almost any other" money decision. Subtitle now: "What goes into your score, what it affects, and how to build it."
- FICO weights are labelled as FICO's general guide ("about" each %), "Amounts owed" replaces a bare utilisation line, "never close your oldest card" becomes keep an old no-fee card open but dropping an unwanted annual-fee card can be fine, never borrow just for credit mix, and checking your own score does not hurt it.
- New sections: most negative items drop off after about seven years; free reports at AnnualCreditReport.com; free app scores may use a different model. Building-from-zero steps match the Building Credit From Zero lesson (6–12 months, no promised number). Ends with an education-not-a-recommendation line.
- Quiz: removed the unsourced "one missed payment costs 50–100 points" and "never close your oldest card" answers; the third question now teaches the ~7-year reporting window. Lesson name (the progress key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v65`.

## 2026-12-04 — Accurate Assets vs Liabilities lesson (finpath-v66)

- The lesson (the second free lesson most beginners open) no longer says "your home is not an asset," "your car is not an asset," that this one concept "separates the rich from everyone else," or that "every wealthy person in history" got rich "not by earning more." Subtitle now: "What you own, what you owe, and which things actually pay you."
- It now teaches the standard definitions (asset = something you own with value, liability = money you owe) and net worth = assets − liabilities with a worked example. The "does it pay you or cost you?" idea stays, labelled as a useful lens rather than the accounting definition. The home and car sections say they are assets (with the mortgage or loan as the liability) that do not pay income and have ongoing costs.
- Income-producing assets now carry their risks (prices fall, dividends not guaranteed, rentals can lose money, many small businesses fail). Added "not all liabilities are bad" with a pointer to Good Debt vs Bad Debt, a spend-less-than-you-earn habit that admits earning more helps and nothing is guaranteed, and an education-not-a-recommendation line.
- Quiz: replaced "why isn't the home you live in an asset?" and the "puts money in your pocket" definition with net worth and home/mortgage questions; the third question teaches the savings-and-investing habit. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v66`.

## 2026-12-07 — Accurate How Inflation Works lesson (finpath-v67)

- The lesson no longer promises "exactly what to do about it," calls inflation "the silent tax that nobody votes for," says doing nothing is "the enemy," or uses the dated "$100 in 2000 only buys about $55" line (now: by CPI, what cost $100 in 2000 costs roughly $190 or more today). Subtitle now: "Why prices rise, what that does to your savings, and common ways people try to keep up."
- New REAL RETURN = YOUR RETURN − INFLATION section with worked examples, the Fed's ~2% target and 2022's ~8%, and clearer purchasing-power table wording. "How to beat inflation" became "common ways people try to keep up (each has trade-offs)": stocks ~10% nominal / ~6–7% after inflation as an average, not a promise; real estate costs and price drops; TIPS price risk and taxable adjustments; I bond $10,000/yr limit, 1-year hold and 3-month interest penalty before 5 years. Ends with an education-not-a-recommendation line.
- Quiz: removed the "A tax you vote for" distractor; the third question now teaches real return (1% savings vs 3% inflation ≈ −2% buying power a year). Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v67`.

## 2026-12-08 — Accurate Good Debt vs Bad Debt lesson (finpath-v68)

- The lesson no longer says believing all debt is bad "keeps people from building wealth," calls a rental mortgage something that "pays you rent every month while appreciating," says BNPL is "designed to make you spend more," tells readers to "keep debt below 4% since it is cheap money that lets you invest elsewhere," or says "never carry credit card debt ... under any circumstances." Subtitle now: "How to tell when borrowing can help you and when it mostly costs you."
- New WHAT DEBT REALLY COSTS section with a worked credit card example ($1,000 at ~22%, $50/month ≈ 2 years and ~$250 interest). Each "can help" kind of debt now carries its risks (home prices fall, student loans hard to discharge and not every program pays off, small businesses fail, rental vacancies and leverage). Added questions to ask before you borrow, a priority order labeled as a general guide (emergency fund, minimums, 401(k) match, then high-interest debt; ~7% as a rough cutoff, not a rule), a non-judgmental note for people who already carry a balance, and an education-not-a-recommendation line.
- Quiz: replaced "which is GOOD debt? (rental mortgage)" and the "earns more than it costs" test with a cost-of-carrying question and an afford-it/total-cost question; the third question keeps the 22%-card idea but says the interest saved is certain while investment returns are not. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v68`.

## 2026-12-09 — Accurate 50/30/20 budgeting lesson (finpath-v69)

- The lesson no longer opens with "most people fail at budgeting," calls the 20% "the difference between building wealth and running in place," or says "the less you think about it the better." Subtitle now: "A simple starting framework for splitting your take-home pay, and how to adjust it."
- 50/30/20 is labeled a general guide (popularized in Warren and Tyagi's 2005 "All Your Worth"), with a worked $2,000 take-home example ($1,000 / $600 / $400), pay-yourself-first framed as something many people find easier, a non-judgmental IF YOUR NUMBERS DO NOT FIT section (60–70% needs is common; 60/30/10 or 70/20/10 for now), other ways to budget, trade-offs, and an education-not-a-recommendation line.
- Quiz: kept the what-the-20%-covers question, added a $2,000 worked-example question, and reframed the 70%-needs question so it no longer offers "weak willpower" and says adjusting the split still counts. Lesson name (the progress, quiz and paycheck-planner key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v69`.

## 2026-12-10 — Accurate emergency fund lesson (finpath-v70)

- The lesson no longer says "before you invest a single dollar," calls the fund "the one account everyone needs before they invest," "non-negotiable," or says to invest "aggressively" only afterward. Subtitle now: "Why a cash cushion usually comes first, how big to make it, and where to keep it."
- 3–6 months of essential expenses is labeled a general guide, with what counts as essentials, a $2,000-a-month worked example ($6,000–$12,000), when more or less can make sense, a starter-fund section ($50 per two-week paycheck ≈ $1,300 a year), where to keep it (HYSA, plain savings, FDIC/NCUA $250,000 per depositor, per bank, per ownership category) and why not stocks (S&P 500 down ~34% in about a month in 2020, ~57% in 2007–09). Added what counts as an emergency, a priority order matching Good Debt vs Bad Debt (starter fund, minimums, 401(k) match, high-interest debt) labeled a general guide, trade-offs, and a not-a-recommendation line. Cites the Federal Reserve household survey's roughly-a-third-cannot-cover-$400 finding.
- Quiz: replaced the plain recall questions with a $2,000 worked example, a why-not-stocks question with the 2020 drop, and a 401(k)-match-vs-fund question that says the order is a general guide. Lesson name (the progress, quiz and beginner-path key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v70`.

## 2026-12-11 — Accurate money-mistakes-in-your-20s lesson (finpath-v71)

- The lesson no longer calls paying every card in full "non-negotiable," says to "always" take the 401(k) match "immediately," calls a car over 15% of income a "wealth destroyer," or says "the best car for wealth building is a paid-off Honda." Subtitle now: "Five common, costly money mistakes and realistic ways to avoid or fix them." Opening no longer claims these are the five costliest mistakes and says each can be fixed.
- Investing delay keeps the 7% illustration ($18,300 vs $7,600, about 2.4×) with a not-a-promise note, puts it after a starter fund and high-interest debt (pointing to the Emergency Funds order, a general guide), and names Roth IRA ($7,500 IRS limit in 2026) and 401(k) as options. Card debt adds a payoff worked example at 22% APR ($150/mo ≈ 26 months, ~$770 interest; $300/mo ≈ 12 months, ~$350) and a fix for people who cannot pay in full yet. Lifestyle creep's save-50%-of-every-raise rule is now one optional habit with a $200/$100 example. The 401(k) match adds how matches work, vesting, and early-withdrawal taxes/10% penalty. The car section uses the 20/4/10 rule of thumb labeled a general guide with a $50,000 worked example ($417/month) and weighs used, cheaper new or transit without naming a brand. Added trade-offs and a not-a-recommendation line.
- Quiz: fixed the "~4x more" answer that contradicted the lesson's 2.4×, replaced the which-is-most-expensive and open-a-Roth-now questions with a payoff worked example and a match/vesting question. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v71`.

## 2026-12-14 — Accurate financial goals lesson (finpath-v72)

- The lesson no longer says vague goals "never work," tells learners to have "exactly three" goals, or uses "invest $500 per month in VOO" as the model goal (a named fund reads like a pick). Subtitle now: "A simple way to turn money wishes into specific, trackable goals you can adjust."
- SMART is labeled a common framework, not a rule, with its source (George T. Doran, Management Review, 1981). Worked examples now: $50 per two-week paycheck ≈ $1,300 a year (matches Emergency Funds), $300/month on a $3,000 card at 22% APR ≈ 12 months with roughly $350 interest (matches Money Mistakes in Your 20s), and $100/month invested for 12 months after a starter fund and no high-interest debt, with goals set on contributions rather than a balance because returns are not guaranteed. The three-goal system is now short/medium/long-term labeled a general guide, with why short-term money often stays in savings. The motivation math uses $1,200 ($100/month, ~$23/week, ~$3.30/day; $50/month over 24 months). Added what to do when a goal isn't working, trade-offs, and a not-a-recommendation line.
- Quiz: replaced the VOO "specific fund" answer and plain recall questions with a $1,200 breakdown, a paycheck savings SMART goal and a short- vs long-term goal question. Lesson name (the progress, quiz and path key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v72`.

## 2026-12-15 — Accurate salary negotiation lesson (finpath-v73)

- The lesson no longer opens with "studies consistently show," calls the ask "the highest-paid conversation of your life," or promises an offer "will not be rescinded" and that a respectful ask is "never a reason to pull an offer." Subtitle now: "How to research your pay, ask politely and weigh the whole offer, plus what asking can and can't promise."
- The $5,000-higher-start illustration is labeled not a promise, with corrected math ($5,000 growing 3% a year ≈ $238,000 over 30 years, ≈ $377,000 over 40, before taxes) and a note that a job change, promotion or pay freeze can reset the gap. Added a smaller worked example ($45,000 → $48,000 = $3,000 a year, ~$250 a month, ~$115 per two-week paycheck), a when-there-is-little-room section for fixed-pay first jobs, free research sources (BLS OEWS and Occupational Outlook Handbook, plus pay-range laws in states such as Colorado, California, Washington, New York and Illinois), the whole offer (health insurance, 401(k) match and vesting), an honest can-an-offer-be-pulled section, trade-offs and a not-a-recommendation line.
- Quiz: replaced the "$200k+" and "highest-paid conversation" questions with a $45,000 → $48,000 worked example, a research-first question and a what-if-pay-is-fixed question. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v73`.

## 2026-12-16 — Accurate building-credit-from-zero lesson (finpath-v74)

- The lesson no longer promises "the exact path," names specific issuers to apply with, says to put "exactly one" charge on the card and "nothing else," or uses "never" absolutes. Subtitle now: "A realistic path from no credit history to a first score, with what to expect and what to watch out for."
- Added an under-18 section (no own card until 18; under 21 needs own income or a co-signer under federal law; authorized-user age rules vary by issuer), reframed steps as options with no single right order (authorized user with its risks, secured card with deposit-return details and look-for-no-annual-fee-and-all-three-bureaus, optional credit builder loan with fees), a worked example ($15 on a $200 limit = 7.5% utilization, $0 interest when the statement balance is paid by the due date), pay-on-time with the 7-year late-payment window (matches How Credit Scores Work), what to expect (FICO's ~6-month minimum, no promised score), common mistakes, trade-offs and a not-a-recommendation line.
- Quiz: replaced the catch-22 recall question (which offered "Banks hate young people") with a 16-year-old authorized-user question, a $200-limit utilization worked example, and a clearer deposit-return question. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v74`.

## 2026-12-17 — Accurate first-credit-card lesson (finpath-v75)

- The lesson no longer promises the right card "can save you thousands," lists "BEST FIRST CARDS" by brand (Chase Freedom Unlimited, Discover it Student, Capital One Quicksilver — named picks with terms that go stale), or says one card for 12 months "is enough to start a credit history." Subtitle now: "What to compare on a first card, what it really costs, and the habits that keep it cheap."
- Added a before-you-apply section (18 for your own card; under 21 needs own income or a co-signer, matching Building Credit From Zero; hard inquiries and pre-approval checks), worked examples ($95 fee vs 1.5% back ≈ $6,333 a year to break even; $500 at 24% APR ≈ $10 a month in interest, $0 when the statement balance is paid; 1.5% on $100 a month ≈ $18 a year; 3% foreign fee on $200 ≈ $6), other fees (cash advance, penalty APR), card types instead of brands (secured, student, basic no-fee cash back, store card), a note that FinPath does not list or rank cards, 30% utilization labeled a general guide, common mistakes with the 7-year late-payment window, what to expect with no promised score, trade-offs (it is fine to wait or use debit) and a not-a-recommendation line.
- Quiz: replaced plain recall questions with a 24% APR interest worked example, a $95-fee break-even question and an apply-one-card-at-a-time question. Lesson name (the progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v75`.

## 2026-12-18 — Accurate paycheck lesson (finpath-v76)

- The lesson no longer says "Most people look at a paycheck and feel lost," claims the gross-to-net gap is "about 20–35%" for most people (it can be 8–15% for part-time/teen earners under the standard deduction, or 25–35%+ with state tax and benefits), or tells everyone to "contribute at least enough to get all of" a 401(k) match regardless of essentials. Subtitle now: "How to read a pay stub, what each deduction does, and which ones you can actually change."
- Added a worked $1,000 biweekly W-2 paycheck illustration ($62.00 Social Security + $14.50 Medicare = $76.50 FICA, ~$40 federal withholding → ~$883.50 net before state tax or optional benefits), balanced W-4 refund vs. under-withholding guidance with the free IRS Tax Withholding Estimator and standard-deduction note for part-time/teen jobs, the Social Security annual wage cap and Medicare no-cap/additional-tax note, Roth 401(k) option and vesting alongside starter-fund priority, HSA rollover vs. FSA carryover/grace-period rules, a W-2 vs. 1099 contractor section (no withholding + ~15.3% self-employment tax), trade-offs, and a not-tax-advice line.
- Quiz: replaced plain recall questions (including the "Only rich states charge it" distractor) with a $1,000 FICA worked example ($76.50), a W-4/refund nuance question, and a W-2 vs. 1099 question. Lesson name (the progress, quiz and calculator/link key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v76`.

## 2026-12-21 — Accurate psychology-of-money lesson (finpath-v77)

- The lesson no longer claims mental traps "cost people thousands every year," opens with the unsourced "80% behaviour and 20% knowledge" cliché, says lifestyle inflation happens "every time income rises," or promises automation "requires zero willpower." Subtitle now: "How everyday brain habits shape spending and investing — and practical ways to work with them."
- Sourced loss aversion to Daniel Kahneman and Amos Tversky (Prospect Theory, 1979) with a worked $1,000 → $800 (-20%, $200 loss) example and when selling is sensible; nuanced present bias (cash today can be rational for essentials or avoiding a 24% APR charge); added shopping ($120 → $80) and investing ($200 → $120) anchoring examples, the "would I buy it again with today's cash?" sunk-cost test with a taxable-account note, a FOMO & herd mentality section, and a $200/month raise split ($100 save / $100 enjoy) for lifestyle creep.
- Replaced "zero willpower" automation with realistic habits (automate when income is steady with an overdraft buffer, 24–72 hour cooling-off pause, writing down your "why," checking portfolios less often), added trade-offs (emotions as healthy caution, irregular-income automation risk) and a not-financial-advice line.
- Quiz: replaced the unsourced "80% behaviour, 20% knowledge" question with a $500→$300 sunk-cost scenario, a sourced loss-aversion question, and a $200 raise lifestyle-creep question. Lesson name (progress, quiz and patterns.js key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v77`.

## 2026-12-22 — Accurate financial-news-literacy lesson (finpath-v78)

- The lesson no longer says "The media is not trying to help you invest well," claims "timing articles are almost always wrong," tells readers that "Successful long-term investors ignore most financial media entirely," or uses a stale "This stock will double in 2026" headline example. Subtitle now: "How to tell reporting from hype, check primary sources, and read headlines in context."
- Balanced how financial media incentives work (ads, clicks, affiliate referrals, FTC disclosure rules for paid endorsements) while noting genuinely useful journalism. Added a worked points-vs.-percentages example (400-point Dow drop on a 40,000 index = 1.0%, vs. 4.0% at 10,000) and a truncated Y-axis chart check, SEC Form 13F 45-day lag context, survivorship bias on social posts, and a 4-step filter pointing beginners to primary sources (SEC EDGAR at sec.gov, Federal Reserve, BLS at bls.gov).
- Added trade-offs (ignoring all news can miss real fee, tax, company-risk, or scam updates; hourly headline-checking fuels overtrading) and a not-investment-or-media-advice line.
- Quiz: replaced the stale "double in 2026" and cartoonish "Panic" questions with a 400-point/40,000 worked percentage question, a primary-source SEC EDGAR verification question, and an incentives/red-flag question. Lesson name (progress, quiz, and News-tab cue key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v78`.

## 2026-12-23 — Accurate taxes lesson (finpath-v79)

- The lesson no longer uses the clickbaity subtitle "How to legally keep more of your money," tells everyone to "contribute at least enough to get all of" a 401(k) match regardless of essentials, or calls an HSA "the most tax-advantaged account most people can open" without eligibility and state-tax caveats. Subtitle now: "How U.S. tax brackets, capital gains, and tax-advantaged accounts actually work."
- Added a worked 2026 IRS marginal-bracket example for a $50,000 single W-2 earner ($16,100 standard deduction → $33,900 taxable income → $1,240 at 10% + $2,580 at 12% = $3,820, ~7.6% effective rate), a teen/part-time $6,000 W-2 example, and why a raise into a higher bracket does not raise tax on earlier dollars (with an income-tested phase-out caveat).
- Clarified realized vs. unrealized capital gains in taxable accounts, added a worked $1,000 short-term ($120 at 12%) vs. long-term ($0 under the 2026 $49,450 single 0% cap) comparison with price-risk and state-tax notes, added the 2026 $24,500 401(k) limit and Roth 401(k) option, explained the earned-income cap on IRAs ($2,000 summer-job example) and Roth income phase-outs/withdrawal rules, added HSA eligibility (HDHP, no Medicare, not claimed as a dependent) and California/New Jersey state-tax + 20% non-medical penalty notes, plus trade-offs and a not-tax-advice line.
- Quiz: replaced the blanket "always take the full 401(k) match / A company car" and oversimplified Roth questions with a worked 2026 $50,000 marginal-bracket question, a $2,000 summer-job Roth IRA cap question, and a realized-vs.-unrealized capital gains question. Lesson name (progress and quiz key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v79`.

## 2026-12-24 — Accurate compound interest lesson (finpath-v80)

- The lesson no longer uses the clickbaity subtitle "Why starting at 18 beats starting at 30 by hundreds of thousands," names specific brokers (Fidelity, Schwab, Vanguard), or ends with "The best day to start was earlier." Subtitle now: "How compounding grows savings and investments over time — and how it can grow debt and fees against you."
- Labeled the 7%/8% investment rates as hypothetical illustrations (not guaranteed; returns fluctuate and include down years; inflation, fees, and taxes reduce what you keep). Added a worked simple-vs.-compound example on $1,000 at 5% (1 year $1,050 both; 2 years $1,100 simple vs. $1,102.50 compound; 10 years $1,500 vs. about $1,628.89), kept the verified $200/month 18-vs-30 illustration (about $1.24M vs. about $459K), and added a starting-later example ($100/month from 40 to 65 at a hypothetical 7% ≈ $81,000 from $30,000 in; from 30 ≈ $180,000 from $42,000 in).
- Added a Rule of 72 accuracy note (72 ÷ 6 = 12 vs. about 11.9 exact), compounding against you on credit card debt ($1,000 at 24% APR for a year ≈ $1,268 compounded monthly), fees ($10,000 over 30 years at a hypothetical 7%: about $74,000 at a 0.10% expense ratio vs. about $57,400 at 1.00%), an inflation note (7% with 3% inflation ≈ 3.9% real), what often comes first (essentials, starter emergency fund, high-interest debt), an under-18 custodial-account note, trade-offs and a not-financial-advice line.
- Quiz: replaced the "Who wins?", "second best is today" and cartoonish "Ideal stock count" questions with a worked $1,000 at 5% over 2 years question ($1,102.50), a Rule of 72 at 6% question (about 12 years), and a $1,000 at 24% APR card-debt question (about $1,268). Lesson name (progress, quiz, and compound-interest slug key) unchanged; regression test added.
- Stripe was not changed. `sw.js` cache is `finpath-v80`.
