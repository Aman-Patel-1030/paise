"""All SQL that reads transactions.

The one idea worth knowing: `build_where` turns a TransactionFilters into a
single WHERE fragment, and the table query, both chart queries and the summary
all use it. Cross-filtering is therefore correct by construction rather than by
four query builders happening to agree.

Values are always bound as parameters. The only interpolated strings are the
sort column and direction, and both come from a closed whitelist.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from app.schemas import (
    Analytics,
    CategorySlice,
    FilterOptions,
    MonthPoint,
    Page,
    SortDirection,
    SortField,
    Summary,
    Transaction,
    TransactionFilters,
)

# Sorting is always disambiguated by id. Without a unique tiebreaker, rows with
# an identical amount or timestamp can swap between pages and the user sees the
# same row twice while never seeing another.
_SORT_COLUMNS: dict[SortField, str] = {
    SortField.DATE: "t.occurred_at",
    SortField.AMOUNT: "t.amount",
}

_SELECT_COLUMNS = """
    t.id,
    t.external_id,
    t.occurred_at,
    m.name  AS merchant,
    c.name  AS category,
    t.amount,
    t.currency,
    t.status,
    t.method,
    t.coins_earned,
    t.anomalies
"""

_FROM = """
    FROM transactions t
    JOIN merchants  m ON m.id = t.merchant_id
    JOIN categories c ON c.id = t.category_id
