"""Request and response models.

These are the API contract. The frontend's TypeScript types mirror them, so a
change here is a change there.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class TransactionStatus(str, Enum):
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    PENDING = "PENDING"


class SortField(str, Enum):
    DATE = "date"
    AMOUNT = "amount"


class SortDirection(str, Enum):
    ASC = "asc"
    DESC = "desc"


class TransactionFilters(BaseModel):
    """Every filter the dashboard can apply, all combinable.

    Held as one object so the same shape drives the table query, the two chart
    queries and the summary. That is what makes cross-filtering consistent:
    charts and table are always answering the same question.
    """

    search: str | None = Field(default=None, max_length=120)
    categories: list[str] = Field(default_factory=list)
    statuses: list[TransactionStatus] = Field(default_factory=list)
    methods: list[str] = Field(default_factory=list)
    date_from: date | None = None
    date_to: date | None = None
    amount_min: Decimal | None = None
    amount_max: Decimal | None = None


class Transaction(BaseModel):
    id: int
    external_id: str
    occurred_at: datetime
    merchant: str
    category: str
    amount: Decimal
    currency: str
    status: TransactionStatus
    method: str
    coins_earned: int
    # Surfaced so the detail view can be honest that a row was repaired on
    # import rather than pretending the source data was clean.
    anomalies: list[str] = Field(default_factory=list)


class Page(BaseModel):
    items: list[Transaction]
    total: int
    page: int
    page_size: int
    total_pages: int


class CategorySlice(BaseModel):
    category: str
    total: Decimal
    count: int


class MonthPoint(BaseModel):
    month: str  # YYYY-MM
    total: Decimal
    count: int


class Analytics(BaseModel):
    by_category: list[CategorySlice]
    by_month: list[MonthPoint]


class Summary(BaseModel):
    """Headline numbers for the current filter selection."""

    total_spend: Decimal
    transaction_count: int
    success_count: int
    failed_count: int
    pending_count: int
    average_spend: Decimal
    refund_total: Decimal
    # Rows the seed flagged as absurd amounts. They stay visible in the table
    # but are kept out of totals, and this count lets the UI say so out loud
    # rather than quietly reporting a different number than the table shows.
    excluded_outliers: int = 0


class FilterOptions(BaseModel):
    categories: list[str]
    methods: list[str]
    statuses: list[str]
    min_amount: Decimal
    max_amount: Decimal
    min_date: date | None
    max_date: date | None


class Balance(BaseModel):
    earned: int
    spent: int
    balance: int


class Reward(BaseModel):
    id: int
    slug: str
    title: str
    description: str
    coin_cost: int
    value_inr: Decimal | None
    icon: str
    affordable: bool


class RedeemRequest(BaseModel):
    reward_id: int


class Redemption(BaseModel):
    id: int
    reward_id: int
    reward_title: str
    coins_spent: int
    created_at: datetime


class RedeemResponse(BaseModel):
    redemption: Redemption
    balance: Balance


class ErrorBody(BaseModel):
    """Uniform error envelope so the UI can branch on `code`, not on prose."""

    code: Literal[
        "reward_not_found",
        "reward_inactive",
        "insufficient_coins",
        "validation_error",
        "internal_error",
    ]
    message: str
    detail: dict | None = None
