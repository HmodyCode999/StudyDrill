"""Integration and unit tests for SingleInstanceGuard (Win32 Mutex + IPC) and WindowManager."""

from __future__ import annotations

import ctypes
import json
import os
import socket
import subprocess
import sys
import threading
import time
import uuid
from ctypes import wintypes
from pathlib import Path
from typing import Any

import pytest

from backend.bridge_api import BridgeAPI
from backend.db.connection import DatabaseManager
from backend.db.migrator import apply_migrations
from backend.single_instance import SingleInstanceGuard, send_focus_ipc
from backend.window_manager import (
    DWMWA_USE_IMMERSIVE_DARK_MODE,
    MIN_HEIGHT,
    MIN_WIDTH,
    ScreenBounds,
    WindowGeometry,
    WindowManager,
    apply_dwm_dark_mode,
    evaluate_js_with_timeout,
    resolve_theme_background,
)


@pytest.mark.integration
def test_single_instance_blocks_second_process_and_forwards_focus(tmp_path: Path) -> None:
    mutex_name = f"Local\\StudyDrill_Test_{uuid.uuid4().hex}"
    lock_file = tmp_path / "instance_lock.json"

    focus_event = threading.Event()
    received_args: list[list[str]] = []

    def on_focus(args: list[str]) -> None:
        received_args.append(args)
        focus_event.set()

    guard = SingleInstanceGuard(mutex_name=mutex_name, lock_file=lock_file, on_focus=on_focus)
    assert guard.acquire() is True
    assert guard.is_primary is True
    assert guard.ipc_port is not None
    assert len(guard.ipc_token) == 64
    assert lock_file.exists()

    try:
        # Spawn an actual second Python process attempting to acquire the same Win32 mutex
        secondary_script = (
            "import json, sys; "
            "from pathlib import Path; "
            "from backend.single_instance import SingleInstanceGuard; "
            "g = SingleInstanceGuard(sys.argv[1], Path(sys.argv[2])); "
            "acquired, res = g.acquire_or_signal(['--open-chapter', 'bd5']); "
            "g.release(); "
            "print(json.dumps({'acquired': acquired, 'signaled': bool(res and res.signaled), "
            "'primary_pid': res.primary_pid if res else None})); "
            "sys.exit(0 if (not acquired and res and res.signaled) else 42)"
        )
        proc = subprocess.run(
            [sys.executable, "-c", secondary_script, mutex_name, str(lock_file)],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        assert proc.returncode == 0, f"Secondary process failed: stdout={proc.stdout} stderr={proc.stderr}"
        output = json.loads(proc.stdout.strip().splitlines()[-1])
        assert output["acquired"] is False
        assert output["signaled"] is True
        assert output["primary_pid"] == os.getpid()

        assert focus_event.wait(timeout=3.0), "Primary did not receive focus callback from secondary"
        assert received_args == [["--open-chapter", "bd5"]]
    finally:
        guard.release()

    assert not lock_file.exists()

    # After release, another instance can cleanly acquire primary ownership
    reacquired = SingleInstanceGuard(mutex_name=mutex_name, lock_file=lock_file)
    try:
        assert reacquired.acquire() is True
    finally:
        reacquired.release()


def test_single_instance_ipc_rejects_bad_token_and_malformed_payloads(tmp_path: Path) -> None:
    mutex_name = f"Local\\StudyDrill_SecTest_{uuid.uuid4().hex}"
    lock_file = tmp_path / "instance_lock.json"
    focus_calls: list[list[str]] = []

    with SingleInstanceGuard(
        mutex_name=mutex_name,
        lock_file=lock_file,
        on_focus=lambda args: focus_calls.append(args),
    ) as guard:
        assert guard.is_primary is True
        assert guard.ipc_port is not None

        bad_token_res = send_focus_ipc(port=guard.ipc_port, token="0" * 64, argv=["evil"])
        assert bad_token_res.signaled is False
        assert bad_token_res.error == "unauthorized"

        # Raw malformed JSON over loopback socket
        with socket.create_connection(("127.0.0.1", guard.ipc_port), timeout=2.0) as sock:
            sock.sendall(b"{not valid json}\n")
            reply = json.loads(sock.recv(1024).decode("utf-8"))
            assert reply["ok"] is False
            assert reply["error"] == "invalid_json"

        # Unknown command even with valid token
        with socket.create_connection(("127.0.0.1", guard.ipc_port), timeout=2.0) as sock:
            sock.sendall(
                (json.dumps({"cmd": "exec", "token": guard.ipc_token}) + "\n").encode("utf-8")
            )
            reply = json.loads(sock.recv(1024).decode("utf-8"))
            assert reply["ok"] is False
            assert "unknown_command" in reply["error"]

        assert focus_calls == []


class _FakeEvent:
    def __init__(self) -> None:
        self.handlers: list[Any] = []

    def __iadd__(self, handler: Any) -> _FakeEvent:
        self.handlers.append(handler)
        return self

    def fire(self, *args: Any) -> list[Any]:
        return [h(*args) for h in self.handlers]


class _FakeEvents:
    def __init__(self) -> None:
        self.before_show = _FakeEvent()
        self.shown = _FakeEvent()
        self.minimized = _FakeEvent()
        self.resized = _FakeEvent()
        self.moved = _FakeEvent()
        self.maximized = _FakeEvent()
        self.restored = _FakeEvent()
        self.closing = _FakeEvent()
        self.closed = _FakeEvent()


class _FakeWindow:
    _is_test_double = True

    def __init__(self, **kwargs: Any) -> None:
        self.title = kwargs.get("title", "StudyDrill")
        self.width = kwargs.get("width", 1280)
        self.height = kwargs.get("height", 820)
        self.x = kwargs.get("x", 100)
        self.y = kwargs.get("y", 100)
        self.events = _FakeEvents()
        self.restored_count = 0
        self.shown_count = 0
        self.native: Any | None = None

    def restore(self) -> None:
        self.restored_count += 1

    def show(self) -> None:
        self.shown_count += 1


class _FakeWebView:
    def __init__(self) -> None:
        self.last_kwargs: dict[str, Any] | None = None
        self.last_window: _FakeWindow | None = None

    def create_window(self, **kwargs: Any) -> _FakeWindow:
        self.last_kwargs = kwargs
        self.last_window = _FakeWindow(**kwargs)
        return self.last_window


def test_window_geometry_clamping_and_offscreen_reset() -> None:
    bounds = ScreenBounds(left=0, top=0, width=1920, height=1080)

    # Disconnected monitor coordinates get reset to None (centered by OS)
    offscreen = WindowGeometry(width=500, height=400, x=3500, y=200, maximized=False)
    clamped = offscreen.clamped_to_bounds(bounds)
    assert clamped.width == MIN_WIDTH
    assert clamped.height == MIN_HEIGHT
    assert clamped.x is None
    assert clamped.y is None

    # Valid on-screen coordinates are preserved
    valid = WindowGeometry(width=1440, height=900, x=120, y=80, maximized=True)
    clamped_valid = valid.clamped_to_bounds(bounds)
    assert clamped_valid.width == 1440
    assert clamped_valid.height == 900
    assert clamped_valid.x == 120
    assert clamped_valid.y == 80
    assert clamped_valid.maximized is True


def test_window_manager_close_guard_geometry_persistence_and_idempotent_shutdown() -> None:
    saved_payloads: list[dict[str, Any]] = []
    shutdown_count = 0
    allow_close = False

    def inc_shutdown() -> None:
        nonlocal shutdown_count
        shutdown_count += 1

    wm = WindowManager(
        title="StudyDrill Test",
        geometry_loader=lambda: {"width": 1360, "height": 840, "x": 50, "y": 40, "maximized": False},
        geometry_saver=lambda data: saved_payloads.append(data),
        monitor_provider=lambda: [ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)],
        focus_debounce_sec=0.0,
    )
    wm.register_close_guard(lambda: allow_close)
    wm.register_shutdown_hook(inc_shutdown)

    fake_wv = _FakeWebView()
    win = wm.create_window(html="<h1>StudyDrill</h1>", webview_module=fake_wv)
    assert fake_wv.last_kwargs is not None
    assert fake_wv.last_kwargs["width"] == 1360
    assert fake_wv.last_kwargs["height"] == 840

    # Resize and move update tracked geometry
    win.width, win.height = 1500, 920
    win.x, win.y = 200, 120
    win.events.resized.fire(1500, 920)
    win.events.moved.fire(200, 120)

    # First close attempt is vetoed by close guard
    assert wm.handle_closing() is False
    assert shutdown_count == 0
    assert saved_payloads == []

    # Second close attempt succeeds and persists latest geometry + runs shutdown once
    allow_close = True
    assert wm.handle_closing() is True
    wm.handle_closed()  # Simulates PyWebView firing closed right after closing
    assert shutdown_count == 1
    assert saved_payloads[-1]["width"] == 1500
    assert saved_payloads[-1]["height"] == 920
    assert saved_payloads[-1]["x"] == 200
    assert saved_payloads[-1]["y"] == 120

    # Focus surfaces via show fallback without calling window.restore() on a non-minimized window
    assert wm.focus_window() is True
    assert win.restored_count == 0
    assert win.shown_count == 1


