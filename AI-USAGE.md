# AI usage

## What was used

**Claude Code (Opus 5)** — used throughout, as the primary tool. It wrote the large majority of the code in this repo, working from the brief and from my direction on scope, product calls and architecture.

The workflow was not "generate a project". It was: profile the dataset first, decide what the data actually forced, then build in layers — schema and seed, API, then frontend — verifying each layer against the real database and a real browser before moving on. Commits map to those layers.

Where it was genuinely useful:

- **Profiling the dataset.** Writing throwaway scripts to count timestamp formats, find id collisions, and characterise the amount distribution. This is exactly the sort of tedious, high-value work that is easy to skip by hand and is what surfaced the 40 duplicate ids and the day-first date question.
- **Boilerplate with known shapes** — Pydantic models, the CSS reset, the repetitive parts of the token file.
- **Browser-driving verification.** Scripting Playwright to walk the whole flow and assert on it. This found two CSS bugs I would otherwise have shipped (both below).

Where it needed the most correction: **CSS that only fails at specific viewport widths**, and **anything where the right answer depends on judgement about the data rather than on code being valid**. Both categories are below.

---

## Things the AI got wrong that I had to fix

### 1. Hiding table columns via `<col>` — silently wrong, and only visible at 360px

For the responsive table, the first implementation put the column-width classes on `<col>` elements in a `<colgroup>` and hid columns in the media query like this:

```css
@media (max-width: 900px) {
  .colCategory,
  .colMethod,
  .colCoins {
    display: none;   /* <- does nothing useful */
  }
}
```

This looks completely reasonable, typechecks, builds, lints clean, and is wrong. Browsers only reliably honour `width`, `visibility`, `background` and `border` on a `<col>` element — `display: none` does not hide the cells in that column. So on mobile the category, method and coin cells were all still rendering, and because `table-layout: fixed` was dividing a fixed width among seven columns, the amount column got squeezed off the right edge entirely.

I only caught it because I screenshotted the page at 360px and looked at it. Every automated check was green: the build passed, ESLint passed, and my own overflow assertion (`scrollWidth - clientWidth === 0`) *also* passed — the page did not overflow, the content was just crushed.

The fix was to hide the `<td>`/`<th>` elements directly and separately zero the `<col>` widths, because the `<col>` still reserves its share of a fixed-layout table even when every cell in it is hidden:

```css
.cellCategory, .cellMethod, .cellCoins { display: none; }
.colCategory,  .colMethod,  .colCoins  { width: 0; }
```

**The lesson I took from it:** a passing assertion is not the same as a correct layout. For CSS specifically, I stopped trusting anything I had not actually looked at, and started screenshotting every breakpoint.

### 2. The dashboard confidently reported ₹106 crore of spend

The first working version of the analytics and summary endpoints aggregated every successful transaction. Correct SQL, correct joins, correct filters — and the dashboard displayed a total spend of **₹1,06,20,42,661** and an average payment of **₹1,22,751**.

Both numbers are garbage, and they are garbage because of a single row: the `999999999.0` amount in the source data. One row out of 10,000 was inflating total spend by 17x and the average by 17x, and making the Groceries slice of the category donut 40x larger than every other category combined.

The AI had faithfully implemented what I asked for and would have happily left it there. Nothing errored. The tests passed. The chart rendered beautifully — of one enormous slice.

What I actually wanted required a product judgement it had not made: those three implausible rows are data errors, not spending, and they should be excluded from every aggregate while remaining visible in the table. Getting there meant deciding on a threshold (₹500,000, chosen because it sits in a wide empty gap in the distribution rather than being reverse-engineered to catch exactly three rows), threading an `amount:outlier` flag from the seed through to the query layer, excluding it from totals, averages, both charts *and* the amount-filter bounds — and then surfacing "3 outliers excluded" in the UI, so the headline number does not silently contradict the table below it.

**The lesson:** the AI optimises for code that runs. It does not know that a number is absurd. Anywhere the correct behaviour depends on judgement about what the data *means*, I had to supply that judgement — and the failure mode is not an error message, it is a plausible-looking dashboard that is wrong.

---

## Smaller fixes, for completeness

- **Merchant name and reference ID rendered on one line** (`ZeptoTXN2025004061`). The markup used nested `<span>`s expecting them to stack; spans are inline. Needed `display: flex; flex-direction: column`. Caught by looking at a screenshot.
- **Status badge collided with the amount column at 360px.** The badge needs ~68px, its column was ~52px. Fixed by moving the badge under the merchant name below 560px. Again, only visible in a screenshot.
- **The Docker Compose file would not start Postgres 18.** It mounted the volume at `/var/lib/postgresql/data`, which is correct for Postgres ≤17 and refused outright on 18 — the image now wants the mount one level up. A real error message, so this one was fast to fix.
- **A test asserted the wrong timestamp.** The epoch-millis test was written with convoluted inline arithmetic (`datetime(...).replace(...)` chained off a modulo) that computed the wrong expected value. I replaced it by actually evaluating the conversion and pinning the literal result.

---

## What I did not delegate

The things that decide whether this submission is any good were mine: what the data meant and what to do about it, the coin cap and refund policy, excluding outliers while keeping them visible, putting filter state in the URL, choosing pagination over virtualisation, and the ordering inside the redeem transaction that makes double-spending impossible.

I can walk through and change any file in this repo. The two bugs above are the clearest evidence of how the work actually went: the AI wrote code that built and passed, and the parts that were wrong were only found by running the thing and looking at it.
