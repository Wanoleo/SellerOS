"""Repository checks. Missing dependencies and skipped mandatory gates fail closed."""

import argparse
import os
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PYTHON = sys.executable


def run(args: list[str], env: dict[str, str] | None = None) -> None:
    child_env = dict(os.environ if env is None else env)
    if args and Path(args[0]).name.lower() in {"firebase", "firebase.cmd"}:
        # Firebase's debug diagnostics serialize child-process environments. Only
        # pass OS/runtime essentials and explicit synthetic application settings;
        # never inherit session credentials, cloud credentials or proxy secrets.
        allowed = {
            "SYSTEMROOT",
            "WINDIR",
            "COMSPEC",
            "OS",
            "PATH",
            "PATHEXT",
            "TEMP",
            "TMP",
            "USERPROFILE",
            "HOME",
            "HOMEDRIVE",
            "HOMEPATH",
            "APPDATA",
            "LOCALAPPDATA",
            "PROGRAMDATA",
            "PROGRAMFILES",
            "PROGRAMFILES(X86)",
            "COMMONPROGRAMFILES",
            "NUMBER_OF_PROCESSORS",
            "PROCESSOR_ARCHITECTURE",
            "JAVA_HOME",
            "PYTHONUNBUFFERED",
            "PYTHONIOENCODING",
            "PYTHONDONTWRITEBYTECODE",
            "LANG",
            "LC_ALL",
            "TERM",
            "APP_ENV",
            "DEMO_ENABLED",
            "LLM_MODE",
            "FIREBASE_PROJECT_ID",
            "ALLOWED_ORIGINS",
            "PRIVACY_ERASURE_ENABLED",
        }
        child_env = {
            name: value for name, value in child_env.items() if name.upper() in allowed
        }
        child_env["CI"] = "true"
        child_env["XDG_CONFIG_HOME"] = str(ROOT / ".local" / "firebase-config")
        if os.name == "nt" and shutil.which("java", path=child_env.get("PATH")) is None:
            import winreg

            try:
                with winreg.OpenKey(
                    winreg.HKEY_LOCAL_MACHINE,
                    r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment",
                ) as registry:
                    java_home = str(winreg.QueryValueEx(registry, "JAVA_HOME")[0])
                if (Path(java_home) / "bin" / "java.exe").is_file():
                    child_env["JAVA_HOME"] = java_home
                    child_env["PATH"] = (
                        str(Path(java_home) / "bin")
                        + os.pathsep
                        + child_env.get("PATH", "")
                    )
            except OSError:
                pass
    subprocess.run(args, cwd=ROOT, env=child_env, check=True)


def firebase_command(child: list[str]) -> list[str]:
    executable = shutil.which("firebase.cmd" if os.name == "nt" else "firebase")
    if executable is None:
        raise RuntimeError(
            "Install Firebase CLI 15.37.0 and Java 21 for emulator tests."
        )
    child_command = (
        subprocess.list2cmdline(child) if os.name == "nt" else shlex.join(child)
    )
    return [
        executable,
        "--config",
        "api/firebase.json",
        "emulators:exec",
        "--project",
        "demo-selleros-local",
        "--only",
        "firestore,auth,storage",
        child_command,
    ]


def lint() -> None:
    targets = ["api", "scripts/project.py", "scripts/backend_security.py"]
    run([PYTHON, "-m", "ruff", "check", "--config", "api/pyproject.toml", *targets])
    run(
        [
            PYTHON,
            "-m",
            "ruff",
            "format",
            "--check",
            "--config",
            "api/pyproject.toml",
            *targets,
        ]
    )
    run([PYTHON, "-m", "mypy", "--config-file", "api/pyproject.toml", *targets])
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if npm is None:
        raise RuntimeError("Node 24/npm are required for repository checks")
    for client in ("web", "mobile"):
        run([npm, "--prefix", client, "run", "typecheck"])
        run([npm, "--prefix", client, "run", "lint"])