def test_pywebview_runtime_package_installed() -> None:
    import webview

    assert callable(webview.create_window)
    assert callable(webview.start)


def test_window_manager_handle_closed_tolerates_destroyed_window_properties() -> None:
    """Reproduces PyWebView 6.2 TypeError when window.width raises after native handle teardown."""
    accessed: list[str] = []

    class _DestroyedWindow:
        _is_test_double = True
        events = _FakeEvents()

        @property
        def width(self) -> int:
            accessed.append("width")
            raise TypeError("cannot unpack non-iterable NoneType object")

        @property
        def height(self) -> int:
            accessed.append("height")
            raise TypeError("cannot unpack non-iterable NoneType object")

        @property
        def x(self) -> int:
            accessed.append("x")
            raise TypeError("cannot unpack non-iterable NoneType object")

        @property
        def y(self) -> int:
            accessed.append("y")
            raise TypeError("cannot unpack non-iterable NoneType object")

    saved: list[dict[str, Any]] = []
    wm = WindowManager(
        geometry_loader=lambda: {"width": 1320, "height": 860, "x": 80, "y": 60, "maximized": False},
        geometry_saver=lambda data: saved.append(data),
        monitor_provider=lambda: [ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)],
    )
    wm.attach_window(_DestroyedWindow())
    wm.handle_closed()

    # handle_closed() must never touch disposed native properties
    assert accessed == []
    assert len(saved) == 1
    assert saved[0]["width"] == 1320
    assert saved[0]["height"] == 860


