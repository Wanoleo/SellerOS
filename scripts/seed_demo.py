"""Run isolated synthetic fixtures. Never connects to/reset an existing application."""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.demo import golden
from api.demo_variants import run_variant


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scenario",
        choices=["all", "golden", "v1", "v2", "v3", "v4", "v5"],
        default="all",
    )
    args = parser.parse_args()
    names = (
        ["golden", "v1", "v2", "v3", "v4", "v5"]
        if args.scenario == "all"
        else [args.scenario]
    )
    results = [
        {"scenario": name, "passed": True, **golden()}
        if name == "golden"
        else run_variant(name)
        for name in names
    ]
    print(
        json.dumps(
            {
                "scope": "isolated_memory_fixtures",
                "live_model": False,
                "connected_ui": False,
                "existing_application_changed": False,
                "results": results,
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
