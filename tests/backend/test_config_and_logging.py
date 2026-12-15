"""Tests for runtime config path resolution and rotating file logging."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

from app import is_webview2_runtime_available
from backend.config import (
    DEFAULT_MUTEX_NAME,
    build_config,
    build_config_from_cli,
    get_resource_root,
    is_frozen,
    resolve_data_dir,
)
from backend.logging_setup import get_logger, setup_logging, shutdown_logging


def test_resolve_data_dir_localappdata_default(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fake_local = tmp_path / "LocalAppData"
    monkeypatch.setenv("LOCALAPPDATA", str(fake_local))
    monkeypatch.delenv("STUDYDRILL_DATA_DIR", raising=False)
    monkeypatch.delenv("STUDYDRILL_PORTABLE", raising=False)

    resolved = resolve_data_dir(portable=False, project_root=tmp_path)
    assert resolved == (fake_local / "StudyDrill").resolve()


def test_resolve_data_dir_portable_mode(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("STUDYDRILL_DATA_DIR", raising=False)
    monkeypatch.delenv("STUDYDRILL_PORTABLE", raising=False)

    cfg = build_config(portable=True, project_root=tmp_path, ensure_dirs=True)
    assert cfg.portable is True
    assert cfg.data_dir == (tmp_path / "portable_data").resolve()
    assert cfg.db_path == cfg.data_dir / "studydrill.db"
    assert cfg.logs_dir.is_dir()
    assert cfg.backups_dir.is_dir()
    assert cfg.mutex_name.startswith(f"{DEFAULT_MUTEX_NAME}_portable_")


def test_build_config_from_cli_flags(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("STUDYDRILL_DATA_DIR", raising=False)
    custom_dir = tmp_path / "custom_cli_dir"

    cfg = build_config_from_cli(["--data-dir", str(custom_dir), "--debug", "--unknown-os-flag"])
    assert cfg.data_dir == custom_dir.resolve()
    assert cfg.debug is True
    assert cfg.logs_dir.exists()
    assert cfg.backups_dir.exists()


def test_rotating_file_handler_writes_utf8_and_rotates(tmp_path: Path) -> None:
    log_path = tmp_path / "logs" / "studydrill.log"
    setup_logging(log_path, debug=True, max_bytes=512, backup_count=2, console=False)
    child = get_logger("test_utf8")

    for i in range(40):
        child.info("Unicode log message #%d — StudyDrill v3 WAL check ✓", i)

    shutdown_logging()

    assert log_path.exists()
    rotated = tmp_path / "logs" / "studydrill.log.1"
    assert rotated.exists()
    content = log_path.read_text(encoding="utf-8") + rotated.read_text(encoding="utf-8")
    assert "Unicode log message #" in content
    assert "— StudyDrill v3 WAL check ✓" in content


def test_resource_root_pyinstaller_meipass(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fake_internal = tmp_path / "dist" / "_internal"
    fake_internal.mkdir(parents=True)
    fake_exe = tmp_path / "dist" / "StudyDrill.exe"

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(fake_internal), raising=False)
    monkeypatch.setattr(sys, "executable", str(fake_exe))

    assert is_frozen() is True
    assert get_resource_root() == fake_internal.resolve()

    cfg = build_config(data_dir_override=tmp_path / "data", ensure_dirs=False)
    assert cfg.resource_root == fake_internal.resolve()
    assert cfg.migrations_dir == fake_internal.resolve() / "backend" / "db" / "migrations"
    assert cfg.seed_dir == fake_internal.resolve() / "seeds" / "v3_academic_seed"


def test_resource_root_standalone_without_meipass(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fake_exe_dir = tmp_path / "nuitka_dist"
    fake_exe_dir.mkdir(parents=True)
    fake_exe = fake_exe_dir / "StudyDrill.exe"

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.delattr(sys, "_MEIPASS", raising=False)
    monkeypatch.setattr(sys, "executable", str(fake_exe))

    assert is_frozen() is True
    assert get_resource_root() == fake_exe_dir.resolve()


def test_webview2_detection_returns_bool() -> None:
    # On Windows with Edge/WebView2 installed this returns True; on non-Windows it returns True.
    result = is_webview2_runtime_available()
    assert isinstance(result, bool)
