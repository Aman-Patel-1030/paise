# Paise

A consumer app for paying credit-card bills, earning reward coins, and looking at where the money went.

Ten thousand transactions, a hand-built table that stays smooth across all of them, two charts that filter the table and are filtered by it, and a rewards flow that cannot leave your coin balance showing a number the server disagrees with.

Built as a take-home for Digital Alpha Technologies.

## Live

| | |
| --- | --- |
| **App** | **https://paise-xi.vercel.app** |
| API | https://paise-rnro.onrender.com |
| API docs | https://paise-rnro.onrender.com/docs |
| Health | https://paise-rnro.onrender.com/health |

Vercel + Render + Neon (PostgreSQL 18), all on free tiers.

> **The API sleeps.** Render's free tier spins down after ~15 minutes idle, so the
> first page load after a quiet spell can take 30-50 seconds while it wakes. Every
> load after that is normal. If the dashboard looks stuck on skeletons, give it a
> moment or reload once.

---

## The stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, CSS Modules |
| State | URL search params for filters/sort/page, TanStack Query for server cache |
| Charts | Recharts |
| Backend | FastAPI, psycopg 3 (raw SQL, no ORM) |
| Database | PostgreSQL 18 |
| Table | Hand-built. No component library, per the brief. |

Filtering, sorting and pagination all run in Postgres. The browser never receives more than one page of rows.

---

## Running it locally

Needs Docker, Python 3.11+ and Node 20+. Should take about three minutes.

### 1. Start Postgres

```bash
cp .env.example .env
docker compose up -d
```

Postgres 18 comes up on host port **5433** (not 5432, so it will not fight an existing local Postgres).

### 2. Seed the database — the one command

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

python -m scripts.seed
```

That single command creates the schema, cleans the dataset, and loads all 10,000 rows. It is idempotent — run it as often as you like. It prints exactly what it had to repair:

```
Cleaned  10,000 rows (0 rejected)

  Repairs applied to the source data:
    timestamp:epoch_millis      1,007
    timestamp:dd_mm_yyyy          841
    timestamp:date_only           715
    amount:negative_refund        148
    category:null                 100
    category:key_absent            50
    category:empty                 50
    status:case                    25
    amount:string                  20
    amount:outlier                  3

Done in 1.3s
  transactions 10,000   merchants 49   categories 11
  rewards 6             coin balance 362,729
```

### 3. Start the API

```bash
# still in backend/, venv active
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: <http://localhost:8000/docs>

### 4. Start the frontend

```bash
cd ../frontend
npm install
npm run dev
```

Open <http://localhost:3000>.

### Tests

```bash
cd backend && python -m pytest        # 25 tests
```

The redeem-endpoint tests run against the real database inside a transaction that is rolled back, so they leave nothing behind. They skip automatically if no database is reachable.

---

## What the API exposes

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/transactions` | Filtered, sorted, paginated rows |
| `GET` | `/api/transactions/summary` | Headline totals for the current filters |
| `GET` | `/api/transactions/analytics` | Category breakdown + monthly trend |
| `GET` | `/api/transactions/filters` | Filter bounds read from the data |
| `GET` | `/api/transactions/{id}` | One transaction |
| `GET` | `/api/balance` | Coin balance (earned / spent / net) |
| `GET` | `/api/rewards` | Catalogue, each marked affordable or not |
| `GET` | `/api/redemptions` | Redemption history |
| `POST` | `/api/redeem` | Spend coins, with validation |
| `GET` | `/health` | Liveness + database check |

All filter params combine, and repeat for multi-select:

```
/api/transactions?category=Fuel&category=Travel&status=SUCCESS
                 &search=amazon&date_from=2025-08-01&date_to=2025-08-31
                 &amount_min=1000&amount_max=5000
                 &sort=amount&direction=desc&page=2&page_size=50
