"""Explicit local synthetic expiry worker; no cloud credentials or deployment."""

import argparse
import json
import time

from api.bootstrap import create_emulator_app
from api.domain.models import Actor, DomainError
from api.services.commerce import CommerceService


def sweep(service: CommerceService, seller_id: str, uid: str) -> list[str]:
    role = service.repo.member_role(seller_id, uid)
    if role is None:
        raise DomainError("not_found", "Seller membership required", 404)
    return [
        order.id for order in service.expire_due_orders(Actor(uid, seller_id, role))
    ]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Expire synthetic local reservations")
    parser.add_argument("--seller-id", default="demo-bakery")
    parser.add_argument("--actor-uid", default="demo-owner")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--poll-seconds", type=int, default=10)
    options = parser.parse_args(argv)
    if not 5 <= options.poll_seconds <= 60:
        parser.error("--poll-seconds must be between 5 and 60")
    # Factory requires loopback emulators, a demo project and synthetic config.
    app = create_emulator_app()
    service: CommerceService = app.state.commerce
    try:
        while True:
            expired = sweep(service, options.seller_id, options.actor_uid)
            print(
                json.dumps({"simulated": True, "expired_order_ids": expired}),
                flush=True,
            )
            if not options.watch:
                return 0
            time.sleep(options.poll_seconds)
    except DomainError as exc:
        print(json.dumps({"simulated": True, "code": exc.code}), flush=True)
        return 1
    except KeyboardInterrupt:
        return 130
    finally:
        app.state.close_resources()


if __name__ == "__main__":
    raise SystemExit(main())
