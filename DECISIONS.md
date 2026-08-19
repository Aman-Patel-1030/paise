# Technical decisions

The choices that mattered, and why. Where a decision has a real cost, that is stated too.

---

## Pagination over virtualisation

**Server-side pagination, 50 rows per page.**

Virtualisation keeps a scrollable illusion of all 10,000 rows but still requires shipping all 10,000 to the browser — about 2.3MB of JSON, parsed and held in memory, then filtered and sorted in JS on every keystroke. It also breaks Ctrl+F, complicates the sticky header, and needs careful work to stay accessible.

Pagination sends 50 rows. Postgres does the filtering, sorting and counting against indexes it already has. The payload is small enough that page changes feel instant, and `keepPreviousData` means the current rows stay on screen while the next page loads rather than flashing a skeleton.

The trade: no continuous scroll, and users who want to eyeball a long run of rows have to page. Acceptable for a financial table, where people search and filter far more than they scroll.

At a much larger scale the `OFFSET` in deep pagination becomes the bottleneck and keyset pagination would replace it. At 10k rows that is premature.

---

## URL as the source of truth for filter state

Filters, search, sort, page and page size all live in query params. No Redux, no Zustand, no context for view state.

Three reasons:

1. A filtered dashboard is something people share and bookmark. `?category=Fuel&status=SUCCESS` is a working link.
2. Back and Forward behave the way users expect — Back undoes a filter instead of leaving the page.
3. **There is only one copy of the state.** The table, both charts and the summary all read the same object, so they cannot disagree about what is selected. Two-way cross-filtering then costs nothing: charts read the filtered analytics endpoint, and clicking a slice writes to the same object the table reads.

Cost: every filter change is a router navigation, and naive binding would move the caret in the search input on each keystroke. Solved by keeping the search box locally controlled, debouncing 300ms before committing, and using `replace` rather than `push` so typing does not stack history entries.

---

## TanStack Query for server state, nothing for client state

The only genuinely client-side state left is "which row's dialog is open" and "is this dropdown open", both of which are `useState` in the component that owns them. Everything else is server data.

React Query earns its place on three specific behaviours:

- `keepPreviousData` — the single biggest contributor to the table feeling smooth. Without it, every page change and every keystroke unmounts the rows.
- Request dedupe — the table, charts and summary all key off the same filters and change together.
- A real mutation lifecycle with `onMutate` / `onError` / `onSettled`, which is what makes the optimistic rollback correct rather than approximate.

A hand-rolled `useEffect` + `fetch` hook would have needed all three reimplemented.

---

## Raw SQL with psycopg, no ORM

The brief asks for a real schema rather than JSON in a column, and grades schema design. Writing the SQL makes the schema the artefact rather than a thing inferred from model classes.

It also matters for the shared filter builder: `build_where()` produces one `WHERE` fragment used by the table query, both chart aggregations and the summary. That is what guarantees the headline total can never disagree with the sum of the category slices — they are answering the same question with the same predicate. Expressing that through an ORM's query API would be more indirection for no gain.

Values are always bound as parameters. The only interpolated strings are the sort column and direction, both from a closed whitelist.

Cost: no migrations. `schema.sql` is dropped and recreated by the seed, which is right for a take-home and wrong for anything holding real data.

---

## Schema design

**Lookup tables for merchant and category.** 49 merchants and 11 categories across 10,000 rows. Storing the strings inline would repeat them ~200 times each and make "rename a category" a mass update. The join is trivially cheap at this size and the category filter becomes an integer comparison.

**Native enums for status and payment method.** Small, closed, stable sets. An enum documents the domain in the schema itself and makes an invalid value impossible rather than merely unlikely.

**`NUMERIC(14,2)` for money, never float.** The seed also goes via `Decimal(str(value))` rather than `Decimal(float)`, because the latter inherits the binary rounding error the column type exists to avoid.

**A surrogate `BIGSERIAL` primary key, with `external_id` indexed but not unique.** Forced by the data: 40 external ids collide on genuinely different transactions. Making `external_id` the key would mean discarding 40 real rows.

**`coins_earned` denormalised onto the row.** Reward maths is a pure function of `(status, amount)` and never changes retroactively, so it is computed once at seed time. The alternative — recomputing `SUM(...)` over 8,800 rows on every balance read — buys nothing.

**`anomalies TEXT[]` on each row.** Records what the seed repaired. Without it the cleaning is invisible and unauditable; with it, the detail dialog can tell the user exactly what was fixed on a given row.

**Indexes shaped by what the dashboard does:** `(user_id, occurred_at DESC)` for the default sort, plus indexes on amount, category, status and method. Merchant search is unanchored `ILIKE '%term%'`, which cannot use a B-tree, so `merchants.name` gets a **GIN trigram index** (`pg_trgm`) instead of falling back to a sequential scan.

**A `coin_balances` view.** Balance arithmetic in exactly one place, so the API cannot disagree with itself about what the balance is.

---

## Redeem: locked, atomic, and authoritative

The order in `rewards_service.redeem` is deliberate:

1. `SELECT ... FOR UPDATE` on the user row
2. re-read the reward and the balance **inside** that lock
3. insert the redemption