```

Redeem failures return a coded envelope so the UI branches on `code`, never on prose:

| Status | `code` | When |
| --- | --- | --- |
| `404` | `reward_not_found` | No such reward |
| `409` | `reward_inactive` | Exists but withdrawn |
| `422` | `insufficient_coins` | Balance too low (includes `short_by`) |
| `422` | `validation_error` | Malformed request body |

---

## What the data turned out to be

The dataset is deliberately dirty, and a lot of the work went here. Profiling all 10,000 rows found:

| Problem | Rows | What the seed does |
| --- | --- | --- |
| `timestamp` in **five** encodings | 10,000 | ISO-Z, ISO+05:30, epoch millis (as a bare number), `dd/mm/yyyy hh:mm:ss`, date-only — all parsed to `timestamptz` |
| `category` unusable | 200 | 50 key absent, 100 `null`, 50 `""` → one visible `Uncategorised` bucket |
| `status` lowercase `"success"` | 25 | Normalised to the enum |
| `amount` as a **string** | 20 | `"5065.00"` → `NUMERIC` |
| `amount` negative | 148 | Read as refunds; shown in green with a `+`, earn no coins |
| `amount` absurd | 3 | `999999999`, `742350`, `518900` — kept and flagged, excluded from totals |
| **`id` collisions** | 40 | Same id, genuinely different rows — so `id` cannot be the primary key |

Two of these are worth calling out because they change what the app shows:

**The outlier.** That single `999999999.0` row turns ₹6.08 crore of spend into ₹106 crore and drags average payment from ₹7,027 to ₹122,751. Dropping the row would hide real data; including it makes every headline number meaningless. So the rows stay visible in the table, flagged, and are excluded from totals — and the UI says `3 outliers excluded` on the spend tile rather than quietly reporting a different number than the table shows.

**Day-first dates.** `dd/mm/yyyy` was confirmed as day-first, not month-first: 498 of those 841 rows have a leading component above 12, which is only valid if the first field is the day. Reading them as month-first would have silently mangled the other 343.

Every repair is recorded on the row it touched, in `transactions.anomalies[]`. Open any flagged row in the table and the detail dialog tells you what was fixed and why.

---

## Done / not done

### Done

**Core**
- Hand-built table over the full 10k rows — sticky header, sortable date and amount, keyboard-reachable rows, loading / empty / error states, holds together at 360px
- Combinable filters: category, status, method, date range, amount range, plus type-ahead merchant search
- Row click opens a detail dialog
- Both charts: category donut and monthly trend
- Rewards: balance always visible in the header, six-item catalogue, select → confirm → done
- Backend rejects unaffordable and non-existent redeems with proper status codes
- PostgreSQL 18, real schema, one-command seed

**Nice-to-have**
- Server-side pagination, filtering and sorting — the browser never gets 10k rows
- Optimistic balance update with a verified rollback on failure
- Hand-built modal: focus trap, Escape to close, focus restored to the trigger, scroll lock, portal
- Chart-to-table filtering

**Bonus**
- **Two-way** cross-filtering — table filters reshape the charts, chart clicks filter the table
- 25 backend tests, including four on the redeem endpoint
- Accessibility: semantic table markup, `aria-sort`, live regions, skip link, focus-visible rings, status never conveyed by colour alone, full keyboard operation
- Light and dark themes, no flash on load
- URL-shareable dashboard state

### Not done

- **No demo video.** The app is deployed and the link above is live, so the video was optional.
- No authentication. Single-user app with one seeded demo account (see ASSUMPTIONS).
- No frontend test suite. The UI was verified by driving a real browser (Playwright) through the full flow — table, sort, search, cross-filter, modal focus trap, redeem success and redeem failure rollback — but those checks were scaffolding, not a committed suite.

### Known issues

- **Cold start on the hosted API.** Render's free tier sleeps after ~15 minutes idle; the first request then takes 30-50 seconds. Nothing is wrong when this happens, and it does not affect local runs.
- `npm audit` reports 3 high-severity advisories in transitive Next.js build dependencies (`postcss`, `sharp`). `npm audit fix --force` downgrades Next.js and breaks the build, so they are left in place. Neither is reachable at runtime in this app.
- The trend chart's first and last months are partial (data runs 30 Jun 2025 to 15 Jul 2026), so the line dips at both ends. Real, not a bug, but it reads as a drop-off.
- The amount filter is two number inputs rather than a dual-handle slider. Faster to use precisely; less pretty.
- Pagination beyond very deep pages uses `OFFSET`, which is fine at 10k rows but would want keyset pagination at 10M.
- The seed drops and recreates every table. Correct for a take-home, wrong for anything with real data in it.

---

## How it is deployed

Nothing is hardcoded — the backend reads `DATABASE_URL` and `CORS_ORIGINS`, the frontend reads `NEXT_PUBLIC_API_URL`. To reproduce it:

1. **Postgres — Neon.** Create a project, take the connection string. Seed it once
   from your machine, using the **direct** (non-pooled) host, because Neon's pooler
   runs transaction-mode pooling and will not accept `CREATE EXTENSION` or the
   multi-statement schema transaction:
   `python -m scripts.seed --database-url "postgresql://...neon.tech/neondb?sslmode=require"`
2. **Backend — Render.** Root directory `backend`, build `pip install -r requirements.txt`,
   start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `DATABASE_URL` to the
   **pooled** host and `CORS_ORIGINS` to the frontend origin. Pick the region your
   database is in.
3. **Frontend — Vercel.** Root directory `frontend`, framework Next.js, and set
   `NEXT_PUBLIC_API_URL` to the Render URL **before** the first build — it is inlined
   at build time, so changing it later needs a redeploy, not just an env edit.
   Turn off Deployment Protection, or the public link asks visitors to log in to Vercel.

---

## Repo layout

```
backend/
  app/
    api/            routes only — no SQL, no business rules
    services/       business rules — no HTTP, no SQL
    repositories/   SQL only
    normalise.py    the data cleaning, with every defect documented
    rewards_rules.py  coin maths, shared by the seed and the API
  sql/schema.sql    the schema
  scripts/seed.py   the one-command seed
  tests/            25 tests
frontend/
  src/
    styles/tokens.css     design tokens — every colour and space in the app
    components/ui/        Button, Card, Badge, Modal, Toast, States
    components/transactions/  the table, filters, pagination, detail
    components/analytics/     charts and stat tiles
    components/rewards/       catalogue and redeem flow
    lib/                  API client, types, formatting, hooks
data/transactions.json
```

Also worth reading: **ASSUMPTIONS.md** (product calls where the brief was open), **DECISIONS.md** (technical choices and why), **AI-USAGE.md** (what AI wrote, and what it got wrong).
