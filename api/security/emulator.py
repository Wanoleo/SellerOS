"""Shared guard for local emulator endpoint configuration."""

from ipaddress import IPv6Address, ip_address
from urllib.parse import urlsplit

from api.domain.models import DomainError


def require_loopback_host(endpoint: str) -> str:
    try:
        parsed = urlsplit("//" + endpoint)
        valid = (
            parsed.hostname in {"127.0.0.1", "localhost", "::1"}
            and parsed.port is not None
            and not parsed.username
            and not parsed.password
            and not parsed.path
            and not parsed.query
            and not parsed.fragment
        )
    except ValueError:
        valid = False
    if not valid:
        raise DomainError(
            "emulator_required", "Explicit loopback emulator endpoint required", 503
        )
    return endpoint


def is_loopback_client(host: str | None, *, allow_testclient: bool = False) -> bool:
    if allow_testclient and host == "testclient":
        return True
    try:
        address = ip_address(host or "")
        if isinstance(address, IPv6Address) and address.ipv4_mapped is not None:
            address = address.ipv4_mapped
        return address.is_loopback
    except ValueError:
        return False
