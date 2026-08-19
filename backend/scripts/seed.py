"""One-command database setup: schema, reference data, and the 10k transactions.

    python -m scripts.seed                # from backend/, with DATABASE_URL set
    python -m scripts.seed --file ../data/transactions.json

Idempotent: it drops and rebuilds every table, so running it twice leaves the
same database rather than doubling the rows.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections import Counter
from pathlib import Path

import psycopg

# Allow `python scripts/seed.py` as well as `python -m scripts.seed`.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402
from app.normalise import RowRejected, normalise_row  # noqa: E402
from app.rewards_rules import coins_for  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
SCHEMA_PATH = BACKEND_DIR / "sql" / "schema.sql"
DEFAULT_DATA = BACKEND_DIR.parent / "data" / "transactions.json"

# Four to six rewards, per the brief. Costs are set against the ~362k coins the
# seed data earns, so the catalogue has both an impulse buy and a target to
# save toward rather than everything being affordable at once.
REWARDS = [
    {
        "slug": "amazon-250",
        "title": "Amazon voucher",
        "description": "INR 250 off your next Amazon order. Delivered as a code, valid 6 months.",
        "coin_cost": 2500,
        "value_inr": 250,
        "icon": "gift",
        "sort_order": 1,
    },
    {
        "slug": "statement-cashback-500",
        "title": "INR 500 statement cashback",
        "description": "Credited straight against your next card bill. No minimum spend.",
        "coin_cost": 5000,
        "value_inr": 500,
        "icon": "cash",
        "sort_order": 2,
    },
    {
        "slug": "fuel-surcharge-waiver",
        "title": "Fuel surcharge waiver",
        "description": "Surcharge waived on every fuel spend for the next 3 months.",
        "coin_cost": 3000,
        "value_inr": 300,
        "icon": "fuel",
        "sort_order": 3,
    },
    {
        "slug": "swiggy-300",
        "title": "Swiggy credit",
        "description": "INR 300 of Swiggy credit for orders over INR 500.",
        "coin_cost": 3000,
        "value_inr": 300,
        "icon": "food",
        "sort_order": 4,
    },
    {
        "slug": "movie-tickets",
        "title": "BookMyShow: 2 tickets",
        "description": "Buy one get one on any weekday show, at participating screens.",
        "coin_cost": 4000,
        "value_inr": 400,
        "icon": "ticket",
        "sort_order": 5,
    },
    {
        "slug": "annual-fee-waiver",
        "title": "Annual fee waiver",
        "description": "Your card's annual fee, waived for one year. The big one.",
        "coin_cost": 25000,
        "value_inr": 2500,
        "icon": "card",
        "sort_order": 6,
    },
]


def load_records(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, list):
        raise SystemExit("Expected the dataset to be a JSON array, got {0}".format(type(data).__name__))
    return data


def main() -> int:
    parser = argparse.ArgumentParser(description="Create the schema and load the dataset.")
    parser.add_argument("--file", type=Path, default=DEFAULT_DATA, help="Path to transactions.json")
    parser.add_argument("--database-url", default=None, help="Overrides DATABASE_URL")
    args = parser.parse_args()

    database_url = args.database_url or get_settings().database_url
    data_path = args.file.resolve()
    if not data_path.exists():
        raise SystemExit("Dataset not found: {0}".format(data_path))

    started = time.perf_counter()
    print("Reading  {0}".format(data_path))
    records = load_records(data_path)
    print("Parsed   {0:,} raw records".format(len(records)))

    rows = []
    anomaly_counts: Counter[str] = Counter()
    rejected: list[tuple[str, str]] = []

    for index, record in enumerate(records):
        try:
            row = normalise_row(record)
        except RowRejected as exc:
            rejected.append((str(record.get("id", "index {0}".format(index))), str(exc)))
            continue
        rows.append(row)
        anomaly_counts.update(row.anomalies)

    print("Cleaned  {0:,} rows ({1} rejected)".format(len(rows), len(rejected)))
    if anomaly_counts:
        print("\n  Repairs applied to the source data:")
        for name, count in anomaly_counts.most_common():
            print("    {0:<26} {1:>6,}".format(name, count))
    if rejected:
        print("\n  Rejected rows:")
        for external_id, reason in rejected[:20]:
            print("    {0}: {1}".format(external_id, reason))

    categories = sorted({row.category for row in rows})
    merchants = sorted({row.merchant for row in rows})

    print("\nConnecting to Postgres...")
    with psycopg.connect(database_url) as conn:
        with conn.cursor() as cur:
            print("Applying {0}".format(SCHEMA_PATH.relative_to(BACKEND_DIR)))
            cur.execute(SCHEMA_PATH.read_text(encoding="utf-8"))

            settings = get_settings()
            cur.execute(
                "INSERT INTO users (email, display_name) VALUES (%s, %s) RETURNING id",
                (settings.demo_user_email, "Demo User"),
            )
            user_id = cur.fetchone()[0]

            cur.executemany(
                "INSERT INTO categories (name) VALUES (%s)", [(name,) for name in categories]
            )
            cur.executemany(
                "INSERT INTO merchants (name) VALUES (%s)", [(name,) for name in merchants]
            )

            cur.execute("SELECT id, name FROM categories")
            category_ids = {name: cid for cid, name in cur.fetchall()}
            cur.execute("SELECT id, name FROM merchants")
            merchant_ids = {name: mid for mid, name in cur.fetchall()}

            print("Loading  transactions...")
            # COPY rather than INSERT: 10k rows in one stream instead of 10k
            # round trips. Takes the seed from tens of seconds to well under one.
            copy_sql = (
                "COPY transactions (user_id, external_id, occurred_at, merchant_id, "
                "category_id, amount, currency, status, method, coins_earned, anomalies) "
                "FROM STDIN"
            )
            with cur.copy(copy_sql) as copy:
                for row in rows:
                    copy.write_row(
                        (
                            user_id,
                            row.external_id,
                            row.occurred_at,
                            merchant_ids[row.merchant],
                            category_ids[row.category],
                            row.amount,
                            row.currency,
                            row.status,
                            row.method,
                            coins_for(row.amount, row.status),
                            row.anomalies,
                        )
                    )

            cur.executemany(
                "INSERT INTO rewards (slug, title, description, coin_cost, value_inr, icon, sort_order) "
                "VALUES (%(slug)s, %(title)s, %(description)s, %(coin_cost)s, %(value_inr)s, "
                "%(icon)s, %(sort_order)s)",
                REWARDS,
            )

            # The planner needs stats on a freshly loaded table or the first
            # few dashboard queries pick bad plans.
            cur.execute("ANALYZE transactions")

            cur.execute("SELECT balance FROM coin_balances WHERE user_id = %s", (user_id,))
            balance = cur.fetchone()[0]
            cur.execute("SELECT count(*) FROM transactions")
            loaded = cur.fetchone()[0]

        conn.commit()

    elapsed = time.perf_counter() - started
    print("\nDone in {0:.1f}s".format(elapsed))
    print("  transactions {0:,}".format(loaded))
    print("  merchants    {0:,}".format(len(merchants)))
    print("  categories   {0:,}".format(len(categories)))
    print("  rewards      {0:,}".format(len(REWARDS)))
    print("  coin balance {0:,}".format(balance))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
