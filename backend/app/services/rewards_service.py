"""Rewards business logic: what may be redeemed, and what that costs."""

from __future__ import annotations

from app.repositories import rewards_repo
from app.schemas import Balance, RedeemResponse, Redemption, Reward
from app.services.errors import InsufficientCoins, RewardInactive, RewardNotFound


def get_balance(conn, user_id: int) -> Balance:
    return rewards_repo.get_balance(conn, user_id)


def list_rewards(conn, user_id: int) -> list[Reward]:
    return rewards_repo.list_rewards(conn, user_id)


def list_redemptions(conn, user_id: int) -> list[Redemption]:
    return rewards_repo.list_redemptions(conn, user_id)


def redeem(conn, user_id: int, reward_id: int) -> RedeemResponse:
    """Redeem a reward, or raise a DomainError explaining why not.

    Ordering matters and is deliberate:

      1. lock the user row, so a concurrent redeem cannot interleave;
      2. re-read the reward and the balance *inside* that lock, because a
         balance read before the lock is already stale;
      3. write the redemption.

    Everything happens on one connection inside one transaction, so a failure
    at any step leaves no partial redemption and no drifted balance. The
    frontend updates optimistically and rolls back on error, which is only
    safe because the server is authoritative here.
    """
    rewards_repo.lock_user(conn, user_id)

    reward = rewards_repo.get_reward(conn, reward_id)
    if reward is None:
        raise RewardNotFound()
    if not reward["is_active"]:
        raise RewardInactive()

    balance = rewards_repo.get_balance(conn, user_id)
    cost = reward["coin_cost"]
    if balance.balance < cost:
        raise InsufficientCoins(
            detail={"required": cost, "available": balance.balance, "short_by": cost - balance.balance}
        )

    redemption = rewards_repo.insert_redemption(conn, user_id, reward_id, cost)
    return RedeemResponse(redemption=redemption, balance=rewards_repo.get_balance(conn, user_id))
