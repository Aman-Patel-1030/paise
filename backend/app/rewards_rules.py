"""Coin-earning rules.

Deliberately its own module with no imports from the db or web layers: the seed
script and the API must agree on reward maths forever, and a pure function is
the cheapest way to guarantee that.
"""

from decimal import Decimal

# 1 coin per INR 100 spent, per the brief.
INR_PER_COIN = Decimal("100")

# The brief says "capped per transaction" without naming a cap. 100 coins caps a
# single payment's earning at INR 10,000 of spend -- see ASSUMPTIONS.md.
MAX_COINS_PER_TRANSACTION = 100


def coins_for(amount: Decimal, status: str) -> int:
    """Coins earned by one transaction.

    Only SUCCESS earns. Refunds (negative amounts) earn nothing rather than
    clawing coins back: a balance that can go negative is a worse product than
    a forgiving one, and the brief only ever credits on payment.
    """
    if status != "SUCCESS":
        return 0
    if amount <= 0:
        return 0
    return min(int(amount / INR_PER_COIN), MAX_COINS_PER_TRANSACTION)