def unit() -> None:
    run([PYTHON, "-m", "pytest", "api/tests", "-q"])
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if npm is None:
        raise RuntimeError("Node 24/npm are required for repository tests")
    run([npm, "--prefix", "web", "run", "test", "--", "--run"])
    run([npm, "--prefix", "web", "run", "test:core"])
    run([npm, "--prefix", "mobile", "run", "test"])


def reliability(repetitions: int = 20) -> None:
    # pytest-repeat does not repeat unittest.TestCase methods. Repeat the entire
    # selected command so every collected scenario runs on each iteration.
    if repetitions != 20:
        raise ValueError("The reliability gate requires exactly twenty runs")
    command = [
        PYTHON,
        "-m",
        "pytest",
        "api/tests/domain",
        "api/tests/test_payments.py",
        "api/tests/test_jobs.py",
        "-k",
        "concurrent or concurrency or racing or lease or fence",
        "-q",
    ]
    for iteration in range(1, repetitions + 1):
        print(f"Reliability run {iteration}/{repetitions}", flush=True)
        run(command)


def security() -> None:
    run([PYTHON, "scripts/backend_security.py"])
    gitleaks = shutil.which("gitleaks")
    if gitleaks is None:
        local = (
            ROOT
            / ".local"
            / "tools"
            / "gitleaks"
            / ("gitleaks.exe" if os.name == "nt" else "gitleaks")
        )
        if local.is_file():
            gitleaks = str(local)
    if gitleaks is None:
        raise RuntimeError(
            "Required gitleaks CLI is missing. Security gate is NOT passed; install it before verify/release."
        )
    run([gitleaks, "dir", "--no-banner", "--redact", "."])
    run([gitleaks, "git", "--no-banner", "--redact", "."])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="SellerOS backend tasks")
    parser.add_argument(
        "command",
        choices=[
            "setup",
            "dev",
            "lint",
            "unit",
            "test",
            "verify",
            "security",
            "dependency-audit",
            "e2e-golden",
            "eval",
            "reliability",
            "contract",
        ],
    )
    args = parser.parse_args(argv)
    if sys.version_info < (3, 14):  # noqa: UP036 -- this launcher also runs before environment setup
        parser.error("Use the project's Python 3.14 virtual environment.")
    try:
        if args.command == "setup":
            run(
                [
                    PYTHON,
                    "-m",
                    "pip",
                    "install",
                    "-c",
                    "api/requirements.lock",
                    "-e",
                    "./api[dev,firebase,security]",
                ]
            )
        elif args.command == "lint":
            lint()
        elif args.command == "unit":
            unit()
        elif args.command == "test":
            unit()
            run(firebase_command([PYTHON, "-m", "pytest", "api/integration", "-q"]))
        elif args.command == "verify":
            lint()
            unit()
            security()
        elif args.command == "security":
            security()
        elif args.command == "dependency-audit":
            run(
                [
                    PYTHON,
                    "-m",
                    "pip_audit",
                    "--local",
                    "--skip-editable",
                    "--cache-dir",
                    ".local/pip-audit",
                ]
            )
        elif args.command == "e2e-golden":
            run([PYTHON, "-m", "api.demo"])
            run([PYTHON, "-m", "api.demo"])
        elif args.command == "eval":
            run([PYTHON, "-m", "api.evaluation"])
        elif args.command == "reliability":
            reliability()
        elif args.command == "contract":
            run([PYTHON, "-m", "pytest", "api/tests/test_contract_static.py", "-q"])
        elif args.command == "dev":
            env = dict(
                os.environ,
                APP_ENV="local",
                DEMO_ENABLED="true",
                LLM_MODE="fake",
                FIREBASE_PROJECT_ID="demo-selleros-local",
            )
            run(
                firebase_command(
                    [
                        PYTHON,
                        "-m",
                        "uvicorn",
                        "api.bootstrap:create_emulator_app",
                        "--factory",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        "8000",
                        "--no-proxy-headers",
                        "--no-access-log",
                    ]
                ),
                env,
            )
        return 0
    except (subprocess.CalledProcessError, RuntimeError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
