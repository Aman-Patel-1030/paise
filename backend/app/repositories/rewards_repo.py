"""Rewards catalogue, coin balance and redemption writes."""

from __future__ import annotations

from app.schemas import Balance, Redemption, Reward


def get_balance(conn, user_id: int) -> Balance:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT earned, spent, balance FROM coin_balances WHERE user_id = %s",
            (user_id,),
        )
        row = cur.fetchone()
    if row is None:
        return Balance(earned=0, spent=0, balance=0)
    return Balance(**row)


def list_rewards(conn, user_id: int) -> list[Reward]:
    balance = get_balance(conn, user_id).balance
    with conn.cursor() as cur:
        cur.execute(
            "SELECT id, slug, title, description, coin_cost, value_inr, icon "
            "FROM rewards WHERE is_active ORDER BY sort_order, id"
        )
        rows = cur.fetchall()
    return [Reward(**row, affordable=row["coin_cost"] <= balance) for row in rows]


def get_reward(conn, reward_id: int) -> dict | None:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT id, slug, title, coin_cost, is_active FROM rewards WHERE id = %s",
            (reward_id,),
        )
        return cur.fetchone()


def lock_user(conn, user_id: int) -> bool:
    """Take a row lock on the user for the duration of the transaction.

    This is what makes redeem safe: two concurrent requests for a user with
    just enough coins for one reward serialise here, so the second re-reads the
    balance *after* the first has committed and is correctly rejected. Checking
    the balance without the lock would let both through.
    """
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM users WHERE id = %s FOR UPDATE", (user_id,))
        return cur.fetchone() is not None


def insert_redemption(conn, user_id: int, reward_id: int, coins_spent: int) -> Redemption:
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO redemptions (user_id, reward_id, coins_spent) "
            "VALUES (%s, %s, %s) RETURNING id, reward_id, coins_spent, created_at",
            (user_id, reward_id, coins_spent),
        )
        row = cur.fetchone()
        cur.execute("SELECT title FROM rewards WHERE id = %s", (reward_id,))
        title = cur.fetchone()["title"]
    return Redemption(**row, reward_title=title)


def list_redemptions(conn, user_id: int, limit: int = 20) -> list[Redemption]:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT r.id, r.reward_id, r.coins_spent, r.created_at, w.title AS reward_title "
            "FROM redemptions r JOIN rewards w ON w.id = r.reward_id "
            "WHERE r.user_id = %s AND r.status = 'CONFIRMED' "
            "ORDER BY r.created_at DESC LIMIT %s",
            (user_id, limit),
        )
        return [Redemption(**row) for row in cur.fetchall()]
