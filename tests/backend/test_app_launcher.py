"""Integration tests for app.py desktop launcher, frontend/dist asset integrity, and SQLite bridge wiring."""

from __future__ import annotations

import functools
import http.server
import threading
import urllib.request
from pathlib import Path
from typing import Any

import pytest

import app as app_launcher
from backend.bridge_api import BridgeAPI
from backend.config import build_config
from backend.db.connection import DatabaseManager
from backend.db.migrator import apply_migrations


def test_parse_app_args_supports_dev_portable_and_smoke_flags() -> None:
    args = app_launcher.parse_app_args(
        ["--dev", "--dev-url", "http://127.0.0.1:5179", "--portable", "--debug"]
    )
    assert args.dev is True
    assert args.dev_url == "http://127.0.0.1:5179"
    assert args.portable is True
    assert args.debug is True


def test_resolve_frontend_target_dev_and_built_dist(tmp_path: Path) -> None:
    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=True)

    dev_url, dev_http = app_launcher.resolve_frontend_target(
        cfg, dev=True, dev_url="http://127.0.0.1:5173"
    )
    assert dev_url == "http://127.0.0.1:5173"
    assert dev_http is False

    dist_url, dist_http = app_launcher.resolve_frontend_target(
        cfg, dev=False, dev_url="http://127.0.0.1:5173"
    )
    dist_index = Path(dist_url)
    assert dist_http is True
    assert dist_index.name == "index.html"
    assert dist_index.exists(), "frontend/dist/index.html must exist after vite build"

    fonts_dir = dist_index.parent / "fonts"
    woff2_files = list(fonts_dir.glob("*.woff2"))
    assert len(woff2_files) >= 12, "Offline local .woff2 fonts must be shipped in frontend/dist/fonts/"


def test_app_boot_wires_real_sqlite_wal_bridge_and_serves_offline_dist_assets(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Exercise full app.py boot flow with real SQLite WAL seed + BridgeAPI + local HTTP asset check."""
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
            self.kwargs = kwargs
            self.events = _FakeEvents()
            self.width = kwargs["width"]
            self.height = kwargs["height"]
            self.x = kwargs.get("x", 100)
            self.y = kwargs.get("y", 100)

    class _FakeWebViewModule:
        def create_window(self, **kwargs: Any) -> _FakeWin:
            captured["window_kwargs"] = kwargs
            return _FakeWin(**kwargs)

        def start(self, **kwargs: Any) -> None:
            captured["start_kwargs"] = kwargs
            api: BridgeAPI = captured["window_kwargs"]["js_api"]
            captured["ping"] = api.ping()
            captured["subjects"] = api.list_subjects("active", True)
            captured["chapters"] = api.list_chapters(None, "active", True)

    monkeypatch.setitem(__import__("sys").modules, "webview", _FakeWebViewModule())

    exit_code = app_launcher.main(["--data-dir", str(tmp_path)])
    assert exit_code == 0
    assert captured["start_kwargs"]["http_server"] is True
    assert captured["window_kwargs"]["text_select"] is True

    ping = captured["ping"]
    assert ping["ok"] is True
    assert ping["data"]["journal_mode"].lower() == "wal"
    assert ping["data"]["counts"]["subjects"] == 0
    assert ping["data"]["counts"]["chapters"] == 0
    assert ping["data"]["counts"]["topics"] == 0
    assert ping["data"]["counts"]["questions"] == 0

    subjects = captured["subjects"]
    assert subjects["ok"] is True
    assert subjects["data"] == []

    # Verify the built frontend/dist serves index.html and local .woff2 fonts over HTTP 200
    dist_dir = Path(captured["window_kwargs"]["url"]).parent
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(dist_dir))

    class _QuietHTTPServer(http.server.ThreadingHTTPServer):
        pass

    httpd = _QuietHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/index.html", timeout=5) as resp:
            html = resp.read().decode("utf-8")
            assert resp.status == 200
            assert 'dir="rtl"' in html
            assert "http://" not in html and "https://" not in html

        font_file = next((dist_dir / "fonts").glob("*.woff2")).name
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/fonts/{font_file}", timeout=5) as resp:
            assert resp.status == 200
            assert len(resp.read()) > 1000
    finally:
        httpd.shutdown()
        httpd.server_close()

    # Verify database closed cleanly and remains readable after shutdown WAL checkpoint
    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=False)
    with DatabaseManager(cfg.db_path) as db:
        mig = apply_migrations(db, cfg.migrations_dir)
        assert mig.current_version >= 1
        ok, _msgs = db.integrity_check()
        assert ok is True


def test_silent_windows_pyw_launcher_delegates_to_app_main(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify StudyDrill.pyw resolves repo root and forwards arguments cleanly to app.main."""
    import importlib.machinery
    import importlib.util

    pyw_path = Path(__file__).resolve().parents[2] / "StudyDrill.pyw"
    assert pyw_path.exists()

    loader = importlib.machinery.SourceFileLoader("studydrill_pyw", str(pyw_path))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    assert spec is not None
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)

    received: dict[str, Any] = {}

    def _fake_main(argv: Any = None) -> int:
        received["argv"] = argv
        return 0

    monkeypatch.setattr(app_launcher, "main", _fake_main)
    rc = module.launch(["--portable"], show_dialog_on_error=False)
    assert rc == 0
    assert received["argv"] == ["--portable"]


