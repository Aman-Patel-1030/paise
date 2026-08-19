"""Transaction reads.

Thin by design: the interesting work is SQL, and pushing filtering, sorting and
pagination into Postgres is the whole point (see DECISIONS.md). This layer
exists so routes never build queries and so page-size limits are enforced in
one place.
"""

from __future__ import annotations

from app.config import get_settings
from app.repositories import transactions_repo
from app.schemas import (
    Analytics,
    FilterOptions,
    Page,
    SortDirection,
    SortField,
    Summary,
    Transaction,
    TransactionFilters,
)


def list_transactions(
    conn,
    user_id: int,
    filters: TransactionFilters,
    page: int = 1,
    page_size: int = 50,
    sort: SortField = SortField.DATE,
    direction: SortDirection = SortDirection.DESC,
) -> Page:
    settings = get_settings()
    page = max(1, page)
    page_size = max(1, min(page_size, settings.max_page_size))
    return transactions_repo.list_transactions(
        conn, user_id, filters, page, page_size, sort, direction
    )


def get_transaction(conn, user_id: int, transaction_id: int) -> Transaction | None:
    return transactions_repo.get_transaction(conn, user_id, transaction_id)


def analytics(conn, user_id: int, filters: TransactionFilters) -> Analytics:
    return transactions_repo.analytics(conn, user_id, filters)


def summary(conn, user_id: int, filters: TransactionFilters) -> Summary:
    return transactions_repo.summary(conn, user_id, filters)


def filter_options(conn, user_id: int) -> FilterOptions:
    return transactions_repo.filter_options(conn, user_id)
