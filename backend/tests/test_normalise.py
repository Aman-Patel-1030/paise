"""The cleaning rules, pinned against the actual defects in the dataset.

These are pure-function tests: no database, no HTTP. If someone later "tidies"
the normaliser, these are what catch it.
"""

from datetime import datetime, timezone
from decimal import Decimal

import pytest

from app.normalise import RowRejected, normalise_row, parse_amount, parse_timestamp
from app.rewards_rules import coins_for


class TestTimestamps:
    def test_iso_z(self):
        anomalies = []
        assert parse_timestamp("2025-10-03T21:03:27Z", anomalies) == datetime(
            2025, 10, 3, 21, 3, 27, tzinfo=timezone.utc
        )
        assert anomalies == []

    def test_epoch_millis(self):
        anomalies = []
        result = parse_timestamp(1768265109000, anomalies)
        assert result == datetime(2026, 1, 13, 0, 45, 9, tzinfo=timezone.utc)
        assert "timestamp:epoch_millis" in anomalies

    def test_date_only_is_midnight_ist(self):
        anomalies = []
        result = parse_timestamp("2025-07-03", anomalies)
        # Midnight IST is 18:30 UTC the previous day.
        assert result == datetime(2025, 7, 2, 18, 30, tzinfo=timezone.utc)
        assert "timestamp:date_only" in anomalies

    def test_dd_mm_yyyy_is_day_first(self):
        anomalies = []
        # 21 cannot be a month, so this must parse as 21 August.
        result = parse_timestamp("21/08/2025 09:14:08", anomalies)
        assert result.month == 8
        assert "timestamp:dd_mm_yyyy" in anomalies

    def test_iso_offset_is_converted_to_utc(self):
        anomalies = []
        result = parse_timestamp("2026-03-25T06:08:03+05:30", anomalies)
        assert result == datetime(2026, 3, 25, 0, 38, 3, tzinfo=timezone.utc)

    def test_missing_timestamp_rejected(self):
        with pytest.raises(RowRejected):
            parse_timestamp(None, [])


class TestAmounts:
    def test_string_amount_is_coerced_and_flagged(self):
        anomalies = []
        assert parse_amount("5065.00", anomalies) == Decimal("5065.00")
        assert "amount:string" in anomalies

    def test_float_avoids_binary_rounding(self):
        assert parse_amount(143.0, []) == Decimal("143.00")

    def test_negative_is_flagged_as_refund_not_dropped(self):
        anomalies = []
        assert parse_amount(-53652.71, anomalies) == Decimal("-53652.71")
        assert "amount:negative_refund" in anomalies

    def test_absurd_amount_flagged_as_outlier(self):
        anomalies = []
        parse_amount(999999999.0, anomalies)
        assert "amount:outlier" in anomalies

    def test_ordinary_large_amount_is_not_an_outlier(self):
        anomalies = []
        parse_amount(54945.56, anomalies)
        assert "amount:outlier" not in anomalies


class TestCategoryAndStatus:
    @pytest.mark.parametrize(
        "record, expected_flag",
        [
            ({"category": None}, "category:null"),
            ({"category": ""}, "category:empty"),
            ({}, "category:key_absent"),
        ],
    )
    def test_unusable_categories_collapse_to_uncategorised(self, record, expected_flag):
        base = {
            "id": "TXN1",
            "timestamp": "2025-10-03T21:03:27Z",
            "merchant": "Amazon",
            "amount": 100.0,
            "currency": "INR",
            "status": "SUCCESS",
            "payment_method": "UPI",
        }
        row = normalise_row({**base, **record})
        assert row.category == "Uncategorised"
        assert expected_flag in row.anomalies

    def test_lowercase_status_is_normalised(self):
        row = normalise_row(
            {
                "id": "TXN1",
                "timestamp": "2025-10-03T21:03:27Z",
                "merchant": "Amazon",
                "category": "Shopping",
                "amount": 100.0,
                "currency": "INR",
                "status": "success",
                "payment_method": "UPI",
            }
        )
        assert row.status == "SUCCESS"
        assert "status:case" in row.anomalies


class TestCoinRules:
    def test_one_coin_per_hundred_rupees(self):
        assert coins_for(Decimal("912.62"), "SUCCESS") == 9

    def test_capped_per_transaction(self):
        assert coins_for(Decimal("23820.00"), "SUCCESS") == 100

    @pytest.mark.parametrize("status", ["FAILED", "PENDING"])
    def test_only_successful_payments_earn(self, status):
        assert coins_for(Decimal("5000.00"), status) == 0

    def test_refunds_never_produce_negative_coins(self):
        assert coins_for(Decimal("-5000.00"), "SUCCESS") == 0