def test_no_cache_bottle_server_sets_cache_control_headers_on_static_files() -> None:
    """Verify NoCacheBottleServer preserves Cache-Control: no-store on bottle.static_file() responses."""
    server_cls = app_launcher.build_no_cache_bottle_server()
    assert server_cls is not None

    dist_index = (Path(__file__).resolve().parents[2] / "frontend" / "dist" / "index.html").resolve()
    addr, _common, _srv = server_cls.start_server([str(dist_index)], None)

    for rel in ("", "index.html"):
        with urllib.request.urlopen(f"{addr}{rel}", timeout=5) as resp:
            assert resp.status == 200
            cache_control = resp.headers.get("Cache-Control", "")
            assert "no-store" in cache_control
            assert "no-cache" in cache_control
            assert resp.headers.get("Pragma") == "no-cache"
            assert resp.headers.get("Expires") == "0"


def test_invalidate_stale_webview_cache_purges_only_http_and_code_cache_on_build_change(
    tmp_path: Path,
) -> None:
    """Changing frontend/dist/index.html purges WebView2 HTTP/Code Cache without touching Local Storage."""
    storage = tmp_path / "webview_storage"
    default_dir = storage / "EBWebView" / "Default"
    http_cache = default_dir / "Cache" / "Cache_Data"
    code_cache = default_dir / "Code Cache" / "js"
    local_storage = default_dir / "Local Storage" / "leveldb"
    for d in (http_cache, code_cache, local_storage):
        d.mkdir(parents=True, exist_ok=True)

    (http_cache / "f_000001").write_bytes(b"stale-bundle")
    (code_cache / "script.bin").write_bytes(b"stale-bytecode")
    (local_storage / "000003.log").write_text("theme=dark", encoding="utf-8")

    dist_index = tmp_path / "index.html"
    dist_index.write_text("<html>v1</html>", encoding="utf-8")

    # First boot with new build purges Cache & Code Cache, preserves Local Storage
    assert app_launcher.invalidate_stale_webview_cache(storage, dist_index) is True
    assert not (default_dir / "Cache").exists()
    assert not (default_dir / "Code Cache").exists()
    assert (local_storage / "000003.log").exists()

    # Second boot with unchanged index.html is a no-op
    (default_dir / "Cache").mkdir(parents=True, exist_ok=True)
    assert app_launcher.invalidate_stale_webview_cache(storage, dist_index) is False
    assert (default_dir / "Cache").exists()

    # Rebuilt index.html triggers purge again
    dist_index.write_text("<html>v2-emerald</html>", encoding="utf-8")
    assert app_launcher.invalidate_stale_webview_cache(storage, dist_index) is True
    assert not (default_dir / "Cache").exists()

