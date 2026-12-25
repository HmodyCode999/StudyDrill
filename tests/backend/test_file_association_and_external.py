"""Tests for Windows `.sdtf` file association, custom icon persistence, and external file lifecycle."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import app as app_launcher
from backend.bridge_api import BridgeAPI
from backend.config import build_config
from backend.db.connection import DatabaseManager
from backend.db.migrator import apply_migrations
from backend.file_association import (
    SDTF_EXTENSION,
    SDTF_FILE_DESCRIPTION,
    SDTF_FRIENDLY_TYPE_NAME,
    SDTF_PROG_ID,
    build_open_command,
    ensure_persistent_sdtf_icon,
    extract_external_file_args,
    get_sdtf_file_association_status,
    register_sdtf_file_association,
)


class _FakeRegKey:
    def __init__(self, store: dict[str, dict[str, str]], subkey: str) -> None:
        self._store = store
        self._subkey = subkey

    def __enter__(self) -> _FakeRegKey:
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        return None


class _FakeWinReg:
    HKEY_CURRENT_USER = "HKCU"
    KEY_READ = 1
    KEY_WRITE = 2
    REG_SZ = 1

    def __init__(self) -> None:
        self.store: dict[str, dict[str, str]] = {}

    def CreateKeyEx(self, _hive: Any, subkey: str, _res: int, _access: int) -> _FakeRegKey:
        self.store.setdefault(subkey, {})
        return _FakeRegKey(self.store, subkey)

    def OpenKey(self, _hive: Any, subkey: str, _res: int = 0, _access: int = 1) -> _FakeRegKey:
        if subkey not in self.store:
            raise OSError(f"Missing key: {subkey}")
        return _FakeRegKey(self.store, subkey)

    def QueryValueEx(self, key: _FakeRegKey, name: str) -> tuple[str, int]:
        bucket = self.store.get(key._subkey, {})
        if name not in bucket:
            raise OSError(f"Missing value: {name}")
        return bucket[name], self.REG_SZ

    def SetValueEx(
        self,
        key: _FakeRegKey,
        name: str,
        _reserved: int,
        _reg_type: int,
        value: str,
    ) -> None:
        self.store.setdefault(key._subkey, {})[name] = value


def test_extract_external_file_args_filters_flags_and_deduplicates(tmp_path: Path) -> None:
    f1 = tmp_path / "lecture1.sdtf"
    f1.write_text("### Topic: Test\n", encoding="utf-8")
    f2 = tmp_path / "notes.txt"
    f2.write_text("Q?\n*A: Yes\nB: No\n", encoding="utf-8")
    f3 = tmp_path / "summary.md"
    f3.write_text("### Topic: Markdown\n\nQ?\n*A: Yes\nB: No\n", encoding="utf-8")
    ignored = tmp_path / "ignored.pdf"
    ignored.write_bytes(b"%PDF-1.4")

    result = extract_external_file_args(
        [
            "--dev",
            "--data-dir",
            str(f1),  # value of --data-dir must NOT be treated as external file
            str(f1),
            str(f1),  # duplicate
            str(f2),
            str(f3),
            str(ignored),
            str(tmp_path / "missing.sdtf"),
        ]
    )
    assert result == [f1.resolve(), f2.resolve(), f3.resolve()]


def test_register_and_inspect_sdtf_association_is_idempotent_with_persistent_icon(
    tmp_path: Path,
) -> None:
    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=True)
    fake_reg = _FakeWinReg()
    notify_calls = 0

    def _notify() -> bool:
        nonlocal notify_calls
        notify_calls += 1
        return True

    first = register_sdtf_file_association(
        cfg,
        winreg_module=fake_reg,
        notify_fn=_notify,
        executable=Path(r"C:\Program Files\StudyDrill\StudyDrill.exe"),
        frozen=True,
    )
    assert first["supported"] is True
    assert first["registered"] is True
    assert first["changed"] is True
    assert notify_calls == 1
    assert first["icon_path"] is not None
    persisted_icon = Path(first["icon_path"])
    assert persisted_icon.is_file()
    assert persisted_icon.parent == (tmp_path / "icons").resolve()
    assert fake_reg.store[rf"Software\Classes\{SDTF_EXTENSION}"][""] == SDTF_PROG_ID
    assert fake_reg.store[rf"Software\Classes\{SDTF_PROG_ID}"][""] == SDTF_FILE_DESCRIPTION == "StudyDrill Text Format"
    assert (
        fake_reg.store[rf"Software\Classes\{SDTF_PROG_ID}"]["FriendlyTypeName"]
        == SDTF_FRIENDLY_TYPE_NAME
        == "StudyDrill Text Format (.sdtf)"
    )
    assert (
        fake_reg.store[rf"Software\Classes\{SDTF_PROG_ID}\DefaultIcon"][""]
        == f'"{persisted_icon}",0'
    )
    assert (
        fake_reg.store[rf"Software\Classes\{SDTF_PROG_ID}\shell\open\command"][""]
        == '"C:\\Program Files\\StudyDrill\\StudyDrill.exe" "%1"'
    )
    # .txt and .md appear in Windows "Open with" without hijacking their default ProgID
    supported = fake_reg.store[r"Software\Classes\Applications\StudyDrill.exe\SupportedTypes"]
    assert ".sdtf" in supported and ".txt" in supported and ".md" in supported
    assert fake_reg.store[r"Software\Classes\.txt\OpenWithProgids"][SDTF_PROG_ID] == ""
    assert fake_reg.store[r"Software\Classes\.md\OpenWithProgids"][SDTF_PROG_ID] == ""
    assert r"Software\Classes\.txt" not in fake_reg.store
    assert r"Software\Classes\.md" not in fake_reg.store

    # Second call with identical values should be a no-op and not spam SHChangeNotify
    second = register_sdtf_file_association(
        cfg,
        winreg_module=fake_reg,
        notify_fn=_notify,
        executable=Path(r"C:\Program Files\StudyDrill\StudyDrill.exe"),
        frozen=True,
    )
    assert second["registered"] is True
    assert second["changed"] is False
    assert second["relocated"] is False
    assert notify_calls == 1

    # Simulate stale Run key & relocating StudyDrill to a new drive/folder
    fake_reg.store[r"Software\Microsoft\Windows\CurrentVersion\Run"] = {
        "StudyDrill": '"C:\\Program Files\\StudyDrill\\StudyDrill.exe"'
    }
    relocated = register_sdtf_file_association(
        cfg,
        winreg_module=fake_reg,
        notify_fn=_notify,
        executable=Path(r"D:\Portable\StudyDrill\StudyDrill.exe"),
        frozen=True,
    )
    assert relocated["registered"] is True
    assert relocated["changed"] is True
    assert relocated["relocated"] is True
    assert notify_calls == 2
    assert (
        fake_reg.store[rf"Software\Classes\{SDTF_PROG_ID}\shell\open\command"][""]
        == '"D:\\Portable\\StudyDrill\\StudyDrill.exe" "%1"'
    )
    assert (
        fake_reg.store[r"Software\Microsoft\Windows\CurrentVersion\App Paths\StudyDrill.exe"][""]
        == r"D:\Portable\StudyDrill\StudyDrill.exe"
    )
    assert (
        fake_reg.store[r"Software\Microsoft\Windows\CurrentVersion\App Paths\StudyDrill.exe"]["Path"]
        == r"D:\Portable\StudyDrill"
    )
    assert (
        fake_reg.store[r"Software\Microsoft\Windows\CurrentVersion\Run"]["StudyDrill"]
        == '"D:\\Portable\\StudyDrill\\StudyDrill.exe"'
    )

    status = get_sdtf_file_association_status(cfg, winreg_module=fake_reg)
    assert status["stale"] is True
    assert status["prog_id"] == SDTF_PROG_ID
    assert status["icon_path"] == str(persisted_icon)


def test_build_open_command_handles_dev_and_frozen_modes(tmp_path: Path) -> None:
    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=True)
    dev_cmd = build_open_command(cfg, frozen=False)
    assert "StudyDrill.pyw" in dev_cmd
    assert '"%1"' in dev_cmd

    frozen_cmd = build_open_command(cfg, executable=Path(r"D:\Apps\StudyDrill.exe"), frozen=True)
    assert frozen_cmd == '"D:\\Apps\\StudyDrill.exe" "%1"'

    persisted = ensure_persistent_sdtf_icon(cfg)
    assert persisted is not None and persisted.is_file()


def test_bridge_external_sdtf_queue_security_and_atomic_autosave(tmp_path: Path) -> None:
    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=True)
    db = DatabaseManager(cfg.db_path)
    apply_migrations(db, cfg.migrations_dir)
    api = BridgeAPI(db, config=cfg)

    try:
        ext_file = tmp_path / "sample.sdtf"
        ext_file.write_text("### Topic: Networks\n\nQ1?\n*A: Yes\nB: No\n", encoding="utf-8")
        unauthorized_file = tmp_path / "secret.sdtf"
        unauthorized_file.write_text("untouched", encoding="utf-8")

        # Writing to an unopened/unauthorized path must be rejected with FORBIDDEN
        denied = api.write_external_sdtf(str(unauthorized_file), "hacked")
        assert denied["ok"] is False
        assert denied["error"]["code"] == "FORBIDDEN"
        assert unauthorized_file.read_text(encoding="utf-8") == "untouched"

        # Queue file as OS launch and consume it once
        queued = api._enqueue_external_file(ext_file)
        assert queued == ext_file.resolve()

        consumed = api.consume_pending_external_file()
        assert consumed["ok"] is True
        file_dto = consumed["data"]["file"]
        assert file_dto["filename"] == "sample.sdtf"
        assert "### Topic: Networks" in file_dto["content"]

        # Queue is now empty
        empty_again = api.consume_pending_external_file()
        assert empty_again["ok"] is True
        assert empty_again["data"]["file"] is None

        # Auto-save writes atomically back to authorized file
        updated_text = "### Topic: Networks\n\nQ1 updated?\nA: No\n*B: Yes\n"
        saved = api.write_external_sdtf(str(ext_file), updated_text)
        assert saved["ok"] is True
        assert saved["data"]["saved"] is True
        assert ext_file.read_text(encoding="utf-8") == updated_text

        # Reload authorized path works
        reloaded = api.open_external_sdtf(str(ext_file))
        assert reloaded["ok"] is True
        assert reloaded["data"]["file"]["content"] == updated_text

        # .md and .txt files open strictly read-only and refuse disk writes
        md_file = tmp_path / "notes.md"
        md_original = "### Topic: Notes\n\nQ?\n*A: Yes\nB: No\n"
        md_file.write_text(md_original, encoding="utf-8")
        api._enqueue_external_file(md_file)
        md_consumed = api.consume_pending_external_file()
        assert md_consumed["ok"] is True
        assert md_consumed["data"]["file"]["readonly"] is True
        md_write = api.write_external_sdtf(str(md_file), "overwrite attempt")
        assert md_write["ok"] is False
        assert md_write["error"]["code"] == "FORBIDDEN"
        assert md_file.read_text(encoding="utf-8") == md_original

        # External mtime conflict protection prevents silent overwrites when modified on disk
        stale_mtime = int(reloaded["data"]["file"]["mtime_ms"]) - 10_000
        conflict = api.write_external_sdtf(
            str(ext_file),
            "### Topic: Conflict\n\nQ?\n*A: One\nB: Two\n",
            expected_mtime_ms=stale_mtime,
            force=False,
        )
        assert conflict["ok"] is False
        assert conflict["error"]["code"] == "CONFLICT"
        assert ext_file.read_text(encoding="utf-8") == updated_text

        forced = api.write_external_sdtf(
            str(ext_file),
            "### Topic: Forced\n\nQ?\n*A: One\nB: Two\n",
            expected_mtime_ms=stale_mtime,
            force=True,
        )
        assert forced["ok"] is True

        # Hard 2 MB size cap rejects oversized external files cleanly before reaching WebView2
        huge_file = tmp_path / "huge.txt"
        huge_file.write_bytes(b"A" * (2 * 1024 * 1024 + 64))
        api._enqueue_external_file(huge_file)
        oversized = api.consume_pending_external_file()
        assert oversized["ok"] is False
        assert oversized["error"]["code"] == "VALIDATION_ERROR"

        # Unsaved-changes close guard vetoes immediate window close until confirmed
        assert api._should_allow_window_close() is True
        api.set_unsaved_changes(True)
        assert api._should_allow_window_close() is False
        api.confirm_app_close()
        assert api._should_allow_window_close() is True
    finally:
        db.close()


def test_app_boot_queues_positional_sdtf_file_arg(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ext_file = tmp_path / "double_clicked.sdtf"
    ext_file.write_text("### Topic: Demo\n\nQ?\n*A: One\nB: Two\n", encoding="utf-8")
    captured: dict[str, Any] = {}

    class _FakeEvents:
        def __init__(self) -> None:
            self.resized: list[Any] = []
            self.moved: list[Any] = []
            self.maximized: list[Any] = []
            self.restored: list[Any] = []
            self.closing: list[Any] = []
            self.closed: list[Any] = []

    class _FakeWin:
        def __init__(self, **kwargs: Any) -> None:
            self.events = _FakeEvents()
            self.width = kwargs["width"]
            self.height = kwargs["height"]
            self.x = 100
            self.y = 100

    class _FakeWebView:
        def create_window(self, **kwargs: Any) -> _FakeWin:
            captured["api"] = kwargs["js_api"]
            return _FakeWin(**kwargs)

        def start(self, **_kwargs: Any) -> None:
            api: BridgeAPI = captured["api"]
            captured["pending"] = api.consume_pending_external_file()

    monkeypatch.setitem(__import__("sys").modules, "webview", _FakeWebView())
    rc = app_launcher.main(["--data-dir", str(tmp_path), "--no-register-assoc", str(ext_file)])
    assert rc == 0
    assert captured["pending"]["ok"] is True
    assert captured["pending"]["data"]["file"]["filename"] == "double_clicked.sdtf"
