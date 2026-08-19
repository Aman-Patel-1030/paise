# Assumptions

Product calls made where the brief left something open. Each one names what was ambiguous, what was decided, and what would change the answer.

---

## Rewards

### The per-transaction coin cap is 100

The brief says "one coin per ₹100 spent, capped per transaction" without naming the cap.

Set to **100 coins**, so a single payment stops earning above ₹10,000 of spend. Chosen against the actual data: the median payment is around ₹2,600, so a typical transaction is nowhere near the cap, but 1,628 of 8,652 earning transactions (19%) do hit it. That felt like the right shape — a cap that bites on genuinely large payments without quietly applying to ordinary ones.

Lives in one place, `backend/app/rewards_rules.py`, shared by the seed and the API so they cannot drift.

### Only successful payments earn

`FAILED` and `PENDING` earn nothing. `PENDING` is the debatable one: coins could be accrued provisionally and confirmed on settlement. Rejected because a balance that can go down without the user spending anything is a bad surprise, and the brief says coins are earned "on successful payments".

### Refunds do not claw coins back

148 rows have negative amounts. Read as refunds, they earn zero coins rather than deducting.

Deducting would be more arithmetically pure and is what a real card issuer does. Not done here because a balance that can go negative — or that drops when a merchant refunds you — is a worse product than a slightly generous one, and nothing in the brief asks for clawback.

### Redemptions are instant and final

Select → confirm → done, with no cancellation or expiry. `redemptions` carries a `REVERSED` status so a refund flow could be added, but no route exposes it.

The coin cost is **copied onto the redemption row**, not joined from the catalogue. If a reward is repriced tomorrow, history still shows what the user actually paid.

### The catalogue is six rewards, priced against the seed data

The seed produces a balance of 362,729 coins. Prices run from 2,500 (Amazon voucher) to 25,000 (annual fee waiver), so on seeded data everything is affordable — that keeps the demo useful.

The interesting states still exist and are reachable: unaffordable rewards show a progress bar and how many more coins are needed, and the insufficient-coins rejection is covered by a test.

---

## The data

### Unusable categories become a visible "Uncategorised" bucket

200 rows have no usable category — 50 with the key absent, 100 `null`, 50 empty string.

Dropping them would understate total spend by ₹13.7 lakh. Inventing a category would be a lie. So they get one honest bucket that appears in the chart and the filter list like any other category.

### Absurd amounts are kept, flagged, and excluded from totals

Three rows are implausible: ₹999,999,999, ₹742,350 and ₹518,900, against a genuine ceiling near ₹55,000.

The threshold is ₹500,000, which sits in a wide empty gap in the distribution rather than being tuned to catch exactly three rows.

They stay in the table so nothing is hidden, and they are excluded from spend totals, averages, both charts, and the amount-filter bounds. **The UI says so** — the spend tile reads "3 outliers excluded" rather than silently reporting a number that does not match the table.

Without this the dashboard claims ₹106 crore of spend and a ₹1.2 lakh average payment, which is not a dashboard anyone can use.

### Naive timestamps are IST, not UTC

Roughly 1,556 rows carry a wall-clock time with no zone. Every merchant is Indian and every amount is INR, so they are read as `Asia/Kolkata`.

Reading them as UTC would shift them 5.5 hours and move some across a month boundary in the trend chart. Monthly buckets are computed in IST for the same reason, and the frontend renders dates pinned to IST rather than the viewer's local zone — otherwise a reviewer in another timezone would see a date in the table that disagrees with the month the chart counted it in.

### `dd/mm/yyyy` is day-first

Verified rather than assumed: of the 841 rows in this format, 498 have a leading component above 12, which is only possible if the first field is the day. No row has a second component above 12. Reading them as US-style month-first would have silently mangled the other 343.

### Duplicate external ids are kept as separate transactions

40 ids collide, and the colliding rows are genuinely different — different merchants, amounts and dates. So they are two real payments with a bad reference, not duplicates to be de-duplicated.

The table uses a surrogate `BIGSERIAL` primary key, and `external_id` is indexed but **not** unique. Dropping 40 real transactions to satisfy a uniqueness constraint would be the wrong trade.

### Currency is INR only

Every row is INR. The `currency` column is kept and rendered anyway, so a second currency is a data change rather than a migration. No conversion logic exists.

---

## Product and scope

### Single user, no login

The brief describes "your own spending" throughout, with no mention of accounts. One demo user is seeded and resolved by email in `app/api/deps.py`.

Every query is still scoped by `user_id` and every table carries the foreign key, so adding real auth means changing one function, not the data model.

### "Somewhere sensible" for row detail is a centred modal, and a bottom sheet on mobile

The brief allows a drawer or a modal. A modal keeps the user's place in a 200-page table — a drawer that slides over the rows makes it harder to see the row you came from. Below 560px it becomes a bottom sheet, which is within thumb reach.

### Charts show spend, not activity

Both charts count successful, positive, non-outlier payments only. A failed payment is not spending, and including failures would make the category chart a chart of attempts rather than money.

The stat tiles carry the counts that the charts deliberately leave out — successes, failures and pending — so nothing is lost.

### Clicking an active chart selection clears it

Chart clicks are toggles. Clicking the already-selected slice or month removes the filter.

Without this, a user who filters by clicking a slice has no obvious way back — the chart offers no visible "off" affordance, and they would have to find the filter chip.

### Filter state lives in the URL

Filters, sort, page and page size are all query params, so a filtered view can be shared or bookmarked and the Back button undoes a filter rather than leaving the page.

The cost: typing in the search box would push a history entry per keystroke, so search is debounced and the URL is updated with `replace`.

### 50 rows per page

Default 50, with 25 and 100 available. Fifty fills a laptop viewport without the page feeling endless, and keeps each response small.

---

## Deliberately not built

- **Paying a bill.** The app is described as one for paying card bills, but the required scope is the transactions and rewards dashboard. There is no payment flow, so transactions are read-only.
- **Reward stock limits.** `rewards` has `is_active` but no inventory count. The `409 reward_inactive` path exists and is handled by the UI, but nothing sets it.
- **Coin expiry.** Real programmes expire coins. Out of scope and never mentioned in the brief.
