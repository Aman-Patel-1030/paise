-- =============================================================================
-- Paise — schema
--
-- Design notes (the "why" lives in DECISIONS.md, this is the short version):
--   * merchants / categories are lookup tables, not free text on the row.
--   * money is NUMERIC(14,2) — never float. INR only in this dataset, but the
--     currency column stays so a second currency doesn't need a migration.
--   * status / payment_method are native enums: small, closed, stable sets.
--   * transactions.external_id is the id from the source file. It is NOT unique:
--     the dataset ships 40 colliding ids on genuinely different rows, so the
--     surrogate bigint id is the real key.
--   * coins_earned is denormalised onto the row. Reward maths is a pure
--     function of (status, amount) and never changes retroactively, so
--     computing it once at seed beats recomputing it on every balance read.
--   * anomalies[] records what the seed had to repair, so the UI can be honest
--     about dirty source data instead of hiding it.
-- =============================================================================

BEGIN;

-- Unanchored ILIKE merchant search needs trigram indexing to stay off a seq scan.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

DROP TABLE IF EXISTS redemptions      CASCADE;
DROP TABLE IF EXISTS rewards          CASCADE;
DROP TABLE IF EXISTS transactions     CASCADE;
DROP TABLE IF EXISTS merchants        CASCADE;
DROP TABLE IF EXISTS categories       CASCADE;
DROP TABLE IF EXISTS users            CASCADE;
DROP TYPE  IF EXISTS transaction_status CASCADE;
DROP TYPE  IF EXISTS payment_method     CASCADE;
DROP TYPE  IF EXISTS redemption_status  CASCADE;

CREATE TYPE transaction_status AS ENUM ('SUCCESS', 'FAILED', 'PENDING');
CREATE TYPE payment_method     AS ENUM ('UPI', 'Credit Card', 'Debit Card', 'Netbanking');
CREATE TYPE redemption_status  AS ENUM ('CONFIRMED', 'REVERSED');

-- -----------------------------------------------------------------------------
-- users
-- The brief is a single-user app ("your own spending"). Modelling the user
-- anyway keeps the coin balance and redemptions attributable, and means
-- multi-user is a join away rather than a rewrite.
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id          BIGSERIAL   PRIMARY KEY,
    email       TEXT        NOT NULL UNIQUE,
    display_name TEXT       NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE categories (
    id    SMALLSERIAL PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE
);

CREATE TABLE merchants (
    id    SMALLSERIAL PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE
);

-- -----------------------------------------------------------------------------
-- transactions
-- -----------------------------------------------------------------------------
CREATE TABLE transactions (
    id           BIGSERIAL   PRIMARY KEY,
    user_id      BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    external_id  TEXT        NOT NULL,
    occurred_at  TIMESTAMPTZ NOT NULL,
    merchant_id  SMALLINT    NOT NULL REFERENCES merchants(id),
    category_id  SMALLINT    NOT NULL REFERENCES categories(id),
    amount       NUMERIC(14,2) NOT NULL,
    currency     CHAR(3)     NOT NULL DEFAULT 'INR',
    status       transaction_status NOT NULL,
    method       payment_method     NOT NULL,
    coins_earned INTEGER     NOT NULL DEFAULT 0 CHECK (coins_earned >= 0),
    anomalies    TEXT[]      NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes are shaped by the four things the dashboard actually does:
-- sort/filter by date, filter by category, filter by status, search merchant.
CREATE INDEX idx_txn_user_occurred  ON transactions (user_id, occurred_at DESC);
CREATE INDEX idx_txn_amount         ON transactions (amount);
CREATE INDEX idx_txn_category       ON transactions (category_id);
CREATE INDEX idx_txn_status         ON transactions (status);
CREATE INDEX idx_txn_method         ON transactions (method);
CREATE INDEX idx_txn_external_id    ON transactions (external_id);
-- Type-ahead merchant search is ILIKE '%term%'; a trigram index is what makes
-- an unanchored match use an index instead of scanning all 10k rows.
CREATE INDEX idx_merchant_name_trgm ON merchants USING gin (name gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- rewards catalogue + redemptions
-- -----------------------------------------------------------------------------
CREATE TABLE rewards (
    id          SMALLSERIAL PRIMARY KEY,
    slug        TEXT    NOT NULL UNIQUE,
    title       TEXT    NOT NULL,
    description TEXT    NOT NULL,
    coin_cost   INTEGER NOT NULL CHECK (coin_cost > 0),
    value_inr   NUMERIC(10,2),
    icon        TEXT    NOT NULL DEFAULT '',
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order  SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE redemptions (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reward_id   SMALLINT    NOT NULL REFERENCES rewards(id),
    -- Cost is copied, not joined: if the catalogue reprices tomorrow, history
    -- must still show what the user actually paid.
    coins_spent INTEGER     NOT NULL CHECK (coins_spent > 0),
    status      redemption_status NOT NULL DEFAULT 'CONFIRMED',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_redemption_user ON redemptions (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- coin balance
-- Earned coins live on transactions, spent coins on redemptions. Keeping the
-- arithmetic in one view means the API can never disagree with itself about
-- what the balance is.
-- -----------------------------------------------------------------------------
CREATE VIEW coin_balances AS
SELECT
    u.id AS user_id,
    COALESCE((SELECT SUM(t.coins_earned) FROM transactions t
              WHERE t.user_id = u.id AND t.status = 'SUCCESS'), 0)::BIGINT AS earned,
    COALESCE((SELECT SUM(r.coins_spent) FROM redemptions r
              WHERE r.user_id = u.id AND r.status = 'CONFIRMED'), 0)::BIGINT AS spent,
    (COALESCE((SELECT SUM(t.coins_earned) FROM transactions t
               WHERE t.user_id = u.id AND t.status = 'SUCCESS'), 0)
   - COALESCE((SELECT SUM(r.coins_spent) FROM redemptions r
               WHERE r.user_id = u.id AND r.status = 'CONFIRMED'), 0))::BIGINT AS balance
FROM users u;

COMMIT;