class _FakeWinFormsForm:
    """Minimal WinForms BrowserForm test double for STA marshaling, state, and bounds checks."""

    def __init__(
        self,
        *,
        window_state: str = "Normal",
        visible: bool = True,
        invoke_required: bool = True,
        bounds: tuple[int, int, int, int] = (120, 80, 1280, 820),
    ) -> None:
        self.WindowState = window_state
        self.Visible = visible
        self.InvokeRequired = invoke_required
        self.Handle = None
        self._bounds = bounds
        self.pending_invokes: list[Any] = []
        self.events_log: list[str] = []
        self.activate_count = 0
        self.set_bounds_calls: list[tuple[int, int, int, int]] = []

    @property
    def Location(self) -> Any:
        x, y, _w, _h = self._bounds
        return type("_Pt", (), {"X": x, "Y": y})()

    @property
    def Size(self) -> Any:
        _x, _y, w, h = self._bounds
        return type("_Sz", (), {"Width": w, "Height": h})()

    def BeginInvoke(self, callback: Any) -> None:
        self.events_log.append("BeginInvoke")
        self.pending_invokes.append(callback)

    def drain_ui_thread(self) -> None:
        prev = self.InvokeRequired
        self.InvokeRequired = False
        try:
            while self.pending_invokes:
                cb = self.pending_invokes.pop(0)
                cb()
        finally:
            self.InvokeRequired = prev

    def Show(self) -> None:
        self.events_log.append("Show")
        self.Visible = True

    def Activate(self) -> None:
        self.events_log.append("Activate")
        self.activate_count += 1

    def SetBounds(self, x: int, y: int, w: int, h: int) -> None:
        self.events_log.append(f"SetBounds({x},{y},{w},{h})")
        self._bounds = (x, y, w, h)
        self.set_bounds_calls.append((x, y, w, h))