Two concurrent redeems on a balance that can only afford one will serialise at step 1, so the second re-reads the balance after the first commits and is correctly rejected. Checking the balance before taking the lock would let both through — the classic double-spend. Everything runs on one connection in one transaction, so a failure at any point leaves no partial redemption.

The response returns the authoritative post-redeem balance, so the client reconciles against the server rather than trusting its own arithmetic.

Mutations are configured to **never retry automatically**. A retry after an ambiguous failure could double-spend, and no amount of client cleverness fixes that.

---

## Optimistic balance update, with a real rollback

`onMutate` cancels in-flight balance queries (one landing mid-mutation would overwrite the optimistic value with a stale number), snapshots the current balance, then deducts. `onError` restores that exact snapshot. `onSuccess` takes the balance from the response rather than trusting the local subtraction.

The half that is easy to forget is the user-facing one: a rollback nobody sees looks like the click did nothing. So the confirm dialog **stays open** on failure, explains what happened in the language of the specific error code (`insufficient_coins` reports how many coins short), and offers the action again. An error toast announces it as well.

Verified by intercepting the redeem call, forcing a `422`, and asserting the balance returns to precisely its pre-click value.

---

## Errors carry a code, not just a status

Every business-rule rejection returns `{ code, message, detail }`. The frontend branches on `code`; it never parses a message or infers meaning from a status number alone.

This is why `insufficient_coins` can say "you need 6,42,270 more coins" — the shortfall is in `detail`, computed server-side where the real balance lives.

`network_error` is synthesised client-side for a failed `fetch`, so an unreachable backend produces a retryable "can't reach the server" state rather than looking like a validation problem.

Retries are also code-aware: 4xx responses are never retried, because repeating a rejection the server already reasoned about is pointless.

---

## Building the table by hand

Required by the brief, but the constraints shaped real decisions:

**`table-layout: fixed`.** With `auto`, column widths are recomputed from the content of each page, so widths visibly jump as you page through. Fixed keeps the grid still.

**Sticky header held by `inset box-shadow`, not `border-bottom`.** A border on a sticky cell scrolls away with the cell edge and leaves the header looking detached.

**Sort is always disambiguated by `id`.** Without a unique tiebreaker, rows with equal amounts or timestamps can swap between pages — the user sees one row twice and never sees another. A one-word addition to the `ORDER BY` that prevents a genuinely confusing bug.

**Rows are `tabIndex={0}` with Enter and Space handlers.** A click-only row is invisible to anyone not using a mouse. `aria-sort` on the sorted header exposes sort state that the arrow only draws.

**Responsive by dropping columns, not by scrolling sideways.** Below 900px the table sheds category, method and coins; below 560px it also sheds status, which moves under the merchant name. Nothing is lost — the full record is one tap away in the dialog.

Two bugs here were found only by driving a real browser at 360px:

- `display: none` on a `<col>` element does **not** hide that column's cells. Browsers reliably honour only `width`, `visibility`, `background` and `border` on `<col>`. The original approach left the cells in place and squeezed the amount column off-screen. Fixed by hiding the `<td>`/`<th>` directly and zeroing the `<col>` width.
- The status badge needs about 68px; its column was about 52px at 360px, so it overflowed and collided with the amount. Fixed by moving the badge under the merchant name at that width.

---

## Two-layer design tokens

A raw palette (`--indigo-500`) and semantic aliases on top (`--color-accent`). Components consume only the semantic layer.

That indirection is what makes the dark theme trustworthy: the theme block reassigns aliases only, so no component can opt out of theming by hardcoding a hex. A palette change is a one-line edit.

The theme is applied by a synchronous inline script in `<head>`, before hydration. Doing it in a React effect means the browser paints light first and dark-mode users get a white flash on every load.

---

## CSS Modules over a CSS-in-JS library or Tailwind

Scoped class names with zero runtime, real CSS files, and no build-time class soup. Given the brief singles out the CSS as the main thing being examined, plain CSS in scoped modules is the most legible form to be examined in.

---

## Recharts for charts, hand-built for everything else

Charting libraries are explicitly allowed, and hand-rolling axes, tooltips and responsive containers would have consumed the time the brief wants spent on the table.

Both charts are still driven entirely by our own token colours and formatting, and the donut's legend is a set of real `<button>`s with `aria-pressed` — the accessible route to the same interaction, since SVG arcs are not keyboard-reachable.

---

## Testing where the risk is

25 backend tests, weighted toward the two places a bug would be expensive:

- **Data cleaning** — pure-function tests pinned to the actual defects in the file (day-first dates, epoch millis, midnight-IST for date-only, string amounts, the outlier threshold, coin cap, refunds earning zero). These are what catch a later "tidy-up" of the normaliser.
- **The redeem endpoint** — deduction is exact, unknown reward is a 404 that leaves the balance untouched, an unaffordable redeem is a 422 reporting the shortfall and moves nothing, and affordability tracks the live balance.

Each API test runs inside a transaction that is rolled back, so the suite leaves no rows behind and can run against the dev database.

No frontend test suite. The UI was instead verified by driving a real browser through the whole flow — sorting, debounced search, two-way cross-filtering, modal focus trap and Escape, keyboard row activation, redeem success, and a forced-failure rollback — plus a 360px overflow check. That found the two table bugs above, which no unit test would have. Committing that as a maintained suite was the thing time ran out on.
