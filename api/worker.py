"""Explicit local worker for configured, allowlisted handlers and expiry sweeps."""

import argparse
import json
import time

from api.bootstrap import create_emulator_app
from api.domain.models import Actor, DomainError, integer
from api.services.commerce import CommerceService
from api.services.jobs import JobService
from api.services.sales import SalesHandler


def tick(
    jobs: JobService,
    commerce: CommerceService,
    actor: Actor,
    *,
    simulated: bool = True,
    limit: int = 10,
) -> dict[str, int | bool]:
    completed = 0
    integer(limit, minimum=1)
    for job in jobs.due_jobs(actor):
        handler = jobs.handlers.get(job.kind)
        if isinstance(handler, SalesHandler) and job.deadline > jobs.clock.now():
            try:
                if not handler.ready(actor, job):
                    continue
            except DomainError, ValueError:
                pass  # Let the durable job boundary classify invalid context.
        # An absent AI handler is a pending integration, not a reason to discard work.
        if job.kind in jobs.handlers or job.deadline <= jobs.clock.now():
            jobs.run_once(actor, job.id, "selleros-worker")
            completed += 1
            if completed >= limit:
                break
    expired = commerce.expire_due_orders(actor)
    return {"simulated": simulated, "processed": completed, "expired": len(expired)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run the synthetic SellerOS backend worker"
    )
    parser.add_argument("--seller-id")
    parser.add_argument("--actor-uid")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument(
        "--drain",
        action="store_true",
        help="Drain ready work, then exit; suitable for a scheduled job",
    )
    parser.add_argument("--max-seconds", type=int, default=45)
    parser.add_argument(
        "--environment", choices=["local", "production"], default="local"
    )
    parser.add_argument("--poll-seconds", type=int, default=5)
    args = parser.parse_args(argv)
    if args.watch and args.drain:
        parser.error("Choose watch or drain")
    if not 1 <= args.max_seconds <= 300:
        parser.error("Worker run limit must be 1 to 300 seconds")
    if args.environment == "production" and (not args.seller_id or not args.actor_uid):
        parser.error("Production requires explicit seller ID and worker member UID")
    args.seller_id = args.seller_id or "demo-bakery"
    args.actor_uid = args.actor_uid or "demo-owner"
    if not 1 <= args.poll_seconds <= 60:
        parser.error("Poll interval must be 1 to 60 seconds")
    if args.environment == "production":
        from api.production import create_production_app

        app = create_production_app()
    else:
        app = create_emulator_app()
    commerce: CommerceService = app.state.commerce
    jobs: JobService = app.state.jobs
    try:
        role = commerce.repo.member_role(args.seller_id, args.actor_uid)
        if role is None:
            raise DomainError("not_found", "Worker membership not found", 404)
        actor = Actor(args.actor_uid, args.seller_id, role)
        deadline = time.monotonic() + args.max_seconds
        idle = 0
        while True:
            result = tick(
                jobs,
                commerce,
                actor,
                simulated=args.environment == "local",
                limit=1 if args.drain else 10,
            )
            print(
                json.dumps(result),
                flush=True,
            )
            if args.drain:
                idle = idle + 1 if result["processed"] == 0 else 0
                if idle >= 3 or time.monotonic() >= deadline:
                    return 0
                if result["processed"] == 0:
                    time.sleep(1)
                continue
            if not args.watch:
                return 0
            time.sleep(args.poll_seconds)
    except DomainError as exc:
        print(json.dumps({"code": exc.code}), flush=True)
        return 1
    except KeyboardInterrupt:
        return 130
    finally:
        app.state.close_resources()


if __name__ == "__main__":
    raise SystemExit(main())