def test_focus_window_keeps_maximized_window_maximized_and_marshals_to_ui_thread() -> None:
    """Focusing a Maximized window must NOT un-maximize it and must marshal via BeginInvoke."""
    primary = ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)
    wm = WindowManager(
        geometry_loader=lambda: {"width": 1280, "height": 820, "x": 100, "y": 80, "maximized": True},
        monitor_provider=lambda: [primary],
        focus_debounce_sec=0.25,
    )
    fake_wv = _FakeWebView()
    win = wm.create_window(html="<h1>Maximized</h1>", webview_module=fake_wv)
    form = _FakeWinFormsForm(window_state="Maximized", visible=True, invoke_required=True)
    win.native = form

    # Focus called from background IPC thread marshals via BeginInvoke
    assert wm.focus_window() is True
    assert len(form.pending_invokes) == 1

    # Rapid duplicate focus signal is coalesced by debounce lock
    assert wm.focus_window() is True
    assert len(form.pending_invokes) == 1

    # Execute queued callback on simulated WinForms STA UI thread
    form.drain_ui_thread()
    assert win.restored_count == 0
    assert form.WindowState == "Maximized"
    assert wm.geometry.maximized is True
    assert form.activate_count == 1
    assert form.set_bounds_calls == []


def test_focus_window_shows_hidden_minimized_form_first_and_recovers_corrupted_bounds() -> None:
    """Hidden+minimized window must Show() first, restore safely, and recover (0,1004,160x28) bounds."""
    primary = ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)
    wm = WindowManager(
        geometry_loader=lambda: {"width": 1280, "height": 820, "x": 120, "y": 80, "maximized": False},
        monitor_provider=lambda: [primary],
        focus_debounce_sec=0.0,
    )
    fake_wv = _FakeWebView()
    win = wm.create_window(html="<h1>HiddenMinimized</h1>", webview_module=fake_wv)
    form = _FakeWinFormsForm(
        window_state="Minimized",
        visible=False,
        invoke_required=True,
        bounds=(0, 1004, 160, 28),
    )
    win.native = form
    win.x, win.y, win.width, win.height = 0, 1004, 160, 28

    assert wm.focus_window() is True
    form.drain_ui_thread()

    # Step 1: Show() happened before SetBounds() and Activate()
    assert form.Visible is True
    assert form.events_log.index("Show") < form.events_log.index("Activate")
    # Corrupted (0, 1004, 160x28) bounds recovered to last valid normal bounds (120, 80, 1280, 820)
    assert form.set_bounds_calls == [(120, 80, 1280, 820)]
    assert wm.geometry.x == 120
    assert wm.geometry.y == 80
    assert wm.geometry.width == 1280
    assert wm.geometry.height == 820


