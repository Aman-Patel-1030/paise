"""Transaction and analytics endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query

from app.api.deps import ConnDep, FiltersDep, UserDep
from app.schemas import (
    Analytics,
    FilterOptions,
    Page,
    SortDirection,
    SortField,
    Summary,
    Transaction,
)
from app.services import transactions_service

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.get("", response_model=Page, summary="List transactions")
def list_transactions(
    conn: ConnDep,
    user_id: UserDep,
    filters: FiltersDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    sort: SortField = SortField.DATE,
    direction: SortDirection = SortDirection.DESC,
) -> Page:
    """Filtered, sorted, paginated. The browser never receives all 10k rows."""
    return transactions_service.list_transactions(
        conn, user_id, filters, page=page, page_size=page_size, sort=sort, direction=direction
    )


@router.get("/summary", response_model=Summary, summary="Headline totals")
def summary(conn: ConnDep, user_id: UserDep, filters: FiltersDep) -> Summary:
    return transactions_service.summary(conn, user_id, filters)


@router.get("/analytics", response_model=Analytics, summary="Category and monthly breakdown")
def analytics(conn: ConnDep, user_id: UserDep, filters: FiltersDep) -> Analytics:
    """Both charts, under the same filters as the table.

    Aggregation happens in Postgres over all matching rows, not over the
    current page, so the charts describe the whole selection.
    """
    return transactions_service.analytics(conn, user_id, filters)


@router.get("/filters", response_model=FilterOptions, summary="Available filter values")
def filter_options(conn: ConnDep, user_id: UserDep) -> FilterOptions:
    return transactions_service.filter_options(conn, user_id)


@router.get("/{transaction_id}", response_model=Transaction, summary="One transaction")
def get_transaction(
    conn: ConnDep,
    user_id: UserDep,
    transaction_id: Annotated[int, Path(ge=1)],
) -> Transaction:
    transaction = transactions_service.get_transaction(conn, user_id, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return transaction
