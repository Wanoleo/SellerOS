import json
import os
import shutil
import subprocess
from base64 import urlsafe_b64encode
from hashlib import sha256
from pathlib import Path

from scripts.project import ROOT


def test_gitleaks_reports_a_safe_negative_fixture(tmp_path: Path) -> None:
    executable = shutil.which("gitleaks")
    if executable is None:
        local = (
            ROOT
            / ".local/tools/gitleaks"
            / ("gitleaks.exe" if os.name == "nt" else "gitleaks")
        )
        assert local.is_file(), (
            "Required gitleaks tool is missing; security integrity cannot be claimed"
        )
        executable = str(local)
    # Public deterministic test string; never used as a credential or sent to a provider.
    token = (
        "AIza"
        + urlsafe_b64encode(
            sha256(b"synthetic-security-negative-fixture").digest()
        ).decode()[:35]
    )
    (tmp_path / "negative.py").write_text(
        "google_api_key = '" + token + "'\n", encoding="utf-8"
    )
    report = tmp_path / "scan.json"
    result = subprocess.run(
        [
            executable,
            "dir",
            "--no-banner",
            "--redact",
            "--config",
            str(ROOT / ".gitleaks.toml"),
            "--report-format",
            "json",
            "--report-path",
            str(report),
            str(tmp_path),
        ],
        capture_output=True,
        text=True,
        timeout=20,
        check=False,
    )
    assert result.returncode == 1, result.stderr
    findings = json.loads(report.read_text(encoding="utf-8"))
    assert any(finding["RuleID"] == "gcp-api-key" for finding in findings)
    assert (
        token not in result.stdout
        and token not in result.stderr
        and token not in report.read_text(encoding="utf-8")
    )