"""

# What counts as "spend" in every aggregate.
#
# Successful payments only, refunds excluded, and rows the seed flagged as
# absurd amounts left out. That last one is not cosmetic: the single
# 999,999,999 row alone turns a ~62 lakh dataset into a 106 crore one and drags
# average spend from ~7,000 to ~122,000. The rows stay in the table, flagged,
# so nothing is hidden -- they just do not get to define the headline number.
_OUTLIER_FREE = " AND NOT ('amount:outlier' = ANY(t.anomalies))"
_SPEND_ONLY = " AND t.status = 'SUCCESS' AND t.amount > 0" + _OUTLIER_FREE


def build_where(user_id: int, filters: TransactionFilters) -> tuple[str, list]:
    """Compose the WHERE clause shared by every read in this module."""
    clauses = ["t.user_id = %s"]
    params: list = [user_id]

    if filters.search:
        # Unanchored match so "zon" finds Amazon; the pg_trgm index on
        # merchants.name keeps that off a sequential scan.
        clauses.append("m.name ILIKE %s")
        params.append("%{0}%".format(filters.search.strip()))

    if filters.categories:
        clauses.append("c.name = ANY(%s)")
        params.append(list(filters.categories))

    if filters.statuses:
        clauses.append("t.status = ANY(%s::transaction_status[])")
        params.append([s.value for s in filters.statuses])

    if filters.methods:
        clauses.append("t.method = ANY(%s::payment_method[])")
        params.append(list(filters.methods))

    if filters.date_from:
        clauses.append("t.occurred_at >= %s")
        params.append(filters.date_from)

    if filters.date_to:
        # The user means the whole of the end day, so compare against the start
        # of the next one -- an inclusive date filter that drops same-day
        # transactions is the classic off-by-one here.
        clauses.append("t.occurred_at < %s")
        params.append(filters.date_to + timedelta(days=1))

    if filters.amount_min is not None:
        clauses.append("t.amount >= %s")
        params.append(filters.amount_min)

    if filters.amount_max is not None:
        clauses.append("t.amount <= %s")
        params.append(filters.amount_max)

    return " WHERE " + " AND ".join(clauses), params


def list_transactions(
    conn,
    user_id: int,
    filters: TransactionFilters,
    page: int,
    page_size: int,
    sort: SortField,
    direction: SortDirection,
) -> Page:
    where, params = build_where(user_id, filters)
    order_column = _SORT_COLUMNS[sort]
    order_dir = "ASC" if direction is SortDirection.ASC else "DESC"

    with conn.cursor() as cur:
        cur.execute("SELECT count(*) AS total {0} {1}".format(_FROM, where), params)
        total = cur.fetchone()["total"]

        offset = (page - 1) * page_size
        cur.execute(
            "SELECT {cols} {frm} {where} ORDER BY {order} {dir}, t.id {dir} "
            "LIMIT %s OFFSET %s".format(
                cols=_SELECT_COLUMNS, frm=_FROM, where=where, order=order_column, dir=order_dir
            ),
            params + [page_size, offset],
        )
        items = [Transaction(**row) for row in cur.fetchall()]

    total_pages = max(1, -(-total // page_size))  # ceiling division
    return Page(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_transaction(conn, user_id: int, transaction_id: int) -> Transaction | None:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT {cols} {frm} WHERE t.user_id = %s AND t.id = %s".format(
                cols=_SELECT_COLUMNS, frm=_FROM
            ),
            (user_id, transaction_id),
        )
        row = cur.fetchone()
    return Transaction(**row) if row else None


def analytics(conn, user_id: int, filters: TransactionFilters) -> Analytics:
    """Category breakdown and monthly trend, both under the active filters.

    Only SUCCESS rows count as spending, and refunds are excluded from the
    totals: a negative row would otherwise eat into a category's bar and make
    the chart read as less spend than actually happened.
    """
    where, params = build_where(user_id, filters)
    spend_only = _SPEND_ONLY

    with conn.cursor() as cur:
        cur.execute(
            "SELECT c.name AS category, SUM(t.amount) AS total, count(*) AS count "
            "{frm} {where}{spend} GROUP BY c.name ORDER BY total DESC".format(
                frm=_FROM, where=where, spend=spend_only
            ),
            params,
        )
        by_category = [CategorySlice(**row) for row in cur.fetchall()]

        # Bucket in IST, not UTC: a 01:00 IST payment belongs to the user's
        # month, and near a month boundary UTC bucketing would move it.
        cur.execute(
            "SELECT to_char(t.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month, "
            "SUM(t.amount) AS total, count(*) AS count "
            "{frm} {where}{spend} GROUP BY month ORDER BY month".format(
                frm=_FROM, where=where, spend=spend_only
            ),
            params,
        )
        by_month = [MonthPoint(**row) for row in cur.fetchall()]

    return Analytics(by_category=by_category, by_month=by_month)


def summary(conn, user_id: int, filters: TransactionFilters) -> Summary:
    where, params = build_where(user_id, filters)
    with conn.cursor() as cur:
        # `spend` is the same predicate the charts use, so the headline total
        # can never disagree with the sum of the category slices.
        cur.execute(
            """
            SELECT
                COALESCE(SUM(t.amount) FILTER (WHERE {spend}), 0)        AS total_spend,
                count(*)                                                 AS transaction_count,
                count(*) FILTER (WHERE t.status = 'SUCCESS')             AS success_count,
                count(*) FILTER (WHERE t.status = 'FAILED')              AS failed_count,
                count(*) FILTER (WHERE t.status = 'PENDING')             AS pending_count,
                COALESCE(AVG(t.amount) FILTER (WHERE {spend}), 0)        AS average_spend,
                COALESCE(-SUM(t.amount) FILTER (WHERE t.amount < 0), 0)  AS refund_total,
                count(*) FILTER (WHERE 'amount:outlier' = ANY(t.anomalies)) AS excluded_outliers
            {frm} {where}
            """.format(
                frm=_FROM,
                where=where,
                spend="t.status = 'SUCCESS' AND t.amount > 0"
                + " AND NOT ('amount:outlier' = ANY(t.anomalies))",
            ),
            params,
        )
        row = cur.fetchone()

    return Summary(
        total_spend=row["total_spend"],
        transaction_count=row["transaction_count"],
        success_count=row["success_count"],
        failed_count=row["failed_count"],
        pending_count=row["pending_count"],
        average_spend=Decimal(row["average_spend"]).quantize(Decimal("0.01")),
        refund_total=row["refund_total"],
        excluded_outliers=row["excluded_outliers"],
    )


def filter_options(conn, user_id: int) -> FilterOptions:
    """Bounds for the filter controls, read from the data rather than hardcoded."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT DISTINCT c.name FROM transactions t "
            "JOIN categories c ON c.id = t.category_id WHERE t.user_id = %s ORDER BY c.name",
            (user_id,),
        )
        categories = [row["name"] for row in cur.fetchall()]

        # Outliers are excluded from the bounds too. With them in, the amount
        # slider spans 0 to 999,999,999 and every real transaction collapses
        # into the first pixel of the track.
        cur.execute(
            "SELECT MIN(amount) AS min_amount, MAX(amount) AS max_amount, "
            "MIN(occurred_at) AS min_date, MAX(occurred_at) AS max_date "
            "FROM transactions WHERE user_id = %s "
            "AND NOT ('amount:outlier' = ANY(anomalies))",
            (user_id,),
        )
        bounds = cur.fetchone()

    min_date: date | None = bounds["min_date"].date() if bounds["min_date"] else None
    max_date: date | None = bounds["max_date"].date() if bounds["max_date"] else None

    return FilterOptions(
        categories=categories,
        methods=["UPI", "Credit Card", "Debit Card", "Netbanking"],
        statuses=["SUCCESS", "FAILED", "PENDING"],
        min_amount=bounds["min_amount"] or Decimal("0"),
        max_amount=bounds["max_amount"] or Decimal("0"),
        min_date=min_date,
        max_date=max_date,
    )
