"""Domain errors.

Services raise these; the API layer is the only place that knows they map to
HTTP status codes. That keeps business rules testable without a web client.
"""

from __future__ import annotations


class DomainError(Exception):
    code: str = "internal_error"
    status_code: int = 500
    message: str = "Something went wrong."

    def __init__(self, message: str | None = None, detail: dict | None = None) -> None:
        super().__init__(message or self.message)
        if message:
            self.message = message
        self.detail = detail


class RewardNotFound(DomainError):
    code = "reward_not_found"
    status_code = 404
    message = "That reward does not exist."


class RewardInactive(DomainError):
    # 409, not 404: the reward exists, it just cannot be redeemed right now.
    code = "reward_inactive"
    status_code = 409
    message = "That reward is no longer available."


class InsufficientCoins(DomainError):
    # 422 rather than 400: the request is well-formed, the account state is
    # what makes it unprocessable.
    code = "insufficient_coins"
    status_code = 422
    message = "You do not have enough coins for this reward."