def test_minimized_window_never_overwrites_saved_normal_geometry_and_restored_preserves_maximized() -> None:
    """Win11 minimized geometry (0, 1004, 160x28) must never overwrite saved normal geometry."""
    primary = ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)
    saved: list[dict[str, Any]] = []
    wm = WindowManager(
        geometry_loader=lambda: {"width": 1320, "height": 840, "x": 140, "y": 90, "maximized": False},
        geometry_saver=lambda data: saved.append(data),
        monitor_provider=lambda: [primary],
    )
    fake_wv = _FakeWebView()
    win = wm.create_window(html="<h1>MinimizeGuard</h1>", webview_module=fake_wv)
    form = _FakeWinFormsForm(
        window_state="Normal",
        visible=True,
        invoke_required=False,
        bounds=(140, 90, 1320, 840),
    )
    win.native = form

    # User minimizes on Windows 11 -> WinForms reports Location=(0, 1004), Size=(160, 28)
    form.WindowState = "Minimized"
    form._bounds = (0, 1004, 160, 28)
    win.x, win.y, win.width, win.height = 0, 1004, 160, 28
    win.events.minimized.fire()
    win.events.moved.fire(0, 1004)
    win.events.resized.fire(160, 28)
    wm.persist_geometry()

    assert saved[-1]["width"] == 1320
    assert saved[-1]["height"] == 840
    assert saved[-1]["x"] == 140
    assert saved[-1]["y"] == 90
    assert wm.last_valid_normal_bounds == (140, 90, 1320, 840)

    # Restoring from Minimized directly back to Maximized must NOT flip maximized to False
    win.events.maximized.fire()
    form.WindowState = "Maximized"
    win.events.restored.fire()
    assert wm.geometry.maximized is True


def test_per_monitor_work_area_clamping_rejects_taskbar_buried_dead_space_and_small_screen_clip() -> None:
    """Per-monitor WorkingArea clamping rejects taskbar-buried, dead-space, and disconnected rects."""
    primary_1080p = ScreenBounds(left=0, top=0, width=1920, height=1040, is_primary=True)
    secondary_768p = ScreenBounds(left=1920, top=0, width=1280, height=728, is_primary=False)

    # Taskbar-buried on 1080p (y=1004 leaves only 36px above rcWork bottom 1040)
    taskbar_buried = WindowGeometry(width=1280, height=820, x=0, y=1004, maximized=False)
    clamped_tb = taskbar_buried.clamped_to_bounds([primary_1080p])
    assert clamped_tb.x is None
    assert clamped_tb.y is None

    # Minimized Win11 payload persisted by older versions is sanitized in from_dict()
    corrupted_saved = WindowGeometry.from_dict(
        {"width": 160, "height": 28, "x": 0, "y": 1004, "maximized": False}
    )
    assert corrupted_saved.width >= MIN_WIDTH
    assert corrupted_saved.height >= MIN_HEIGHT
    assert corrupted_saved.x is None
    assert corrupted_saved.y is None

    # Disconnected monitor rect (monitor 2 unplugged) is rejected
    disconnected = WindowGeometry(width=1280, height=820, x=2100, y=100, maximized=False)
    clamped_disc = disconnected.clamped_to_bounds([primary_1080p])
    assert clamped_disc.x is None
    assert clamped_disc.y is None

    # Dead space below unequal secondary monitor (y=700 inside virtual box 1040, but below secondary rcWork 728)
    dead_space = WindowGeometry(width=1000, height=640, x=2000, y=700, maximized=False)
    clamped_dead = dead_space.clamped_to_bounds([primary_1080p, secondary_768p])
    assert clamped_dead.x is None
    assert clamped_dead.y is None

    # Valid rect on secondary monitor is preserved
    valid_secondary = WindowGeometry(width=1000, height=640, x=1960, y=40, maximized=False)
    clamped_sec = valid_secondary.clamped_to_bounds([primary_1080p, secondary_768p])
    assert clamped_sec.x == 1960
    assert clamped_sec.y == 40

    # First launch on 1366x768 laptop (rcWork 1366x728) clamps default 1280x820 to ~92% without vertical clip
    laptop_work_area = ScreenBounds(left=0, top=0, width=1366, height=728, is_primary=True)
    wm_laptop = WindowManager(
        geometry_loader=lambda: None,
        monitor_provider=lambda: [laptop_work_area],
    )
    assert MIN_WIDTH <= wm_laptop.geometry.width <= 1256
    assert MIN_HEIGHT <= wm_laptop.geometry.height <= 669
    assert wm_laptop.geometry.height < laptop_work_area.height


