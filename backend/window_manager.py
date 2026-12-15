"""PyWebView desktop window lifecycle, geometry persistence, Win32 foregrounding, DWM chrome, and close guards."""

from __future__ import annotations

import contextlib
import ctypes
import sys
import threading
import time
from collections.abc import Callable, Sequence
from ctypes import wintypes
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from backend.logging_setup import get_logger

logger = get_logger("window_manager")

DEFAULT_WINDOW_TITLE = "StudyDrill"
DEFAULT_WIDTH = 1280
DEFAULT_HEIGHT = 820
MIN_WIDTH = 960
MIN_HEIGHT = 640
DEFAULT_WORKAREA_RATIO = 0.92
MIN_VISIBLE_TITLEBAR_X = 160
MIN_VISIBLE_TITLEBAR_Y = 80
GEOMETRY_PREF_KEY = "window_geometry"
FOCUS_DEBOUNCE_SEC = 0.15

# Theme-matched native boot canvas backgrounds (aligned with frontend/src/styles/tokens.css)
THEME_BACKGROUNDS: dict[str, str] = {
    "dark": "#0E1312",
    "light": "#F6F8F7",
    "paper": "#E9E8E2",
}
DEFAULT_BG_DARK = THEME_BACKGROUNDS["dark"]

# Win32 constants
SW_SHOW = 5
SW_RESTORE = 9
SM_CXICON = 11
SM_CYICON = 12
SM_CXSMICON = 49
SM_CYSMICON = 50
SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79
HWND_TOPMOST = -1
HWND_NOTOPMOST = -2
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_SHOWWINDOW = 0x0040
MONITORINFOF_PRIMARY = 0x00000001
DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_USE_IMMERSIVE_DARK_MODE_LEGACY = 19
WM_SETICON = 0x0080
ICON_SMALL = 0
ICON_BIG = 1
IMAGE_ICON = 1
LR_LOADFROMFILE = 0x00000010


class _MONITORINFO(ctypes.Structure):
    """Win32 MONITORINFO structure for per-monitor rcWork queries."""

    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", wintypes.RECT),
        ("rcWork", wintypes.RECT),
        ("dwFlags", wintypes.DWORD),
    ]


def resolve_theme_background(theme: str | None) -> str:
    """Return the theme-matched initial WebView/Form background hex color."""
    normalized = str(theme or "dark").strip().lower()
    return THEME_BACKGROUNDS.get(normalized, DEFAULT_BG_DARK)


def is_dark_theme(theme: str | None) -> bool:
    """Return True when the StudyDrill theme uses a dark Windows DWM titlebar."""
    return str(theme or "dark").strip().lower() == "dark"


@dataclass(slots=True)
class ScreenBounds:
    """Monitor working-area or virtual desktop bounding rectangle."""

    left: int
    top: int
    width: int
    height: int
    is_primary: bool = False

    @property
    def right(self) -> int:
        return self.left + self.width

    @property
    def bottom(self) -> int:
        return self.top + self.height


def _normalize_monitor_bounds(
    bounds: ScreenBounds | Sequence[ScreenBounds] | None,
) -> list[ScreenBounds]:
    if bounds is None:
        return []
    if isinstance(bounds, ScreenBounds):
        return [bounds] if bounds.width > 0 and bounds.height > 0 else []
    return [b for b in bounds if isinstance(b, ScreenBounds) and b.width > 0 and b.height > 0]


def get_primary_work_area(
    bounds: ScreenBounds | Sequence[ScreenBounds] | None,
) -> ScreenBounds | None:
    """Select the primary monitor work area (or the first available monitor)."""
    monitors = _normalize_monitor_bounds(bounds)
    if not monitors:
        return None
    for mon in monitors:
        if mon.is_primary:
            return mon
    return monitors[0]


def _intersection_area(x: int, y: int, width: int, height: int, mon: ScreenBounds) -> int:
    overlap_w = min(x + width, mon.right) - max(x, mon.left)
    overlap_h = min(y + height, mon.bottom) - max(y, mon.top)
    if overlap_w <= 0 or overlap_h <= 0:
        return 0
    return overlap_w * overlap_h


