"""StudyDrill v3.0 Desktop Workstation Entry Point (Single-Instance + SQLite WAL + PyWebView)."""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import os
import shutil
import sys
import threading
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from backend.bridge_api import BridgeAPI
from backend.config import APP_NAME, AppConfig, build_config
from backend.db.connection import DatabaseManager
from backend.db.migrator import apply_migrations
from backend.file_association import (
    extract_external_file_args,
    register_sdtf_file_association,
    resolve_sdtf_icon_source,
)
from backend.logging_setup import get_logger, setup_logging, shutdown_logging
from backend.repositories.progress_repo import ProgressRepository
from backend.single_instance import SingleInstanceGuard
from backend.window_manager import (
    GEOMETRY_PREF_KEY,
    WindowManager,
    evaluate_js_with_timeout,
    resolve_theme_background,
)

DEFAULT_DEV_URL = "http://127.0.0.1:5173"


def parse_app_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for the StudyDrill v3.0 desktop launcher."""
    parser = argparse.ArgumentParser(prog=APP_NAME, description="StudyDrill v3.0 Desktop Workstation")
    parser.add_argument(
        "--portable",
        action="store_true",
        help="Store database, logs, and backups in ./portable_data alongside the app.",
    )
    parser.add_argument(
        "--data-dir",
        type=str,
        default=None,
        help="Explicit directory for database, logs, and backups.",
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help="Enable debug logging and WebView developer tools.",
    )
    parser.add_argument(
        "--dev",
        action="store_true",
        help="Load the live Vite development server instead of frontend/dist.",
    )
    parser.add_argument(
        "--dev-url",
        type=str,
        default=DEFAULT_DEV_URL,
        help=f"Vite dev server URL used with --dev (default: {DEFAULT_DEV_URL}).",
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Launch window, verify live SQLite hydration in the WebView DOM, print JSON report, and exit.",
    )
    parser.add_argument(
        "--self-check",
        action="store_true",
        help="Headless verification of bundled assets, SQLite WAL init, BridgeAPI hydration, and clean shutdown.",
    )
    parser.add_argument(
        "--no-register-assoc",
        action="store_true",
        help="Skip automatic Windows HKCU .sdtf file association registration on launch.",
    )
    parser.add_argument(
        "files",
        nargs="*",
        help="Optional .sdtf file path(s) to open immediately in StudyDrill.",
    )
    args, _unknown = parser.parse_known_args(list(argv) if argv is not None else None)
    return args


WEBVIEW2_CLIENT_GUID = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
WEBVIEW2_DOWNLOAD_URL = "https://developer.microsoft.com/en-us/microsoft-edge/webview2/"


def is_webview2_runtime_available() -> bool:
    """Check whether Microsoft Edge WebView2 Runtime is installed on Windows."""
    if sys.platform != "win32":
        return True
    try:
        import winreg
    except ImportError:
        return True

    registry_locations = (
        (winreg.HKEY_LOCAL_MACHINE, rf"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
        (winreg.HKEY_LOCAL_MACHINE, rf"SOFTWARE\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
        (winreg.HKEY_CURRENT_USER, rf"Software\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
    )
    for hive, subkey in registry_locations:
        try:
            with winreg.OpenKey(hive, subkey) as key:
                pv, _ = winreg.QueryValueEx(key, "pv")
                if isinstance(pv, str) and pv.strip() and pv.strip() != "0.0.0.0":
                    return True
        except OSError:
            continue
    return False


def _show_missing_webview2_dialog() -> None:
    """Display a clear native Windows dialog when Edge WebView2 Runtime is missing."""
    if sys.platform != "win32":
        return
    try:
        import ctypes

        msg = (
            "StudyDrill requires the Microsoft Edge WebView2 Runtime to display its interface.\n\n"
            f"Please install it from:\n{WEBVIEW2_DOWNLOAD_URL}\n\n"
            "Then launch StudyDrill again."
        )
        ctypes.windll.user32.MessageBoxW(None, msg, "StudyDrill — WebView2 Runtime Required", 0x00000010)
    except Exception:
        pass


def resolve_frontend_target(config: AppConfig, *, dev: bool, dev_url: str) -> tuple[str, bool]:
    """Return ``(url, use_http_server)`` for either Vite dev mode or built ``frontend/dist``."""
    if dev:
        return dev_url.strip() or DEFAULT_DEV_URL, False

    dist_index = (config.resource_root / "frontend" / "dist" / "index.html").resolve()
    if not dist_index.exists():
        raise FileNotFoundError(
            f"Built frontend not found at {dist_index}. "
            "Run `npm --prefix frontend run build` first, or launch with `--dev`."
        )
    return str(dist_index), True


def resolve_app_icon_path(config: AppConfig) -> Path | None:
    """Locate the multi-DPI Windows application icon in dev or built frontend assets."""
    candidates = (
        config.resource_root / "frontend" / "dist" / "brand" / "studydrill.ico",
        config.resource_root / "frontend" / "public" / "brand" / "studydrill.ico",
        config.project_root / "frontend" / "public" / "brand" / "studydrill.ico",
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def invalidate_stale_webview_cache(storage_path: Path, dist_index: Path) -> bool:
    """Purge WebView2 HTTP/Code Cache when ``frontend/dist/index.html`` changes.

    PyWebView reuses port 42001 when ``private_mode=False``; clearing only the HTTP
    and V8 code caches on build hash changes guarantees users always see the latest
    frontend build while preserving ``Local Storage`` and SQLite data.
    """
    if not dist_index.is_file():
        return False

    build_hash = hashlib.sha256(dist_index.read_bytes()).hexdigest()[:16]
    marker = storage_path / ".ui_build_hash"
    try:
        previous = marker.read_text(encoding="utf-8").strip() if marker.is_file() else ""
    except OSError:
        previous = ""

    if previous == build_hash:
        return False

    default_profile = storage_path / "EBWebView" / "Default"
    for cache_dir_name in ("Cache", "Code Cache"):
        cache_dir = default_profile / cache_dir_name
        if cache_dir.exists():
            shutil.rmtree(cache_dir, ignore_errors=True)

    with contextlib.suppress(OSError):
        storage_path.mkdir(parents=True, exist_ok=True)
        marker.write_text(build_hash, encoding="utf-8")

    return True


def build_no_cache_bottle_server() -> type[Any] | None:
    """Return a PyWebView BottleServer subclass that preserves Cache-Control on static_file().

    PyWebView's built-in BottleServer sets headers on ``bottle.response`` before calling
    ``bottle.static_file()``, which returns a fresh ``HTTPResponse`` and discards those
    headers—causing WebView2 to heuristically cache stale ``index.html`` across launches.
    """
    try:
        import bottle
        import webview
        from webview import http as wv_http
        from webview.util import abspath, is_app, is_local_url
    except Exception:
        return None

    class _NoCacheBottleServer(wv_http.BottleServer):
        @classmethod
        def start_server(
            cls,
            urls: list[str],
            http_port: int | None,
            keyfile: None = None,
            certfile: None = None,
        ) -> tuple[str, str | None, Any]:
            apps = [u for u in urls if is_app(u)]
            if apps:
                return super().start_server(urls, http_port, keyfile=keyfile, certfile=certfile)

            server = cls()
            local_urls = [u.split("#")[0] for u in urls if is_local_url(u)]
            common_path = os.path.commonpath(local_urls) if local_urls else None
            if common_path is not None and not os.path.isdir(abspath(common_path)):
                common_path = os.path.dirname(common_path)
            server.root_path = abspath(common_path) if common_path is not None else None

            app = bottle.Bottle()

            @app.post(f"/js_api/{server.uid}")
            def js_api():
                bottle.response.headers["Access-Control-Allow-Origin"] = "*"
                bottle.response.headers["Access-Control-Allow-Methods"] = (
                    "PUT, GET, POST, DELETE, OPTIONS"
                )
                bottle.response.headers["Access-Control-Allow-Headers"] = (
                    "Origin, Accept, Content-Type, X-Requested-With, X-CSRF-Token"
                )
                body = json.loads(bottle.request.body.read().decode("utf-8"))
                if body["uid"] in server.js_callback:
                    return json.dumps(server.js_callback[body["uid"]](body))
                return ""

            @app.route("/")
            @app.route("/<file:path>")
            def asset(file: str = "index.html"):
                if not server.root_path:
                    return ""
                resp = bottle.static_file(file or "index.html", root=server.root_path)
                resp.set_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
                resp.set_header("Pragma", "no-cache")
                resp.set_header("Expires", "0")
                return resp

            server.port = http_port or wv_http._get_random_port()
            if keyfile and certfile:
                server_adapter: Any = wv_http.SSLWSGIRefServer()
                server_adapter.port = server.port
                server_adapter.pywebview_keyfile = keyfile
                server_adapter.pywebview_certfile = certfile
            else:
                server_adapter = wv_http.ThreadedAdapter

            debug_mode = bool(getattr(webview, "_state", {}).get("debug", False))
            server.thread = threading.Thread(
                target=lambda: bottle.run(
                    app=app,
                    server=server_adapter,
                    port=server.port,
                    quiet=not debug_mode,
                ),
                daemon=True,
            )
            server.thread.start()

            server.running = True
            protocol = "https" if keyfile and certfile else "http"
            server.address = f"{protocol}://127.0.0.1:{server.port}/"
            cls.common_path = common_path
            server.js_api_endpoint = f"{server.address}js_api/{server.uid}"
            return server.address, common_path, server

    return _NoCacheBottleServer


def _run_smoke_probe(window: Any, result_holder: dict[str, Any]) -> None:
    """Wait for the React workstation to hydrate real SQLite data inside WebView2, then close."""
    probe_js = r"""
    (() => {
      const hasBridge = Boolean(window.pywebview && window.pywebview.api);
      const text = document.body ? document.body.innerText : '';
      const theme = document.documentElement.getAttribute('data-theme');
      const dir = document.documentElement.getAttribute('dir');
      const hasWal = text.includes('SQLite WAL') || text.includes('WAL') || text.includes('محفوظ على جهازك') || text.includes('Saved on this device');
      const fontsLoaded = document.fonts ? document.fonts.size : 0;
      return JSON.stringify({
        hasBridge,
        theme,
        dir,
        hasWal,
        fontsLoaded,
        title: document.title,
        textSample: text.slice(0, 260)
      });
    })()
    """
    deadline = time.monotonic() + 20.0
    last_snapshot: dict[str, Any] = {}
    while time.monotonic() < deadline:
        time.sleep(0.35)
        try:
            raw = evaluate_js_with_timeout(window, probe_js, timeout_sec=3.0)
            if isinstance(raw, str) and raw:
                parsed = json.loads(raw)
                last_snapshot = parsed
                if parsed.get("hasBridge") and parsed.get("hasWal"):
                    result_holder["ok"] = True
                    result_holder["snapshot"] = parsed
                    break
        except Exception as exc:  # pragma: no cover - WebView boot race
            last_snapshot = {"error": str(exc)}
    else:
        result_holder["ok"] = False
        result_holder["snapshot"] = last_snapshot

    with contextlib.suppress(Exception):
        window.destroy()


def main(argv: Sequence[str] | None = None) -> int:
    """Boot StudyDrill v3.0 desktop workstation."""
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    args = parse_app_args(raw_argv)

    config = build_config(
        portable=bool(args.portable),
        debug=bool(args.debug or args.dev),
        data_dir_override=args.data_dir,
    )
    setup_logging(config.log_file, debug=config.debug, console=bool(args.debug or args.dev))
    logger = get_logger("app")

    guard = SingleInstanceGuard(config.mutex_name, config.lock_file)
    acquired, signal_result = guard.acquire_or_signal(raw_argv)
    if not acquired:
        logger.info(
            "Another StudyDrill instance is already active (signaled=%s, pid=%s); exiting.",
            bool(signal_result and signal_result.signaled),
            signal_result.primary_pid if signal_result else None,
        )
        shutdown_logging()
        return 0

    db: DatabaseManager | None = None
    try:
        target_url, use_http_server = resolve_frontend_target(
            config,
            dev=bool(args.dev),
            dev_url=str(args.dev_url),
        )

        db = DatabaseManager(config.db_path)
        mig_result = apply_migrations(db, config.migrations_dir)
        logger.info(
            "Database ready at %s (schema v%d)",
            config.db_path,
            mig_result.current_version,
        )

        progress_repo = ProgressRepository(db)
        bridge_api = BridgeAPI(db, config=config)

        initial_external_files = extract_external_file_args(raw_argv)
        for ext_path in initial_external_files:
            bridge_api._enqueue_external_file(ext_path)
            logger.info("Queued external SDTF file from launch arguments: %s", ext_path)

        if args.self_check:
            subjects_res = bridge_api.list_subjects()
            help_doc = bridge_api.get_app_help_doc()
            prompt_res = bridge_api.build_ai_prompt(mode="new_subject")
            icon_found = resolve_app_icon_path(config)
            sdtf_icon_found = resolve_sdtf_icon_source(config)
            subjects_list = subjects_res.get("data", []) if isinstance(subjects_res.get("data"), list) else []
            report = {
                "ok": bool(
                    subjects_res.get("ok")
                    and help_doc.get("ok")
                    and prompt_res.get("ok")
                    and Path(target_url).is_file()
                    and icon_found is not None
                    and sdtf_icon_found is not None
                ),
                "schema_version": mig_result.current_version,
                "subjects_count": len(subjects_list),
                "frontend_index": str(target_url),
                "icon_path": str(icon_found) if icon_found else None,
                "sdtf_icon_path": str(sdtf_icon_found) if sdtf_icon_found else None,
                "help_doc_chars": len(str(help_doc.get("data", {}).get("content", ""))),
                "prompt_chars": len(
                    str(
                        prompt_res.get("data", {}).get("prompt_text", "")
                        if isinstance(prompt_res.get("data"), dict)
                        else ""
                    )
                ),
                "webview2_available": is_webview2_runtime_available(),
            }
            report_path = config.data_dir / "self_check_report.json"
            report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            if sys.stdout is not None:
                print(json.dumps(report, ensure_ascii=False))
            db.close()
            guard.release()
            shutdown_logging()
            return 0 if report["ok"] else 2

        if (
            sys.platform == "win32"
            and not args.smoke_test
            and not args.no_register_assoc
            and args.data_dir is None
        ):
            try:
                register_sdtf_file_association(config)
            except Exception:
                logger.debug("Non-fatal error registering .sdtf file association", exc_info=True)

        def _load_geometry() -> dict[str, Any] | None:
            saved = progress_repo.get_pref(GEOMETRY_PREF_KEY)
            return saved if isinstance(saved, dict) else None

        def _save_geometry(geom: dict[str, Any]) -> None:
            if db is not None and not db.is_closed:
                progress_repo.set_pref(GEOMETRY_PREF_KEY, geom)

        saved_theme_raw = progress_repo.get_pref("theme")
        saved_theme = (
            saved_theme_raw.strip().lower()
            if isinstance(saved_theme_raw, str)
            and saved_theme_raw.strip().lower() in {"dark", "light", "paper"}
            else "dark"
        )
        boot_bg = resolve_theme_background(saved_theme)
        icon_path = resolve_app_icon_path(config)

        window_manager = WindowManager(
            title=APP_NAME,
            geometry_loader=_load_geometry,
            geometry_saver=_save_geometry,
            initial_theme=saved_theme,
            icon_path=icon_path,
        )
        window_ref: list[Any] = []

        def _handle_secondary_instance(forwarded_args: list[str]) -> None:
            window_manager.focus_window(forwarded_args)
            forwarded_files = extract_external_file_args(forwarded_args)
            if not forwarded_files:
                return
            for ext_path in forwarded_files:
                bridge_api._enqueue_external_file(ext_path)
                logger.info("Queued external SDTF file from secondary instance IPC: %s", ext_path)

            active_win = window_ref[0] if window_ref else None
            if active_win is not None:
                def _notify_js() -> None:
                    with contextlib.suppress(Exception):
                        evaluate_js_with_timeout(
                            active_win,
                            "window.dispatchEvent(new CustomEvent('studydrill:external-file-pending'));",
                            timeout_sec=3.0,
                        )

                threading.Thread(
                    target=_notify_js,
                    name="StudyDrill-NotifyExternalFile",
                    daemon=True,
                ).start()

        guard.set_focus_callback(_handle_secondary_instance)

        def _cleanup() -> None:
            if db is not None:
                db.close()
            guard.release()
            shutdown_logging()

        window_manager.register_shutdown_hook(_cleanup)

        import webview

        if getattr(webview, "__file__", None) and not is_webview2_runtime_available():
            logger.error("Microsoft Edge WebView2 Runtime is not installed.")
            _show_missing_webview2_dialog()
            window_manager.run_shutdown_hooks()
            return 3

        window = window_manager.create_window(
            url=target_url,
            js_api=bridge_api,
            background_color=boot_bg,
            text_select=True,
            webview_module=webview,
        )
        window_ref.append(window)
        bridge_api._attach_window(window, window_manager=window_manager)
        window_manager.register_close_guard(bridge_api._should_allow_window_close)

        storage_path = (config.data_dir / "webview_storage").resolve()
        storage_path.mkdir(parents=True, exist_ok=True)
        if use_http_server and invalidate_stale_webview_cache(storage_path, Path(target_url)):
            logger.info("Purged stale WebView2 HTTP cache for updated frontend build")

        smoke_result: dict[str, Any] = {}
        start_kwargs: dict[str, Any] = {
            "debug": bool(args.debug or args.dev),
            "http_server": use_http_server,
            "private_mode": False,
            "storage_path": str(storage_path),
        }
        if use_http_server and getattr(webview, "http", None) is not None:
            no_cache_server = build_no_cache_bottle_server()
            if no_cache_server is not None:
                start_kwargs["server"] = no_cache_server
        if args.smoke_test:
            start_kwargs["func"] = _run_smoke_probe
            start_kwargs["args"] = (window, smoke_result)

        webview.start(**start_kwargs)
        window_manager.run_shutdown_hooks()

        if args.smoke_test:
            print(json.dumps(smoke_result, ensure_ascii=False))
            return 0 if smoke_result.get("ok") else 2
        return 0
    except Exception:
        logger.exception("Fatal error while starting StudyDrill")
        if db is not None:
            db.close()
        guard.release()
        shutdown_logging()
        raise


if __name__ == "__main__":
    raise SystemExit(main())