def test_dwm_dark_mode_uses_64bit_hwnd_typing_and_bridge_api_syncs_native_theme(tmp_path: Path) -> None:
    """DwmSetWindowAttribute helper enforces 64-bit HWND argtypes and BridgeAPI exposes set_native_theme."""
    recorded_calls: list[tuple[int, int, int, int]] = []

    class _FakeDwmFunc:
        def __init__(self) -> None:
            self.argtypes: list[Any] = []
            self.restype: Any = None

        def __call__(self, hwnd: Any, attr: Any, pv: Any, cb: Any) -> int:
            raw_hwnd = int(hwnd.value if hasattr(hwnd, "value") else hwnd)
            raw_attr = int(attr.value if hasattr(attr, "value") else attr)
            raw_cb = int(cb.value if hasattr(cb, "value") else cb)
            val_int = ctypes.cast(pv, ctypes.POINTER(ctypes.c_int)).contents.value
            recorded_calls.append((raw_hwnd, raw_attr, val_int, raw_cb))
            return 0  # S_OK

    class _FakeDwmapi:
        def __init__(self) -> None:
            self.DwmSetWindowAttribute = _FakeDwmFunc()

    fake_dwmapi = _FakeDwmapi()
    hwnd_64 = 0x00000001_00020304  # Exceeds 32-bit signed int

    assert apply_dwm_dark_mode(hwnd_64, True, dwmapi_dll=fake_dwmapi) is True
    assert apply_dwm_dark_mode(hwnd_64, False, dwmapi_dll=fake_dwmapi) is True

    assert fake_dwmapi.DwmSetWindowAttribute.argtypes == [
        wintypes.HWND,
        wintypes.DWORD,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    assert fake_dwmapi.DwmSetWindowAttribute.restype is ctypes.c_long
    assert recorded_calls == [
        (hwnd_64, DWMWA_USE_IMMERSIVE_DARK_MODE, 1, 4),
        (hwnd_64, DWMWA_USE_IMMERSIVE_DARK_MODE, 0, 4),
    ]

    # Theme-matched boot backgrounds
    assert resolve_theme_background("dark") == "#0E1312"
    assert resolve_theme_background("light") == "#F6F8F7"
    assert resolve_theme_background("paper") == "#E9E8E2"

    # BridgeAPI.set_native_theme validates theme and updates attached WindowManager
    db = DatabaseManager(tmp_path / "theme_bridge.db")
    try:
        apply_migrations(db, Path("backend/db/migrations"))
        api = BridgeAPI(db)
        applied_themes: list[str] = []

        class _StubWindowManager:
            def apply_theme(self, theme: str) -> bool:
                applied_themes.append(theme)
                return True

        api._attach_window(None, window_manager=_StubWindowManager())

        ok_res = api.set_native_theme("light")
        assert ok_res["ok"] is True
        assert ok_res["data"] == {"theme": "light", "applied": True}
        assert applied_themes == ["light"]

        bad_res = api.set_native_theme("neon")
        assert bad_res["ok"] is False
        assert bad_res["error"]["code"] == "VALIDATION_ERROR"
    finally:
        db.close()


def test_evaluate_js_with_timeout_returns_result_and_bounds_hanging_eval() -> None:
    """evaluate_js_with_timeout returns fast values and raises TimeoutError if WebView2 hangs."""

    class _FastWindow:
        def evaluate_js(self, script: str) -> str:
            return f"ok:{len(script)}"

    class _HangingWindow:
        def __init__(self) -> None:
            self.release = threading.Event()

        def evaluate_js(self, _script: str) -> str:
            self.release.wait(timeout=5.0)
            return "late"

    assert evaluate_js_with_timeout(_FastWindow(), "1+1", timeout_sec=1.0) == "ok:3"

    hanging = _HangingWindow()
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        evaluate_js_with_timeout(hanging, "while(true){}", timeout_sec=0.12)
    elapsed = time.monotonic() - started
    hanging.release.set()
    assert elapsed < 1.0



