"""Money decisions are deterministic; model observations never set prices."""

import re

from api.domain.models import DomainError, integer


def percent_bps(text: str) -> int:
    if not re.fullmatch(r"\d{1,3}(?:\.\d{1,2})?", text):
        raise DomainError("invalid_discount", "Use a percentage between 0 and 100", 422)
    whole, _, fraction = text.partition(".")
    bps = int(whole) * 100 + int(fraction.ljust(2, "0") or "0")
    if bps > 10000:
        raise DomainError("invalid_discount", "Discount exceeds 100 percent", 422)
    return bps


def bounded_discount(prices: list[tuple[int, int]], policy: int, requested: int) -> int:
    integer(policy)
    integer(requested)
    if not prices or policy > 10000 or requested > 10000:
        raise DomainError("invalid_discount", "Invalid discount policy", 422)
    permitted = min(policy, requested)
    for price, floor in prices:
        integer(price)
        integer(floor)
        if floor > price:
            raise DomainError("price_floor", "Invalid product floor", 422)
        permitted = min(permitted, (price - floor) * 10000 // price if price else 0)
    return permitted