def is_rect_visible_on_monitor(
    x: int,
    y: int,
    width: int,
    height: int,
    mon: ScreenBounds,
) -> bool:
    """Verify a window rectangle's titlebar and body are reachable inside a monitor WorkingArea."""
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        return False
    if mon.width <= 0 or mon.height <= 0:
        return False

    min_visible_x = min(MIN_VISIBLE_TITLEBAR_X, max(80, width // 2), mon.width)
    min_visible_y = min(MIN_VISIBLE_TITLEBAR_Y, max(48, height // 4), mon.height)

    # Top edge of the window (titlebar) must stay below the monitor top and comfortably above the taskbar/bottom
    if y < mon.top or y > mon.bottom - min_visible_y:
        return False

    overlap_w = min(x + width, mon.right) - max(x, mon.left)
    overlap_h = min(y + height, mon.bottom) - max(y, mon.top)
    return overlap_w >= min_visible_x and overlap_h >= min_visible_y


def find_best_monitor_for_rect(
    x: int,
    y: int,
    width: int,
    height: int,
    monitors: Sequence[ScreenBounds],
) -> ScreenBounds | None:
    """Return the monitor whose WorkingArea best contains the given window rectangle."""
    best: ScreenBounds | None = None
    best_area = 0
    for mon in monitors:
        if not is_rect_visible_on_monitor(x, y, width, height, mon):
            continue
        area = _intersection_area(x, y, width, height, mon)
        if area > best_area:
            best_area = area
            best = mon
    return best


def compute_centered_bounds(
    width: int,
    height: int,
    mon: ScreenBounds,
) -> tuple[int, int, int, int]:
    """Clamp size to a monitor's WorkingArea and center it within that area."""
    clamped_w = min(max(MIN_WIDTH, width), mon.width) if mon.width >= MIN_WIDTH else mon.width
    clamped_h = min(max(MIN_HEIGHT, height), mon.height) if mon.height >= MIN_HEIGHT else mon.height
    x = mon.left + max(0, (mon.width - clamped_w) // 2)
    y = mon.top + max(0, (mon.height - clamped_h) // 2)
    return x, y, clamped_w, clamped_h


@dataclass(slots=True)
class WindowGeometry:
    """Serializable window size, position, and maximization state."""

    width: int = DEFAULT_WIDTH
    height: int = DEFAULT_HEIGHT
    x: int | None = None
    y: int | None = None
    maximized: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> WindowGeometry:
        if not isinstance(data, dict):
            return cls()
        width = _safe_int(data.get("width"), DEFAULT_WIDTH)
        height = _safe_int(data.get("height"), DEFAULT_HEIGHT)
        x = _safe_int_or_none(data.get("x"))
        y = _safe_int_or_none(data.get("y"))
        maximized = bool(data.get("maximized", False))
        # Reject corrupted minimized dimensions persisted by older builds
        if width < MIN_WIDTH or height < MIN_HEIGHT:
            width = DEFAULT_WIDTH
            height = DEFAULT_HEIGHT
            x = None
            y = None
        return cls(
            width=max(MIN_WIDTH, width),
            height=max(MIN_HEIGHT, height),
            x=x,
            y=y,
            maximized=maximized,
        )

    def clamped_to_bounds(
        self,
        bounds: ScreenBounds | Sequence[ScreenBounds] | None,
        *,
        is_default: bool = False,
    ) -> WindowGeometry:
        """Clamp geometry against per-monitor WorkingArea rectangles (or a single ScreenBounds)."""
        width = max(MIN_WIDTH, self.width)
        height = max(MIN_HEIGHT, self.height)

        monitors = _normalize_monitor_bounds(bounds)
        if not monitors:
            return WindowGeometry(
                width=width,
                height=height,
                x=self.x,
                y=self.y,
                maximized=self.maximized,
            )

        primary = get_primary_work_area(monitors)
        assert primary is not None

        x = self.x
        y = self.y
        target_mon = primary

        if x is not None and y is not None:
            matched = find_best_monitor_for_rect(x, y, width, height, monitors)
            if matched is not None:
                target_mon = matched
            else:
                # Reject taskbar-buried, dead-space, or disconnected-monitor coordinates
                x = None
                y = None

        if is_default:
            max_w = max(MIN_WIDTH, int(target_mon.width * DEFAULT_WORKAREA_RATIO))
            max_h = max(MIN_HEIGHT, int(target_mon.height * DEFAULT_WORKAREA_RATIO))
            if target_mon.width < MIN_WIDTH:
                max_w = target_mon.width
            if target_mon.height < MIN_HEIGHT:
                max_h = target_mon.height
            width = min(width, max_w)
            height = min(height, max_h)
        else:
            max_w = target_mon.width if target_mon.width < MIN_WIDTH else max(MIN_WIDTH, target_mon.width)
            max_h = target_mon.height if target_mon.height < MIN_HEIGHT else max(MIN_HEIGHT, target_mon.height)
            width = min(width, max_w)
            height = min(height, max_h)

        # Re-verify position after any dimension clamping
        if x is not None and y is not None and not is_rect_visible_on_monitor(x, y, width, height, target_mon):
            x = None
            y = None

        return WindowGeometry(
            width=width,
            height=height,
            x=x,
            y=y,
            maximized=self.maximized,
        )


def _safe_int(value: Any, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _safe_int_or_none(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _safe_window_attr(win: Any, attr: str) -> Any:
    """Safely read a PyWebView window property that may fail once the native handle closes."""
    try:
        return getattr(win, attr, None)
    except Exception:
        return None


def _configure_dwmapi(dwmapi: Any) -> Any:
    """Apply explicit 64-bit-safe ctypes signatures to dwmapi.DwmSetWindowAttribute."""
    dwmapi.DwmSetWindowAttribute.argtypes = [
        wintypes.HWND,
        wintypes.DWORD,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    dwmapi.DwmSetWindowAttribute.restype = ctypes.c_long
    return dwmapi


def apply_dwm_dark_mode(
    hwnd: int,
    dark: bool,
    *,
    dwmapi_dll: Any | None = None,
) -> bool:
    """Apply Windows 10/11 immersive dark/light titlebar attribute with 64-bit HWND typing."""
    if not hwnd:
        return False
    if dwmapi_dll is None and sys.platform != "win32":
        return False

    try:
        dwmapi = _configure_dwmapi(dwmapi_dll or ctypes.WinDLL("dwmapi", use_last_error=True))
    except OSError:
        logger.debug("dwmapi unavailable; skipping native titlebar theme", exc_info=True)
        return False

    value = ctypes.c_int(1 if dark else 0)
    hwnd_arg = wintypes.HWND(int(hwnd))
    size = wintypes.DWORD(ctypes.sizeof(value))

    for attr in (DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_USE_IMMERSIVE_DARK_MODE_LEGACY):
        try:
            hr = int(dwmapi.DwmSetWindowAttribute(hwnd_arg, wintypes.DWORD(attr), ctypes.byref(value), size))
        except Exception:
            logger.debug("DwmSetWindowAttribute(attr=%d) failed", attr, exc_info=True)
            continue
        if hr == 0:
            return True

    return False


def apply_window_icons(hwnd: int, ico_path: Path | str | None) -> tuple[int, int] | None:
    """Load crisp multi-DPI small (titlebar) and big (taskbar) icons via LoadImageW + WM_SETICON."""
    if sys.platform != "win32" or not hwnd or not ico_path:
        return None

    path = Path(ico_path)
    if not path.is_file():
        return None

    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.GetSystemMetrics.argtypes = [ctypes.c_int]
        user32.GetSystemMetrics.restype = ctypes.c_int
        user32.LoadImageW.argtypes = [
            wintypes.HINSTANCE,
            wintypes.LPCWSTR,
            wintypes.UINT,
            ctypes.c_int,
            ctypes.c_int,
            wintypes.UINT,
        ]
        user32.LoadImageW.restype = wintypes.HANDLE
        user32.SendMessageW.argtypes = [
            wintypes.HWND,
            wintypes.UINT,
            ctypes.c_size_t,
            ctypes.c_ssize_t,
        ]
        user32.SendMessageW.restype = ctypes.c_ssize_t

        sm_cx = max(16, int(user32.GetSystemMetrics(SM_CXSMICON)))
        sm_cy = max(16, int(user32.GetSystemMetrics(SM_CYSMICON)))
        big_cx = max(32, int(user32.GetSystemMetrics(SM_CXICON)))
        big_cy = max(32, int(user32.GetSystemMetrics(SM_CYICON)))

        hicon_small = user32.LoadImageW(None, str(path), IMAGE_ICON, sm_cx, sm_cy, LR_LOADFROMFILE)
        hicon_big = user32.LoadImageW(None, str(path), IMAGE_ICON, big_cx, big_cy, LR_LOADFROMFILE)

        hwnd_arg = wintypes.HWND(int(hwnd))
        if hicon_small:
            user32.SendMessageW(hwnd_arg, WM_SETICON, ICON_SMALL, int(hicon_small))
        if hicon_big:
            user32.SendMessageW(hwnd_arg, WM_SETICON, ICON_BIG, int(hicon_big))

        if hicon_small or hicon_big:
            return (int(hicon_small or 0), int(hicon_big or 0))
    except OSError:
        logger.debug("Failed to apply native window icons from %s", path, exc_info=True)
    return None


def destroy_hicon(hicon: int) -> None:
    """Safely release a Win32 HICON handle."""
    if sys.platform != "win32" or not hicon:
        return
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.DestroyIcon.argtypes = [wintypes.HICON]
        user32.DestroyIcon.restype = wintypes.BOOL
        user32.DestroyIcon(wintypes.HICON(int(hicon)))
    except OSError:
        pass


def get_monitor_work_areas() -> list[ScreenBounds]:
    """Enumerate active monitors' WorkingArea rectangles via EnumDisplayMonitors + GetMonitorInfoW."""
    if sys.platform != "win32":
        return []

    monitors: list[ScreenBounds] = []
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        monitor_enum_proc = ctypes.WINFUNCTYPE(
            wintypes.BOOL,
            wintypes.HMONITOR,
            wintypes.HDC,
            ctypes.POINTER(wintypes.RECT),
            wintypes.LPARAM,
        )
        user32.EnumDisplayMonitors.argtypes = [
            wintypes.HDC,
            ctypes.POINTER(wintypes.RECT),
            monitor_enum_proc,
            wintypes.LPARAM,
        ]
        user32.EnumDisplayMonitors.restype = wintypes.BOOL
        user32.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(_MONITORINFO)]
        user32.GetMonitorInfoW.restype = wintypes.BOOL

        def _callback(hmonitor, _hdc, _lprect, _lparam) -> int:
            info = _MONITORINFO()
            info.cbSize = ctypes.sizeof(_MONITORINFO)
            if user32.GetMonitorInfoW(hmonitor, ctypes.byref(info)):
                work = info.rcWork
                width = int(work.right - work.left)
                height = int(work.bottom - work.top)
                if width > 0 and height > 0:
                    monitors.append(
                        ScreenBounds(
                            left=int(work.left),
                            top=int(work.top),
                            width=width,
                            height=height,
                            is_primary=bool(info.dwFlags & MONITORINFOF_PRIMARY),
                        )
                    )
            return 1

        cb = monitor_enum_proc(_callback)
        user32.EnumDisplayMonitors(None, None, cb, 0)
    except OSError:
        logger.debug("Failed to enumerate Win32 monitor work areas", exc_info=True)

    if monitors:
        return monitors

    fallback = get_virtual_screen_bounds()
    return [fallback] if fallback is not None else []


def get_virtual_screen_bounds() -> ScreenBounds | None:
    """Query the Windows virtual screen rectangle covering all monitors."""
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.GetSystemMetrics.argtypes = [ctypes.c_int]
        user32.GetSystemMetrics.restype = ctypes.c_int
        left = int(user32.GetSystemMetrics(SM_XVIRTUALSCREEN))
        top = int(user32.GetSystemMetrics(SM_YVIRTUALSCREEN))
        width = int(user32.GetSystemMetrics(SM_CXVIRTUALSCREEN))
        height = int(user32.GetSystemMetrics(SM_CYVIRTUALSCREEN))
        if width > 0 and height > 0:
            return ScreenBounds(left=left, top=top, width=width, height=height, is_primary=True)
    except OSError:
        logger.debug("Failed to query Win32 virtual screen bounds", exc_info=True)
    return None


def find_window_hwnd_by_title(title: str) -> int | None:
    """Locate a top-level Win32 window handle by exact title."""
    if sys.platform != "win32" or not title:
        return None
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.FindWindowW.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p]
        user32.FindWindowW.restype = wintypes.HWND
        hwnd = user32.FindWindowW(None, title)
        return int(hwnd) if hwnd else None
    except OSError:
        logger.debug("FindWindowW failed for %r", title, exc_info=True)
        return None


def is_hwnd_iconic(hwnd: int | None) -> bool:
    """Return True if a valid Win32 HWND is currently minimized (iconic)."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.IsIconic.argtypes = [wintypes.HWND]
        user32.IsIconic.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        return bool(user32.IsWindow(hwnd_arg) and user32.IsIconic(hwnd_arg))
    except OSError:
        return False


def is_hwnd_zoomed(hwnd: int | None) -> bool:
    """Return True if a valid Win32 HWND is currently maximized (zoomed)."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.IsZoomed.argtypes = [wintypes.HWND]
        user32.IsZoomed.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        return bool(user32.IsWindow(hwnd_arg) and user32.IsZoomed(hwnd_arg))
    except OSError:
        return False


def is_hwnd_visible(hwnd: int | None) -> bool:
    """Return True if a valid Win32 HWND has WS_VISIBLE set."""
    if sys.platform != "win32" or not hwnd:
        return True
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.IsWindowVisible.argtypes = [wintypes.HWND]
        user32.IsWindowVisible.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        if not user32.IsWindow(hwnd_arg):
            return True
        return bool(user32.IsWindowVisible(hwnd_arg))
    except OSError:
        return True


def show_window_restore(hwnd: int) -> bool:
    """Send Win32 ShowWindow(hwnd, SW_RESTORE), preserving WPF_RESTORETOMAXIMIZED natively."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.ShowWindow.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        if not user32.IsWindow(hwnd_arg):
            return False
        user32.ShowWindow(hwnd_arg, SW_RESTORE)
        return True
    except OSError:
        return False


def get_hwnd_rect(hwnd: int) -> tuple[int, int, int, int] | None:
    """Query Win32 GetWindowRect(hwnd) returning (x, y, width, height)."""
    if sys.platform != "win32" or not hwnd:
        return None
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user32.GetWindowRect.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        if not user32.IsWindow(hwnd_arg):
            return None
        rect = wintypes.RECT()
        if user32.GetWindowRect(hwnd_arg, ctypes.byref(rect)):
            return (
                int(rect.left),
                int(rect.top),
                int(rect.right - rect.left),
                int(rect.bottom - rect.top),
            )
    except OSError:
        pass
    return None


def set_hwnd_normal_bounds(hwnd: int, x: int, y: int, width: int, height: int) -> bool:
    """Reposition and resize a non-maximized Win32 window safely via SetWindowPos."""
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.SetWindowPos.argtypes = [
            wintypes.HWND,
            wintypes.HWND,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_uint,
        ]
        user32.SetWindowPos.restype = wintypes.BOOL
        hwnd_arg = wintypes.HWND(int(hwnd))
        if not user32.IsWindow(hwnd_arg):
            return False
        return bool(
            user32.SetWindowPos(
                hwnd_arg,
                None,
                int(x),
                int(y),
                int(width),
                int(height),
                SWP_NOZORDER | SWP_NOACTIVATE,
            )
        )
    except OSError:
        return False


def bring_hwnd_to_front(hwnd: int) -> bool:
    """Bring a Win32 window to the foreground cleanly without un-maximizing it.

    Only sends ``SW_RESTORE`` when ``IsIconic(hwnd)`` is true (preserving
    ``WPF_RESTORETOMAXIMIZED``). Uses ``SetForegroundWindow`` -> ``AttachThreadInput``
    fallback -> brief ``HWND_TOPMOST`` / ``HWND_NOTOPMOST`` pulse.
    """
    if sys.platform != "win32" or not hwnd:
        return False

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    user32.IsWindow.argtypes = [wintypes.HWND]
    user32.IsWindow.restype = wintypes.BOOL
    hwnd_arg = wintypes.HWND(int(hwnd))
    if not user32.IsWindow(hwnd_arg):
        return False

    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.IsIconic.restype = wintypes.BOOL
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.ShowWindow.restype = wintypes.BOOL
    user32.GetForegroundWindow.argtypes = []
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(ctypes.c_uint32)]
    user32.GetWindowThreadProcessId.restype = ctypes.c_uint32
    kernel32.GetCurrentThreadId.argtypes = []
    kernel32.GetCurrentThreadId.restype = ctypes.c_uint32
    user32.AttachThreadInput.argtypes = [ctypes.c_uint32, ctypes.c_uint32, wintypes.BOOL]
    user32.AttachThreadInput.restype = wintypes.BOOL
    user32.BringWindowToTop.argtypes = [wintypes.HWND]
    user32.BringWindowToTop.restype = wintypes.BOOL
    user32.SetForegroundWindow.argtypes = [wintypes.HWND]
    user32.SetForegroundWindow.restype = wintypes.BOOL
    user32.SetActiveWindow.argtypes = [wintypes.HWND]
    user32.SetActiveWindow.restype = wintypes.HWND
    user32.SetWindowPos.argtypes = [
        wintypes.HWND,
        wintypes.HWND,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_uint,
    ]
    user32.SetWindowPos.restype = wintypes.BOOL

    if user32.IsIconic(hwnd_arg):
        user32.ShowWindow(hwnd_arg, SW_RESTORE)

    # First try direct foregrounding without thread attachment
    if user32.SetForegroundWindow(hwnd_arg):
        user32.BringWindowToTop(hwnd_arg)
        user32.SetActiveWindow(hwnd_arg)
        return True

    fg_hwnd = user32.GetForegroundWindow()
    fg_tid = user32.GetWindowThreadProcessId(fg_hwnd, None) if fg_hwnd else 0
    cur_tid = kernel32.GetCurrentThreadId()
    target_tid = user32.GetWindowThreadProcessId(hwnd_arg, None)

    attached_fg = False
    attached_target = False
    try:
        if fg_tid and fg_tid != cur_tid:
            attached_fg = bool(user32.AttachThreadInput(cur_tid, fg_tid, True))
        if target_tid and target_tid != cur_tid:
            attached_target = bool(user32.AttachThreadInput(cur_tid, target_tid, True))

        user32.BringWindowToTop(hwnd_arg)
        foregrounded = bool(user32.SetForegroundWindow(hwnd_arg))
        user32.SetActiveWindow(hwnd_arg)

        if not foregrounded:
            # Brief TOPMOST -> NOTOPMOST pulse to surface behind strict OS foreground lock
            flags = SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW
            user32.SetWindowPos(hwnd_arg, wintypes.HWND(HWND_TOPMOST), 0, 0, 0, 0, flags)
            user32.SetWindowPos(hwnd_arg, wintypes.HWND(HWND_NOTOPMOST), 0, 0, 0, 0, flags)
            foregrounded = bool(user32.SetForegroundWindow(hwnd_arg))

        return foregrounded or True
    finally:
        if attached_target:
            user32.AttachThreadInput(cur_tid, target_tid, False)
        if attached_fg:
            user32.AttachThreadInput(cur_tid, fg_tid, False)


def evaluate_js_with_timeout(
    window: Any,
    script: str,
    *,
    timeout_sec: float = 5.0,
) -> Any:
    """Execute ``window.evaluate_js(script)`` with a bounded timeout.

    PyWebView's EdgeChromium backend blocks indefinitely on an unbounded semaphore
    when WebView2 is torn down or unresponsive; this wrapper prevents deadlocks.
    """
    if window is None:
        raise RuntimeError("Cannot evaluate JavaScript: window is None")
    eval_fn = getattr(window, "evaluate_js", None)
    if not callable(eval_fn):
        raise RuntimeError("Window does not provide evaluate_js()")

    done = threading.Event()
    box: dict[str, Any] = {}

    def _worker() -> None:
        try:
            box["result"] = eval_fn(script)
        except BaseException as exc:  # pragma: no cover - propagated to caller
            box["error"] = exc
        finally:
            done.set()

    thread = threading.Thread(
        target=_worker,
        name="StudyDrill-EvalJS",
        daemon=True,
    )
    thread.start()

    if not done.wait(timeout=max(0.05, float(timeout_sec))):
        raise TimeoutError(f"window.evaluate_js timed out after {timeout_sec:.2f}s")

    if "error" in box:
        raise box["error"]
    return box.get("result")


def _parse_winforms_state_name(state: Any) -> str:
    """Normalize .NET FormWindowState enum values or test-double state strings."""
    if state is None:
        return ""
    if isinstance(state, int):
        return {0: "normal", 1: "minimized", 2: "maximized"}.get(state, "")
    text = str(state).strip().lower()
    if "." in text:
        text = text.rsplit(".", 1)[-1]
    return text


def _marshal_to_winforms_ui_thread(form: Any, callback: Callable[[], None]) -> bool:
    """Marshal ``callback`` onto the WinForms STA UI thread via ``form.BeginInvoke`` when needed.

    Returns ``True`` if marshaled asynchronously, ``False`` if caller should run directly.
    """
    if form is None:
        return False

    try:
        invoke_required = bool(getattr(form, "InvokeRequired", False))
    except Exception:
        invoke_required = False

    if not invoke_required:
        return False

    begin_invoke = getattr(form, "BeginInvoke", None)
    if not callable(begin_invoke):
        return False

    try:
        # Under pythonnet, WinForms BeginInvoke expects a System.Delegate (e.g., System.Action)
        from System import Action  # type: ignore[import-not-found]

        begin_invoke(Action(callback))
        return True
    except Exception:
        pass

    try:
        begin_invoke(callback)
        return True
    except Exception:
        logger.debug("form.BeginInvoke failed; falling back to direct execution", exc_info=True)
        return False


class WindowManager:
    """Coordinates PyWebView window creation, safe WinForms focus restoration, geometry persistence, DWM chrome, and clean shutdown."""

    def __init__(
        self,
        *,
        title: str = DEFAULT_WINDOW_TITLE,
        min_size: tuple[int, int] = (MIN_WIDTH, MIN_HEIGHT),
        geometry_loader: Callable[[], dict[str, Any] | None] | None = None,
        geometry_saver: Callable[[dict[str, Any]], None] | None = None,
        initial_theme: str = "dark",
        icon_path: Path | str | None = None,
        monitor_provider: Callable[[], Sequence[ScreenBounds]] | None = None,
        focus_debounce_sec: float = FOCUS_DEBOUNCE_SEC,
    ) -> None:
        self.title = title
        self.min_size = min_size
        self._geometry_loader = geometry_loader
        self._geometry_saver = geometry_saver
        self._theme = str(initial_theme or "dark").strip().lower()
        self._icon_path = Path(icon_path) if icon_path is not None else None
        self._monitor_provider = monitor_provider or get_monitor_work_areas
        self._focus_debounce_sec = max(0.0, float(focus_debounce_sec))

        self._lock = threading.RLock()
        self._window: Any | None = None
        self._geometry = self._load_initial_geometry()
        self._last_valid_normal_bounds: tuple[int, int, int, int] | None = None
        if (
            not self._geometry.maximized
            and self._geometry.x is not None
            and self._geometry.y is not None
            and self._geometry.width >= MIN_WIDTH
            and self._geometry.height >= MIN_HEIGHT
        ):
            self._last_valid_normal_bounds = (
                self._geometry.x,
                self._geometry.y,
                self._geometry.width,
                self._geometry.height,
            )

        self._can_close_guards: list[Callable[[], bool]] = []
        self._shutdown_hooks: list[Callable[[], None]] = []
        self._shutdown_executed = False
        self._geometry_persisted_on_close = False
        self._last_focus_monotonic = 0.0
        self._icon_handles: tuple[int, int] | None = None

    @property
    def window(self) -> Any | None:
        with self._lock:
            return self._window

    @property
    def theme(self) -> str:
        with self._lock:
            return self._theme

    @property
    def last_valid_normal_bounds(self) -> tuple[int, int, int, int] | None:
        with self._lock:
            return self._last_valid_normal_bounds

    @property
    def geometry(self) -> WindowGeometry:
        with self._lock:
            return WindowGeometry(
                width=self._geometry.width,
                height=self._geometry.height,
                x=self._geometry.x,
                y=self._geometry.y,
                maximized=self._geometry.maximized,
            )

    def register_close_guard(self, guard: Callable[[], bool]) -> None:
        """Register a predicate checked before closing; returning False cancels close."""
        with self._lock:
            self._can_close_guards.append(guard)

    def register_shutdown_hook(self, hook: Callable[[], None]) -> None:
        """Register a cleanup callback executed once when the window closes."""
        with self._lock:
            self._shutdown_hooks.append(hook)

    def attach_window(self, window: Any) -> Any:
        """Attach an existing PyWebView window (or test double) and bind lifecycle events."""
        with self._lock:
            self._window = window
            self._shutdown_executed = False
            self._geometry_persisted_on_close = False

        events = getattr(window, "events", None)
        if events is not None:
            if getattr(events, "before_show", None) is not None:
                self._subscribe(events, "before_show", self._on_before_show)
            else:
                self._subscribe(events, "shown", self._on_before_show)
            self._subscribe(events, "resized", self._on_resized)
            self._subscribe(events, "moved", self._on_moved)
            self._subscribe(events, "minimized", self._on_minimized)
            self._subscribe(events, "maximized", self._on_maximized)
            self._subscribe(events, "restored", self._on_restored)
            self._subscribe(events, "closing", self.handle_closing)
            self._subscribe(events, "closed", self.handle_closed)

        return window

    def create_window(
        self,
        *,
        url: str | None = None,
        html: str | None = None,
        js_api: Any | None = None,
        confirm_close: bool = False,
        background_color: str | None = None,
        text_select: bool = True,
        webview_module: Any | None = None,
    ) -> Any:
        """Create and bind the main PyWebView window with clamped geometry and theme-matched boot background."""
        wv = webview_module
        if wv is None:
            import webview as wv

        geom = self.geometry
        resolved_bg = background_color or resolve_theme_background(self._theme)
        kwargs: dict[str, Any] = {
            "title": self.title,
            "width": geom.width,
            "height": geom.height,
            "min_size": self.min_size,
            "resizable": True,
            "confirm_close": confirm_close,
            "maximized": geom.maximized,
            "background_color": resolved_bg,
            "text_select": text_select,
        }
        if geom.x is not None and geom.y is not None:
            kwargs["x"] = geom.x
            kwargs["y"] = geom.y
        if url is not None:
            kwargs["url"] = url
        elif html is not None:
            kwargs["html"] = html
        if js_api is not None:
            kwargs["js_api"] = js_api

        window = wv.create_window(**kwargs)
        logger.info(
            "Created PyWebView window %r (%dx%d, pos=%s,%s, maximized=%s, bg=%s)",
            self.title,
            geom.width,
            geom.height,
            geom.x,
            geom.y,
            geom.maximized,
            resolved_bg,
        )
        return self.attach_window(window)

    def apply_theme(self, theme: str) -> bool:
        """Update Windows DWM titlebar dark/light mode in real time."""
        normalized = str(theme or "dark").strip().lower()
        if normalized not in THEME_BACKGROUNDS:
            normalized = "dark"

        with self._lock:
            self._theme = normalized
            win = self._window

        if win is None:
            return False

        dark = is_dark_theme(normalized)
        form = _safe_window_attr(win, "native")
        result_box = {"applied": False}

        def _apply() -> None:
            hwnd = self._resolve_hwnd(win)
            if hwnd is not None:
                result_box["applied"] = apply_dwm_dark_mode(hwnd, dark)

        if _marshal_to_winforms_ui_thread(form, _apply):
            return True

        _apply()
        return result_box["applied"]

    def apply_native_chrome(self) -> bool:
        """Apply DWM titlebar theme and crisp multi-DPI small/big icons to the native window."""
        with self._lock:
            win = self._window
            theme = self._theme
            icon_path = self._icon_path

        if win is None:
            return False

        hwnd = self._resolve_hwnd(win)
        if hwnd is None:
            return False

        applied_theme = apply_dwm_dark_mode(hwnd, is_dark_theme(theme))
        if icon_path is not None:
            new_handles = apply_window_icons(hwnd, icon_path)
            if new_handles is not None:
                with self._lock:
                    old_handles = self._icon_handles
                    self._icon_handles = new_handles
                if old_handles is not None:
                    for old_hicon in old_handles:
                        destroy_hicon(old_hicon)
        return applied_theme

    def focus_window(self, _args: list[str] | None = None) -> bool:
        """Safely show, restore (only if minimized), validate bounds, and foreground the window.

        Marshals onto the WinForms STA UI thread via ``BeginInvoke`` when invoked from a
        background thread (such as ``SingleInstanceGuard``'s ``StudyDrill-FocusIPC`` thread)
        and coalesces rapid duplicate focus signals.
        """
        now = time.monotonic()
        with self._lock:
            win = self._window
            if win is None:
                logger.warning("Focus requested before window was created")
                return False
            if self._focus_debounce_sec > 0 and (now - self._last_focus_monotonic) < self._focus_debounce_sec:
                logger.debug("Coalesced rapid duplicate focus_window signal")
                return True
            self._last_focus_monotonic = now

        form = _safe_window_attr(win, "native")
        result_box = {"focused": False}

        def _execute_safe_focus() -> None:
            result_box["focused"] = self._focus_on_ui_thread(win, form)

        if _marshal_to_winforms_ui_thread(form, _execute_safe_focus):
            return True

        _execute_safe_focus()
        return result_box["focused"]

    def _focus_on_ui_thread(self, win: Any, form: Any) -> bool:
        """Execute the strict 4-step safe focus sequence on the UI thread."""
        # Step 1: If hidden, show the form FIRST (before any restore/foreground calls)
        if form is not None:
            visible = _safe_window_attr(form, "Visible")
            if visible is False:
                show_fn = getattr(form, "Show", None)
                if callable(show_fn):
                    try:
                        show_fn()
                    except Exception:
                        logger.debug("form.Show() failed during focus_window", exc_info=True)

        hwnd = self._resolve_hwnd(win)

        # Step 2: Only restore if actually minimized/iconic; NEVER un-maximize a Maximized window
        minimized = self._is_window_minimized(win, hwnd)
        if minimized:
            restored_via_win32 = False
            if hwnd is not None:
                restored_via_win32 = show_window_restore(hwnd)
            if not restored_via_win32 and form is not None:
                # Fallback for non-Win32 test doubles: restore to Maximized if previously maximized, else Normal
                try:
                    was_maximized = self._geometry.maximized
                    form.WindowState = "Maximized" if was_maximized else "Normal"
                except Exception:
                    pass
            elif not restored_via_win32 and form is None:
                restore_fn = getattr(win, "restore", None)
                if callable(restore_fn):
                    try:
                        restore_fn()
                    except Exception:
                        logger.debug("window.restore() fallback failed", exc_info=True)

        # Re-read maximized/minimized state after step 2
        still_minimized = self._is_window_minimized(win, hwnd)
        has_native = self._has_native_state(win, hwnd)
        is_maximized = self._is_window_maximized(win, hwnd) if has_native else self._geometry.maximized
        with self._lock:
            if not still_minimized and has_native:
                self._geometry.maximized = is_maximized

        # Step 3: Validate normal bounds against active monitor WorkingAreas; recover if off-screen/corrupted
        if not is_maximized and not still_minimized:
            self._recover_bounds_if_corrupted(win, form, hwnd)

        # Step 4: Bring window to foreground cleanly
        focused = False
        if hwnd is not None:
            focused = bring_hwnd_to_front(hwnd)

        if form is not None:
            activate_fn = getattr(form, "Activate", None)
            if callable(activate_fn):
                try:
                    activate_fn()
                    focused = True
                except Exception:
                    logger.debug("form.Activate() failed", exc_info=True)

        if not focused:
            show_fn = getattr(win, "show", None)
            if callable(show_fn):
                try:
                    show_fn()
                    focused = True
                except Exception:
                    logger.debug("window.show() fallback failed", exc_info=True)

        return focused

    def _recover_bounds_if_corrupted(self, win: Any, form: Any, hwnd: int | None) -> None:
        """Detect corrupted/off-screen normal bounds and recover to last valid bounds or centered primary WorkingArea."""
        monitors = _normalize_monitor_bounds(self._safe_get_monitors())
        if not monitors:
            return

        current = self._read_live_normal_rect(win, form, hwnd)
        if current is None:
            return

        cx, cy, cw, ch = current
        if find_best_monitor_for_rect(cx, cy, cw, ch, monitors) is not None:
            return

        # Bounds are corrupted (e.g., (0, 1004, 160x28)) or off-screen: recover
        recovery: tuple[int, int, int, int] | None = None
        with self._lock:
            candidate = self._last_valid_normal_bounds
            fallback_w = self._geometry.width
            fallback_h = self._geometry.height

        if candidate is not None and find_best_monitor_for_rect(*candidate, monitors) is not None:
            recovery = candidate
        else:
            primary = get_primary_work_area(monitors)
            if primary is not None:
                recovery = compute_centered_bounds(fallback_w, fallback_h, primary)

        if recovery is None:
            return

        rx, ry, rw, rh = recovery
        logger.warning(
            "Recovering corrupted/off-screen window bounds (%d,%d %dx%d) -> (%d,%d %dx%d)",
            cx,
            cy,
            cw,
            ch,
            rx,
            ry,
            rw,
            rh,
        )
        applied = False
        if hwnd is not None:
            applied = set_hwnd_normal_bounds(hwnd, rx, ry, rw, rh)
        if not applied and form is not None:
            set_bounds = getattr(form, "SetBounds", None)
            if callable(set_bounds):
                try:
                    set_bounds(rx, ry, rw, rh)
                    applied = True
                except Exception:
                    pass
        if not applied:
            move_fn = getattr(win, "move", None)
            resize_fn = getattr(win, "resize", None)
            if callable(resize_fn):
                with contextlib.suppress(Exception):
                    resize_fn(rw, rh)
            if callable(move_fn):
                with contextlib.suppress(Exception):
                    move_fn(rx, ry)

        with self._lock:
            self._geometry.x = rx
            self._geometry.y = ry
            self._geometry.width = rw
            self._geometry.height = rh
            self._last_valid_normal_bounds = (rx, ry, rw, rh)

    def handle_closing(self) -> bool:
        """Evaluate close guards; if closing is allowed, capture & persist geometry before teardown."""
        with self._lock:
            guards = list(self._can_close_guards)

        for guard in guards:
            try:
                if not guard():
                    logger.info("Window close vetoed by close guard %r", guard)
                    return False
            except Exception:
                logger.exception("Close guard %r raised an error; vetoing close to protect state", guard)
                return False

        self.persist_geometry(from_window=True)
        with self._lock:
            self._geometry_persisted_on_close = True
        self.run_shutdown_hooks()
        return True

    def handle_closed(self) -> None:
        """Complete shutdown without querying disposed native form properties."""
        with self._lock:
            already_persisted = self._geometry_persisted_on_close

        if not already_persisted:
            # Never touch win.width/win.x here — native Form is already disposed
            self.persist_geometry(from_window=False)

        self.run_shutdown_hooks()

    def persist_geometry(self, *, from_window: bool = True) -> None:
        """Capture latest valid window dimensions and write them through the geometry saver."""
        with self._lock:
            win = self._window
            if from_window and win is not None:
                hwnd = self._resolve_hwnd(win)
                minimized = self._is_window_minimized(win, hwnd)
                has_native = self._has_native_state(win, hwnd)
                maximized = self._is_window_maximized(win, hwnd) if has_native else self._geometry.maximized
                visible = self._is_window_visible(win, hwnd)

                if maximized and not minimized:
                    self._geometry.maximized = True
                elif not minimized and visible:
                    if has_native:
                        self._geometry.maximized = False
                    if not self._geometry.maximized:
                        w = _safe_int(_safe_window_attr(win, "width"), 0)
                        h = _safe_int(_safe_window_attr(win, "height"), 0)
                        x = _safe_int_or_none(_safe_window_attr(win, "x"))
                        y = _safe_int_or_none(_safe_window_attr(win, "y"))
                        self._record_normal_bounds_locked(x, y, w, h)

            # Ensure persisted normal bounds fall back to last known valid normal bounds if needed
            if self._last_valid_normal_bounds is not None and (
                self._geometry.width < MIN_WIDTH or self._geometry.height < MIN_HEIGHT
            ):
                lx, ly, lw, lh = self._last_valid_normal_bounds
                self._geometry.x = lx
                self._geometry.y = ly
                self._geometry.width = lw
                self._geometry.height = lh

            snapshot = self._geometry.to_dict()
            saver = self._geometry_saver

        if saver is not None:
            try:
                saver(snapshot)
            except Exception:
                logger.exception("Failed to persist window geometry")

    def run_shutdown_hooks(self) -> None:
        """Execute all registered shutdown hooks exactly once and release GDI icon handles."""
        with self._lock:
            if self._shutdown_executed:
                return
            self._shutdown_executed = True
            hooks = list(self._shutdown_hooks)
            handles = self._icon_handles
            self._icon_handles = None

        if handles is not None:
            for hicon in handles:
                destroy_hicon(hicon)

        for hook in hooks:
            try:
                hook()
            except Exception:
                logger.exception("Shutdown hook %r failed", hook)

    def _load_initial_geometry(self) -> WindowGeometry:
        raw: dict[str, Any] | None = None
        if self._geometry_loader is not None:
            try:
                raw = self._geometry_loader()
            except Exception:
                logger.exception("Failed to load persisted window geometry; falling back to defaults")
        is_default = not isinstance(raw, dict)
        geom = WindowGeometry.from_dict(raw)
        return geom.clamped_to_bounds(self._safe_get_monitors(), is_default=is_default)

    def _safe_get_monitors(self) -> list[ScreenBounds]:
        try:
            return _normalize_monitor_bounds(self._monitor_provider())
        except Exception:
            logger.debug("Monitor work-area query failed", exc_info=True)
            return []

    def _record_normal_bounds_locked(
        self,
        x: int | None,
        y: int | None,
        width: int,
        height: int,
    ) -> bool:
        """Validate and record Normal-state window bounds; rejects minimized/off-screen rects."""
        if width < MIN_WIDTH or height < MIN_HEIGHT:
            return False

        monitors = self._safe_get_monitors()
        if x is not None and y is not None:
            if x <= -30000 or y <= -30000:
                return False
            if monitors and find_best_monitor_for_rect(x, y, width, height, monitors) is None:
                return False
            self._geometry.x = int(x)
            self._geometry.y = int(y)
            self._geometry.width = int(width)
            self._geometry.height = int(height)
            self._last_valid_normal_bounds = (int(x), int(y), int(width), int(height))
            return True

        self._geometry.width = int(width)
        self._geometry.height = int(height)
        return True

    def _read_live_normal_rect(
        self,
        win: Any,
        form: Any,
        hwnd: int | None,
    ) -> tuple[int, int, int, int] | None:
        if hwnd is not None:
            rect = get_hwnd_rect(hwnd)
            if rect is not None:
                return rect
        if form is not None:
            loc = _safe_window_attr(form, "Location")
            size = _safe_window_attr(form, "Size")
            if loc is not None and size is not None:
                fx = _safe_int_or_none(getattr(loc, "X", None))
                fy = _safe_int_or_none(getattr(loc, "Y", None))
                fw = _safe_int_or_none(getattr(size, "Width", None))
                fh = _safe_int_or_none(getattr(size, "Height", None))
                if None not in (fx, fy, fw, fh):
                    return (int(fx), int(fy), int(fw), int(fh))
        wx = _safe_int_or_none(_safe_window_attr(win, "x"))
        wy = _safe_int_or_none(_safe_window_attr(win, "y"))
        ww = _safe_int_or_none(_safe_window_attr(win, "width"))
        wh = _safe_int_or_none(_safe_window_attr(win, "height"))
        if None not in (wx, wy, ww, wh):
            return (int(wx), int(wy), int(ww), int(wh))
        return None

    def _on_before_show(self, *_args: Any) -> None:
        self.apply_native_chrome()

    def _on_minimized(self, *_args: Any) -> None:
        # Intentionally do NOT modify normal bounds or maximized flag when minimized
        logger.debug("Window minimized; preserving last valid normal geometry")

    def _on_resized(self, width: int, height: int) -> None:
        with self._lock:
            win = self._window
            if win is None:
                return
            hwnd = self._resolve_hwnd(win)
            if (
                self._is_window_minimized(win, hwnd)
                or self._is_window_maximized(win, hwnd)
                or self._geometry.maximized
                or not self._is_window_visible(win, hwnd)
            ):
                return
            if width < MIN_WIDTH or height < MIN_HEIGHT:
                return
            cur_x = _safe_int_or_none(_safe_window_attr(win, "x"))
            cur_y = _safe_int_or_none(_safe_window_attr(win, "y"))
            if cur_x is None:
                cur_x = self._geometry.x
            if cur_y is None:
                cur_y = self._geometry.y
            self._record_normal_bounds_locked(cur_x, cur_y, int(width), int(height))

    def _on_moved(self, x: int, y: int) -> None:
        with self._lock:
            win = self._window
            if win is None:
                return
            hwnd = self._resolve_hwnd(win)
            if (
                self._is_window_minimized(win, hwnd)
                or self._is_window_maximized(win, hwnd)
                or self._geometry.maximized
                or not self._is_window_visible(win, hwnd)
            ):
                return
            if x <= -30000 or y <= -30000:
                return
            live_w = _safe_int(_safe_window_attr(win, "width"), self._geometry.width)
            live_h = _safe_int(_safe_window_attr(win, "height"), self._geometry.height)
            if live_w < MIN_WIDTH or live_h < MIN_HEIGHT:
                return
            self._record_normal_bounds_locked(int(x), int(y), live_w, live_h)

    def _on_maximized(self, *_args: Any) -> None:
        with self._lock:
            self._geometry.maximized = True

    def _on_restored(self, *_args: Any) -> None:
        with self._lock:
            win = self._window
            hwnd = self._resolve_hwnd(win) if win is not None else None
            # Restoring from Minimized back to Maximized must NOT clear maximized=True
            if win is not None and self._is_window_maximized(win, hwnd):
                self._geometry.maximized = True
            else:
                self._geometry.maximized = False

    def _has_native_state(self, win: Any, hwnd: int | None) -> bool:
        native = _safe_window_attr(win, "native")
        if native is not None and _parse_winforms_state_name(_safe_window_attr(native, "WindowState")):
            return True
        if hwnd is not None and sys.platform == "win32":
            try:
                user32 = ctypes.WinDLL("user32", use_last_error=True)
                user32.IsWindow.argtypes = [wintypes.HWND]
                user32.IsWindow.restype = wintypes.BOOL
                return bool(user32.IsWindow(wintypes.HWND(int(hwnd))))
            except OSError:
                return False
        return False

    def _is_window_minimized(self, win: Any, hwnd: int | None) -> bool:
        native = _safe_window_attr(win, "native")
        if native is not None:
            state = _parse_winforms_state_name(_safe_window_attr(native, "WindowState"))
            if state == "minimized":
                return True
        return bool(hwnd is not None and is_hwnd_iconic(hwnd))

    def _is_window_maximized(self, win: Any, hwnd: int | None) -> bool:
        native = _safe_window_attr(win, "native")
        if native is not None:
            state = _parse_winforms_state_name(_safe_window_attr(native, "WindowState"))
            if state == "maximized":
                return True
            if state in ("normal", "minimized"):
                return False
        return bool(hwnd is not None and is_hwnd_zoomed(hwnd))

    def _is_window_visible(self, win: Any, hwnd: int | None) -> bool:
        native = _safe_window_attr(win, "native")
        if native is not None:
            visible = _safe_window_attr(native, "Visible")
            if isinstance(visible, bool):
                return visible
        if hwnd is not None:
            return is_hwnd_visible(hwnd)
        return True

    def _resolve_hwnd(self, win: Any) -> int | None:
        native = _safe_window_attr(win, "native")
        if native is not None:
            handle = _safe_window_attr(native, "Handle")
            if handle is not None:
                try:
                    to_int64 = getattr(handle, "ToInt64", None)
                    if callable(to_int64):
                        return int(to_int64())
                    to_int32 = getattr(handle, "ToInt32", None)
                    if callable(to_int32):
                        return int(to_int32())
                    return int(handle)
                except (TypeError, ValueError):
                    pass
        # Only fall back to FindWindowW when the window isn't a pure-Python test double without a real OS handle
        if native is None and getattr(win, "_is_test_double", False):
            return None
        title = _safe_window_attr(win, "title") or self.title
        return find_window_hwnd_by_title(str(title))

    @staticmethod
    def _subscribe(events: Any, event_name: str, handler: Callable[..., Any]) -> None:
        event_obj = getattr(events, event_name, None)
        if event_obj is None:
            return
        try:
            event_obj += handler
        except TypeError:
            # Some test doubles or wrappers expose a list/method instead of +=
            subscribe = getattr(event_obj, "append", None)
            if callable(subscribe):
                subscribe(handler)
