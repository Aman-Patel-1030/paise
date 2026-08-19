"""Shared route dependencies."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import Depends, Query

from app.config import get_settings
from app.db import get_connection
from app.schemas import TransactionFilters, TransactionStatus


def current_user_id(conn=Depends(get_connection)) -> int:
    """The signed-in user.

    Single-user app, so this resolves the seeded demo account by email rather
    than reading a session. Every query downstream is already scoped by the id
    it returns, so swapping this for real auth touches only this function.
    """
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM users WHERE email = %s", (get_settings().demo_user_email,))
        row = cur.fetchone()
    if row is None:
        # Seed has not run. Fail loudly rather than returning empty dashboards.
        raise RuntimeError("No demo user found. Run: python -m scripts.seed")
    return row["id"]


def transaction_filters(
    search: Annotated[str | None, Query(max_length=120)] = None,
    category: Annotated[list[str] | None, Query()] = None,
    status: Annotated[list[TransactionStatus] | None, Query()] = None,
    method: Annotated[list[str] | None, Query()] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    amount_min: Annotated[Decimal | None, Query()] = None,
    amount_max: Annotated[Decimal | None, Query()] = None,
) -> TransactionFilters:
    """Parse the filter query string once, for every endpoint that needs it.

    Repeated params (`?category=Fuel&category=Travel`) become lists, which is
    what makes multi-select filters work without inventing a delimiter.
    """
    return TransactionFilters(
        search=search,
        categories=category or [],
        statuses=status or [],
        methods=method or [],
        date_from=date_from,
        date_to=date_to,
        amount_min=amount_min,
        amount_max=amount_max,
    )


FiltersDep = Annotated[TransactionFilters, Depends(transaction_filters)]
UserDep = Annotated[int, Depends(current_user_id)]
ConnDep = Annotated[object, Depends(get_connection)]
