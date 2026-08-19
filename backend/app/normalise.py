"""Turning the supplied transactions.json into rows Postgres will accept.

The dataset is deliberately dirty. Every repair below is a real defect found by
profiling all 10,000 rows, and each one is recorded on the row it touched
(transactions.anomalies) rather than silently swallowed.

    timestamp   5 different encodings       ISO-Z, ISO+05:30, epoch millis,
                                            dd/mm/yyyy hh:mm:ss, date-only
    category    200 rows unusable           50 key absent, 100 null, 50 ""
    status      25 rows lowercase "success"
    amount      20 rows are strings         e.g. "5065.00"
    amount      148 rows negative           read as refunds, not errors
    amount      1 row 999999999.0           absurd vs a ~55k normal ceiling
    id          40 ids collide on different rows
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

# Naive timestamps carry no zone. Every merchant in the file is Indian and every
# amount is INR, so a wall-clock reading is IST, not UTC. Getting this wrong
# shifts ~1,556 rows by 5.5 hours and can move them across a month boundary in
# the trend chart.
IST = timezone(timedelta(hours=5, minutes=30))

UNCATEGORISED = "Uncategorised"

# Anything above this is treated as a data error rather than a real payment. The
# genuine distribution tops out near INR 55,000; the next values up are
# 518,900 / 742,350 / 999,999,999, which are entry errors, not spending.
OUTLIER_THRESHOLD = Decimal("500000")

VALID_STATUSES = {"SUCCESS", "FAILED", "PENDING"}
VALID_METHODS = {"UPI", "Credit Card", "Debit Card", "Netbanking"}

_ISO_Z = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
_DATE_ONLY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DMY = re.compile(r"^(\d{2})/(\d{2})/(\d{4})[ T](\d{2}):(\d{2}):(\d{2})$")


@dataclass
class Row:
    external_id: str
    occurred_at: datetime
    merchant: str
    category: str
    amount: Decimal
    currency: str
    status: str
    method: str
    anomalies: list[str] = field(default_factory=list)


class RowRejected(Exception):
    """Row could not be salvaged into something meaningful."""


def parse_timestamp(value: Any, anomalies: list[str]) -> datetime:
    """Accept all five encodings in the file, return an aware UTC datetime."""
    if value is None or isinstance(value, bool):
        raise RowRejected("timestamp missing")

    # Epoch milliseconds arrive as a bare JSON number.
    if isinstance(value, (int, float)):
        anomalies.append("timestamp:epoch_millis")
        return datetime.fromtimestamp(value / 1000, tz=timezone.utc)

    raw = str(value).strip()
    if not raw:
        raise RowRejected("timestamp empty")

    if _ISO_Z.match(raw):
        return datetime.strptime(raw, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)

    # Date with no time: midnight IST, and flag it. These rows have no real
    # time-of-day, so nothing hour-level should trust them.
    if _DATE_ONLY.match(raw):
        naive = datetime.strptime(raw, "%Y-%m-%d")
        anomalies.append("timestamp:date_only")
        return naive.replace(tzinfo=IST).astimezone(timezone.utc)

    # dd/mm/yyyy is day-first, not month-first. Confirmed from the data: it
    # contains values whose leading component exceeds 12 (e.g. 21/08/2025),
    # which is only valid if the first field is the day.
    match = _DMY.match(raw)
    if match:
        anomalies.append("timestamp:dd_mm_yyyy")
        day, month, year, hour, minute, second = (int(g) for g in match.groups())
        stamp = datetime(year, month, day, hour, minute, second, tzinfo=IST)
        return stamp.astimezone(timezone.utc)

    # ISO carrying a real offset (+05:30) is already unambiguous.
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise RowRejected("unparseable timestamp: {0!r}".format(raw)) from exc
    if parsed.tzinfo is None:
        anomalies.append("timestamp:naive")
        parsed = parsed.replace(tzinfo=IST)
    return parsed.astimezone(timezone.utc)


def parse_amount(value: Any, anomalies: list[str]) -> Decimal:
    if value is None:
        raise RowRejected("amount missing")

    if isinstance(value, str):
        anomalies.append("amount:string")
        try:
            amount = Decimal(value.strip().replace(",", ""))
        except InvalidOperation as exc:
            raise RowRejected("unparseable amount: {0!r}".format(value)) from exc
    elif isinstance(value, (int, float)):
        # str() first: Decimal(float) inherits the binary rounding error.
        amount = Decimal(str(value))
    else:
        raise RowRejected("unparseable amount: {0!r}".format(value))

    amount = amount.quantize(Decimal("0.01"))

    if amount < 0:
        anomalies.append("amount:negative_refund")
    if abs(amount) > OUTLIER_THRESHOLD:
        anomalies.append("amount:outlier")
    return amount


def normalise_status(value: Any, anomalies: list[str]) -> str:
    raw = ("" if value is None else str(value)).strip()
    upper = raw.upper()
    if upper not in VALID_STATUSES:
        raise RowRejected("unknown status: {0!r}".format(value))
    if raw != upper:
        anomalies.append("status:case")
    return upper


def normalise_method(value: Any) -> str:
    raw = ("" if value is None else str(value)).strip()
    if raw not in VALID_METHODS:
        raise RowRejected("unknown payment_method: {0!r}".format(value))
    return raw


def normalise_category(record: dict, anomalies: list[str]) -> str:
    """Absent key, null and "" all collapse to one honest bucket.

    Dropping these 200 rows would understate spend; inventing a category would
    lie. A visible Uncategorised bucket does neither.
    """
    if "category" not in record:
        anomalies.append("category:key_absent")
        return UNCATEGORISED

    value = record["category"]
    if value is None:
        anomalies.append("category:null")
        return UNCATEGORISED

    text = str(value).strip()
    if not text:
        anomalies.append("category:empty")
        return UNCATEGORISED
    return text


def normalise_row(record: dict) -> Row:
    anomalies: list[str] = []

    external_id = str(record.get("id") or "").strip()
    if not external_id:
        raise RowRejected("id missing")

    merchant = str(record.get("merchant") or "").strip()
    if not merchant:
        raise RowRejected("merchant missing")

    currency = str(record.get("currency") or "INR").strip().upper() or "INR"

    return Row(
        external_id=external_id,
        occurred_at=parse_timestamp(record.get("timestamp"), anomalies),
        merchant=merchant,
        category=normalise_category(record, anomalies),
        amount=parse_amount(record.get("amount"), anomalies),
        currency=currency,
        status=normalise_status(record.get("status"), anomalies),
        method=normalise_method(record.get("payment_method")),
        anomalies=anomalies,
    )
