import subprocess
from pathlib import Path

from scripts.account_handoff import save_checkpoint


def test_checkpoint_preserves_work_and_excludes_file_contents(tmp_path: Path) -> None:
    subprocess.run(["git", "init", "--quiet", str(tmp_path)], check=True)
    (tmp_path / ".gitignore").write_text(".env\n.local/\n", encoding="utf-8")
    private = tmp_path / ".env"
    private.write_text("DO_NOT_COPY_PRIVATE_CONTENT", encoding="utf-8")
    source = tmp_path / "unfinished.py"
    source.write_text("UNFINISHED_SOURCE_MUST_STAY_LOCAL", encoding="utf-8")
    target = save_checkpoint(tmp_path)
    text = target.read_text(encoding="utf-8")
    assert "unfinished.py" in text
    assert "UNFINISHED_SOURCE_MUST_STAY_LOCAL" not in text
    assert "DO_NOT_COPY_PRIVATE_CONTENT" not in text
    assert source.read_text(encoding="utf-8") == "UNFINISHED_SOURCE_MUST_STAY_LOCAL"
    assert private.read_text(encoding="utf-8") == "DO_NOT_COPY_PRIVATE_CONTENT"
    assert "not a backup" in text
    assert "Never treat missing test results as passes" in text
    assert (target.parent / "PASTE_IN_NEW_ACCOUNT.txt").is_file()
    assert (target.parent / "checkpoint.json").is_file()
    # Refresh replaces the checkpoint without changing source or making commits.
    source.write_text("UPDATED_UNFINISHED_SOURCE", encoding="utf-8")
    assert save_checkpoint(tmp_path) == target
    assert source.read_text(encoding="utf-8") == "UPDATED_UNFINISHED_SOURCE"
    head = subprocess.run(
        ["git", "-C", str(tmp_path), "rev-parse", "--verify", "HEAD"],
        check=False,
        capture_output=True,
    )
    assert head.returncode != 0
