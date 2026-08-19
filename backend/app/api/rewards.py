"""Coin balance, rewards catalogue and the redeem endpoint."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.api.deps import ConnDep, UserDep
from app.schemas import Balance, ErrorBody, RedeemRequest, RedeemResponse, Redemption, Reward
from app.services import rewards_service

router = APIRouter(prefix="/api", tags=["rewards"])


@router.get("/balance", response_model=Balance, summary="Coin balance")
def get_balance(conn: ConnDep, user_id: UserDep) -> Balance:
    return rewards_service.get_balance(conn, user_id)


@router.get("/rewards", response_model=list[Reward], summary="Rewards catalogue")
def list_rewards(conn: ConnDep, user_id: UserDep) -> list[Reward]:
    """Each reward carries `affordable`, computed against the live balance, so
    the UI does not have to re-derive the same rule the server enforces."""
    return rewards_service.list_rewards(conn, user_id)


@router.get("/redemptions", response_model=list[Redemption], summary="Redemption history")
def list_redemptions(conn: ConnDep, user_id: UserDep) -> list[Redemption]:
    return rewards_service.list_redemptions(conn, user_id)


@router.post(
    "/redeem",
    response_model=RedeemResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Redeem a reward",
    responses={
        404: {"model": ErrorBody, "description": "Reward does not exist"},
        409: {"model": ErrorBody, "description": "Reward is no longer active"},
        422: {"model": ErrorBody, "description": "Balance too low"},
    },
)
def redeem(payload: RedeemRequest, conn: ConnDep, user_id: UserDep) -> RedeemResponse:
    """Spend coins on a reward.

    Validation lives in the service and raises DomainErrors, which the app-wide
    handler turns into the coded error envelope above. The response carries the
    authoritative post-redeem balance so the client can reconcile its
    optimistic update instead of guessing.
    """
    return rewards_service.redeem(conn, user_id, payload.reward_id)
