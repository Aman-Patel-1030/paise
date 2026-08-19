"""Redeem endpoint tests against a real Postgres.

Skipped automatically when no database is reachable, so `pytest` still passes
on a machine that has not run the seed.

Every test runs inside a transaction that is rolled back afterwards, so the
suite never leaves redemptions behind in the dev database.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.api.deps import current_user_id
from app.config import get_settings
from app.db import get_connection
from app.main import create_app

psycopg = pytest.importorskip("psycopg")


@pytest.fixture(scope="session")
def db_url() -> str:
    return get_settings().database_url


@pytest.fixture
def conn(db_url):
    try:
        connection = psycopg.connect(db_url, row_factory=psycopg.rows.dict_row)
    except Exception as exc:  # pragma: no cover - environment dependent
        pytest.skip("No database available: {0}".format(exc))

    with connection:
        # Never commit: whatever a test writes is discarded at the end.
        yield connection
        connection.rollback()


@pytest.fixture
def client(conn):
    """A client bound to the test's own uncommitted transaction.

    Overriding the connection dependency is what lets a test drain the balance,
    call the API, and have the API see that drained balance.
    """
    app = create_app()
    app.dependency_overrides[get_connection] = lambda: conn

    with conn.cursor() as cur:
        cur.execute("SELECT id FROM users ORDER BY id LIMIT 1")
        row = cur.fetchone()
    if row is None:
        pytest.skip("Database has no seeded user. Run: python -m scripts.seed")
    app.dependency_overrides[current_user_id] = lambda: row["id"]

    with TestClient(app) as test_client:
        test_client.user_id = row["id"]
        yield test_client


def _balance(client) -> int:
    return client.get("/api/balance").json()["balance"]


def _cheapest_reward(client) -> dict:
    rewards = client.get("/api/rewards").json()
    return min(rewards, key=lambda r: r["coin_cost"])


def test_redeem_deducts_exactly_the_reward_cost(client):
    reward = _cheapest_reward(client)
    before = _balance(client)

    response = client.post("/api/redeem", json={"reward_id": reward["id"]})

    assert response.status_code == 201
    body = response.json()
    assert body["redemption"]["coins_spent"] == reward["coin_cost"]
    # The response carries the authoritative balance, and it agrees with a
    # fresh read. This is what the optimistic UI reconciles against.
    assert body["balance"]["balance"] == before - reward["coin_cost"]
    assert _balance(client) == before - reward["coin_cost"]


def test_redeem_unknown_reward_is_404_and_leaves_balance_untouched(client):
    before = _balance(client)

    response = client.post("/api/redeem", json={"reward_id": 999_999})

    assert response.status_code == 404
    assert response.json()["code"] == "reward_not_found"
    assert _balance(client) == before


def test_redeem_is_rejected_when_balance_is_too_low(client, conn):
    reward = _cheapest_reward(client)

    # Spend the balance down to one coin short of the cheapest reward.
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO redemptions (user_id, reward_id, coins_spent) "
            "SELECT %s, %s, balance - %s FROM coin_balances WHERE user_id = %s",
            (client.user_id, reward["id"], reward["coin_cost"] - 1, client.user_id),
        )

    before = _balance(client)
    response = client.post("/api/redeem", json={"reward_id": reward["id"]})

    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "insufficient_coins"
    assert body["detail"]["short_by"] == 1
    # The failed call must not have moved the balance.
    assert _balance(client) == before


def test_rewards_report_affordability_against_the_live_balance(client, conn):
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO redemptions (user_id, reward_id, coins_spent) "
            "SELECT %s, 1, balance FROM coin_balances WHERE user_id = %s AND balance > 0",
            (client.user_id, client.user_id),
        )

    rewards = client.get("/api/rewards").json()
    assert rewards, "catalogue should not be empty"
    assert all(r["affordable"] is False for r in rewards)


def test_malformed_payload_returns_coded_validation_error(client):
    response = client.post("/api/redeem", json={"reward_id": "not-a-number"})

    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
