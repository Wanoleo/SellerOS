"""Explicit local synthetic read-only API load gate. No cloud/credential discovery."""

import argparse
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from getpass import getpass
from pathlib import Path
from urllib.parse import urlsplit

import requests


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--seller", required=True)
    parser.add_argument("--duration", type=int, default=600)
    parser.add_argument("--rate", type=int, default=5)
    parser.add_argument("--concurrency", type=int, default=20)
    parser.add_argument("--confirm-synthetic", action="store_true", required=True)
    args = parser.parse_args()
    url = urlsplit(args.url)
    if (
        url.scheme != "http"
        or url.hostname not in {"localhost", "127.0.0.1", "::1"}
        or url.path not in {"", "/"}
        or url.query
        or url.fragment
        or url.username
        or url.password
    ):
        parser.error("Only an explicitly selected local synthetic API is permitted")
    if (
        not 1 <= args.duration <= 600
        or not 1 <= args.rate <= 5
        or not 1 <= args.concurrency <= 20
    ):
        parser.error("Bounded load required: duration1..600,rate1..5,concurrency1..20")
    if (
        not args.seller
        or len(args.seller) > 128
        or any(
            c not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
            for c in args.seller
        )
    ):
        parser.error("Invalid seller ID")
    token = getpass("Synthetic owner Firebase token (never logged): ")
    if not token or len(token) > 8192:
        parser.error("Valid synthetic token required")
    headers = {"Authorization": "Bearer " + token}
    base = args.url.rstrip("/")

    def request(index: int) -> tuple[int, float]:
        start = time.perf_counter()
        try:
            response = requests.get(
                f"{base}/sellers/{args.seller}/orders?limit=1",
                headers=headers,
                timeout=(2, 8),
                allow_redirects=False,
            )
            code = response.status_code
            response.close()
        except requests.RequestException:
            code = 0
        return code, time.perf_counter() - start

    start = time.perf_counter()
    pending = []
    with ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        for index in range(args.duration * args.rate):
            delay = start + index / args.rate - time.perf_counter()
            if delay > 0:
                time.sleep(delay)
            pending.append(pool.submit(request, index))
        results = [future.result() for future in pending]
    elapsed = time.perf_counter() - start
    times = sorted(value for _, value in results)
    p95 = times[max(0, math.ceil(len(times) * 0.95) - 1)]
    errors = sum(code == 0 or code >= 500 for code, _ in results)
    authorized = all(code in {200, 429, 503} for code, _ in results)
    complete = args.duration == 600 and args.rate == 5 and args.concurrency == 20
    passed = (
        complete
        and authorized
        and all(code == 200 for code, _ in results)
        and p95 < 1
        and errors / len(results) < 0.01
    )
    report = {
        "synthetic": True,
        "scope": "local read-only API load; agent completion, replica recovery, mutations and cloud staging excluded",
        "timestamp": datetime.now(UTC).isoformat(),
        "complete_read_load_target": complete,
        "full_reliability_gate_passed": False,
        "passed": passed,
        "requests": len(results),
        "duration_seconds": elapsed,
        "target_rate": args.rate,
        "client_concurrency_cap": args.concurrency,
        "p95_seconds": p95,
        "unexpected_failure_rate": errors / len(results),
        "statuses": {
            str(code): sum(c == code for c, _ in results) for code, _ in results
        },
        "limitations": "A20-worker cap is not proof20 distinct seller tenants. No incorrect mutation/lost-order or restore measurement.",
    }
    target = Path(__file__).resolve().parents[1] / "evidence" / "LOAD_RESULTS.json"
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
