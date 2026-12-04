"""Small offline regression gate; gitleaks and dependency audit remain separate gates."""

import ast
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = {
    "google_key": re.compile(r"AIza[0-9A-Za-z_-]{35}"),
    "github_token": re.compile(r"gh[pousr]_[A-Za-z0-9]{32,}"),
    "aws_access_key": re.compile(r"AKIA[0-9A-Z]{16}"),
    "private_key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
}


def scan_text(text: str) -> list[str]:
    return [name for name, pattern in PATTERNS.items() if pattern.search(text)]


def check(root: Path = ROOT) -> list[str]:
    errors: list[str] = []
    for directory in (root / "api", root / "scripts"):
        for path in directory.rglob("*"):
            if (
                not path.is_file()
                or path.suffix not in {".py", ".json", ".toml", ".md"}
                or any(
                    part.startswith(".") or part == "__pycache__"
                    for part in path.relative_to(directory).parts
                )
            ):
                continue
            if not path.resolve().is_relative_to(root.resolve()):
                errors.append(f"outside_workspace:{path.name}")
                continue
            text = path.read_text(encoding="utf-8")
            errors.extend(
                f"{path.relative_to(root)}:{rule}" for rule in scan_text(text)
            )
            if path.suffix == ".py":
                for node in ast.walk(ast.parse(text)):
                    names = []
                    if isinstance(node, ast.Import):
                        names = [entry.name for entry in node.names]
                    elif isinstance(node, ast.ImportFrom):
                        names = [node.module or ""]
                    if any(
                        name.startswith(("google.genai", "google.generativeai"))
                        for name in names
                    ) and not path.is_relative_to(root / "api" / "llm"):
                        errors.append(
                            f"{path.relative_to(root)}:model_sdk_outside_gateway"
                        )
    return errors


if __name__ == "__main__":
    findings = check()
    for finding in findings:
        print(finding)
    print(
        f"Offline backend checks: {len(findings)} finding(s). External scanners are separate required gates."
    )
    raise SystemExit(bool(findings))
