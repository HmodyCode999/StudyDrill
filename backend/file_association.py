"""Windows OS-level `.sdtf` file association and custom shell icon registration (HKCU, zero UAC)."""

from __future__ import annotations

import ctypes
import hashlib
import shutil
import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from backend.config import AppConfig, is_frozen
from backend.logging_setup import get_logger

logger = get_logger("file_association")

SDTF_EXTENSION = ".sdtf"
SDTF_PROG_ID = "StudyDrill.SDTF.1"
SDTF_FILE_DESCRIPTION = "StudyDrill Text Format"
SDTF_FRIENDLY_TYPE_NAME = "StudyDrill Text Format (.sdtf)"
SDTF_ICON_FILENAME = "sdtf-file.ico"
OPEN_WITH_ONLY_EXTENSIONS: tuple[str, ...] = (".txt", ".md")
READONLY_EXTERNAL_EXTENSIONS = frozenset(OPEN_WITH_ONLY_EXTENSIONS)
SUPPORTED_EXTERNAL_EXTENSIONS = frozenset({SDTF_EXTENSION, *OPEN_WITH_ONLY_EXTENSIONS})

# Flags that consume a following value argument so we never misinterpret their value as a file path.
_FLAGS_WITH_VALUE = frozenset({"--data-dir", "--dev-url"})

SHCNE_ASSOCCHANGED = 0x08000000
SHCNF_IDLIST = 0x0000


def extract_external_file_args(argv: Sequence[str] | None) -> list[Path]:
    """Extract existing `.sdtf` / `.txt` file paths passed via OS double-click or CLI."""
    if not argv:
        return []

    found: list[Path] = []
    seen: set[str] = set()
    skip_next = False

    for raw in argv:
        token = str(raw or "").strip()
        if not token:
            continue
        if skip_next:
            skip_next = False
            continue
        if token in _FLAGS_WITH_VALUE:
            skip_next = True
            continue
        if token.startswith("-"):
            continue

        cleaned = token.strip('"').strip("'")
        if not cleaned:
            continue
        try:
            candidate = Path(cleaned).expanduser()
            if candidate.suffix.lower() not in SUPPORTED_EXTERNAL_EXTENSIONS:
                continue
            if not candidate.is_file():
                continue
            resolved = candidate.resolve()
            key = str(resolved).lower()
            if key not in seen:
                seen.add(key)
                found.append(resolved)
        except OSError:
            continue

    return found


def resolve_sdtf_icon_source(config: AppConfig) -> Path | None:
    """Locate the bundled multi-DPI `.sdtf` file icon in dev or frozen builds."""
    candidates = (
        config.resource_root / "frontend" / "dist" / "brand" / SDTF_ICON_FILENAME,
        config.resource_root / "frontend" / "public" / "brand" / SDTF_ICON_FILENAME,
        config.project_root / "frontend" / "public" / "brand" / SDTF_ICON_FILENAME,
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ensure_persistent_sdtf_icon(config: AppConfig) -> Path | None:
    """Copy `sdtf-file.ico` into a permanent location inside `config.data_dir/icons/`.

    PyInstaller `--onefile` extracts bundled assets into a temporary `%TEMP%/_MEI*`
    directory that vanishes on exit; persisting the icon under `%LOCALAPPDATA%\\StudyDrill\\icons`
    guarantees Windows Explorer keeps rendering the custom `.sdtf` icon even when the app is closed.
    """
    source = resolve_sdtf_icon_source(config)
    if source is None:
        return None

    icons_dir = (config.data_dir / "icons").resolve()
    target = icons_dir / SDTF_ICON_FILENAME

    try:
        icons_dir.mkdir(parents=True, exist_ok=True)
        if not target.is_file() or _sha256_file(target) != _sha256_file(source):
            shutil.copy2(source, target)
        return target
    except OSError:
        logger.warning("Could not persist sdtf-file.ico to %s; falling back to source path", target, exc_info=True)
        return source


def build_open_command(config: AppConfig, *, executable: Path | None = None, frozen: bool | None = None) -> str:
    """Build the Windows shell open command string for `.sdtf` double-click launches."""
    use_frozen = is_frozen() if frozen is None else frozen
    exe_path = (executable or Path(sys.executable)).resolve()

    if use_frozen:
        return f'"{exe_path}" "%1"'

    # Prefer silent pythonw.exe + StudyDrill.pyw so double-clicking .sdtf never flashes a console window
    pythonw = exe_path.with_name("pythonw.exe")
    runner = pythonw if pythonw.is_file() else exe_path
    pyw_launcher = (config.project_root / "StudyDrill.pyw").resolve()
    script_target = pyw_launcher if pyw_launcher.is_file() else (config.project_root / "app.py").resolve()
    return f'"{runner}" "{script_target}" "%1"'


def notify_shell_association_changed() -> bool:
    """Ask Windows Shell / Explorer to refresh file icons and extension associations immediately."""
    if sys.platform != "win32":
        return False
    try:
        shell32 = ctypes.WinDLL("shell32", use_last_error=True)
        shell32.SHChangeNotify.argtypes = [
            ctypes.c_long,
            ctypes.c_uint,
            ctypes.c_void_p,
            ctypes.c_void_p,
        ]
        shell32.SHChangeNotify.restype = None
        shell32.SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None)
        return True
    except OSError:
        logger.debug("SHChangeNotify failed", exc_info=True)
        return False


def _set_reg_value_if_changed(
    reg: Any,
    root_hive: Any,
    subkey: str,
    value_name: str,
    expected_value: str,
) -> bool:
    """Write a REG_SZ value under `root_hive\\subkey` only when missing or different."""
    with reg.CreateKeyEx(root_hive, subkey, 0, reg.KEY_READ | reg.KEY_WRITE) as key:
        try:
            existing, _reg_type = reg.QueryValueEx(key, value_name)
            if existing == expected_value:
                return False
        except OSError:
            pass
        reg.SetValueEx(key, value_name, 0, reg.REG_SZ, expected_value)
        return True


def _read_reg_value(reg: Any, root_hive: Any, subkey: str, value_name: str = "") -> str | None:
    try:
        with reg.OpenKey(root_hive, subkey, 0, reg.KEY_READ) as key:
            val, _reg_type = reg.QueryValueEx(key, value_name)
            return str(val) if val is not None else None
    except OSError:
        return None


def register_sdtf_file_association(
    config: AppConfig,
    *,
    force_notify: bool = False,
    winreg_module: Any | None = None,
    notify_fn: Callable[[], bool] | None = None,
    executable: Path | None = None,
    frozen: bool | None = None,
) -> dict[str, Any]:
    """Register `.sdtf` file association and custom shell icon under HKCU\\Software\\Classes."""
    if winreg_module is None and sys.platform != "win32":
        return {
            "supported": False,
            "registered": False,
            "changed": False,
            "extension": SDTF_EXTENSION,
            "prog_id": SDTF_PROG_ID,
            "icon_path": None,
            "command": None,
        }

    reg = winreg_module
    if reg is None:
        import winreg

        reg = winreg

    icon_path = ensure_persistent_sdtf_icon(config)
    icon_spec = f'"{icon_path}",0' if icon_path is not None else ""
    open_cmd = build_open_command(config, executable=executable, frozen=frozen)
    hive = reg.HKEY_CURRENT_USER

    writes: list[tuple[str, str, str]] = [
        (rf"Software\Classes\{SDTF_EXTENSION}", "", SDTF_PROG_ID),
        (rf"Software\Classes\{SDTF_EXTENSION}", "Content Type", "text/plain"),
        (rf"Software\Classes\{SDTF_EXTENSION}", "PerceivedType", "text"),
        (rf"Software\Classes\{SDTF_EXTENSION}\OpenWithProgids", SDTF_PROG_ID, ""),
        (rf"Software\Classes\{SDTF_PROG_ID}", "", SDTF_FILE_DESCRIPTION),
        (rf"Software\Classes\{SDTF_PROG_ID}", "FriendlyTypeName", SDTF_FRIENDLY_TYPE_NAME),
        (rf"Software\Classes\{SDTF_PROG_ID}\shell", "", "open"),
        (rf"Software\Classes\{SDTF_PROG_ID}\shell\open", "", "Open with StudyDrill"),
        (rf"Software\Classes\{SDTF_PROG_ID}\shell\open\command", "", open_cmd),
        (r"Software\Classes\Applications\StudyDrill.exe", "FriendlyAppName", "StudyDrill"),
        (r"Software\Classes\Applications\StudyDrill.exe\SupportedTypes", SDTF_EXTENSION, ""),
        (r"Software\Classes\Applications\StudyDrill.exe\shell\open\command", "", open_cmd),
    ]
    # Register StudyDrill in Windows "Open with" for .txt and .md without taking over their default handler
    for extra_ext in OPEN_WITH_ONLY_EXTENSIONS:
        writes.extend(
            [
                (r"Software\Classes\Applications\StudyDrill.exe\SupportedTypes", extra_ext, ""),
                (rf"Software\Classes\{extra_ext}\OpenWithProgids", SDTF_PROG_ID, ""),
            ]
        )
    if icon_spec:
        writes.extend(
            [
                (rf"Software\Classes\{SDTF_PROG_ID}\DefaultIcon", "", icon_spec),
                (rf"Software\Classes\{SDTF_PROG_ID}\shell\open", "Icon", icon_spec),
                (r"Software\Classes\Applications\StudyDrill.exe\DefaultIcon", "", icon_spec),
            ]
        )

    # Keep Windows App Paths in sync for frozen executables when the folder is moved
    use_frozen = is_frozen() if frozen is None else frozen
    exe_path = (executable or Path(sys.executable)).resolve()
    if use_frozen:
        writes.extend(
            [
                (r"Software\Microsoft\Windows\CurrentVersion\App Paths\StudyDrill.exe", "", str(exe_path)),
                (r"Software\Microsoft\Windows\CurrentVersion\App Paths\StudyDrill.exe", "Path", str(exe_path.parent)),
            ]
        )

    # If a Run autostart entry already exists under HKCU with a stale path, refresh it automatically (SwitchPoint pattern)
    run_subkey = r"Software\Microsoft\Windows\CurrentVersion\Run"
    existing_run = _read_reg_value(reg, hive, run_subkey, "StudyDrill")
    if existing_run:
        desired_run = f'"{exe_path}"' if use_frozen else open_cmd.replace(' "%1"', "")
        if existing_run != desired_run:
            writes.append((run_subkey, "StudyDrill", desired_run))

    previous_cmd = _read_reg_value(reg, hive, rf"Software\Classes\{SDTF_PROG_ID}\shell\open\command", "")
    relocated = bool(previous_cmd and previous_cmd != open_cmd)

    changed = False
    try:
        for subkey, value_name, value_data in writes:
            if _set_reg_value_if_changed(reg, hive, subkey, value_name, value_data):
                changed = True
    except OSError as exc:
        logger.warning("Failed to register .sdtf file association in HKCU: %s", exc)
        return {
            "supported": True,
            "registered": False,
            "changed": False,
            "relocated": False,
            "extension": SDTF_EXTENSION,
            "prog_id": SDTF_PROG_ID,
            "icon_path": str(icon_path) if icon_path else None,
            "command": open_cmd,
            "error": str(exc),
        }

    notified = False
    if changed or force_notify:
        notifier = notify_fn or notify_shell_association_changed
        notified = bool(notifier())
        if relocated:
            logger.info(
                "Detected StudyDrill relocation; updated OS paths (%s -> %s, notified=%s)",
                previous_cmd,
                open_cmd,
                notified,
            )
        else:
            logger.info(
                "Registered Windows %s file association (prog_id=%s, icon=%s, notified=%s)",
                SDTF_EXTENSION,
                SDTF_PROG_ID,
                icon_path,
                notified,
            )

    return {
        "supported": True,
        "registered": True,
        "changed": changed,
        "relocated": relocated,
        "notified": notified,
        "extension": SDTF_EXTENSION,
        "prog_id": SDTF_PROG_ID,
        "icon_path": str(icon_path) if icon_path else None,
        "command": open_cmd,
    }


def get_sdtf_file_association_status(
    config: AppConfig,
    *,
    winreg_module: Any | None = None,
) -> dict[str, Any]:
    """Inspect whether `.sdtf` is currently registered to StudyDrill under HKCU."""
    if winreg_module is None and sys.platform != "win32":
        return {
            "supported": False,
            "registered": False,
            "extension": SDTF_EXTENSION,
            "prog_id": SDTF_PROG_ID,
            "icon_path": None,
            "command": None,
        }

    reg = winreg_module
    if reg is None:
        import winreg

        reg = winreg

    hive = reg.HKEY_CURRENT_USER
    ext_prog = _read_reg_value(reg, hive, rf"Software\Classes\{SDTF_EXTENSION}", "")
    default_icon = _read_reg_value(reg, hive, rf"Software\Classes\{SDTF_PROG_ID}\DefaultIcon", "")
    open_cmd = _read_reg_value(reg, hive, rf"Software\Classes\{SDTF_PROG_ID}\shell\open\command", "")

    icon_file_clean = (
        default_icon.rsplit(",", 1)[0].strip().strip('"')
        if isinstance(default_icon, str) and default_icon.strip()
        else None
    )
    icon_exists = bool(icon_file_clean and Path(icon_file_clean).is_file())
    expected_cmd = build_open_command(config)
    command_matches = bool(open_cmd and open_cmd == expected_cmd)
    is_registered = bool(ext_prog == SDTF_PROG_ID and command_matches and icon_exists)

    return {
        "supported": True,
        "registered": is_registered,
        "stale": bool(open_cmd and not command_matches),
        "extension": SDTF_EXTENSION,
        "prog_id": ext_prog or SDTF_PROG_ID,
        "icon_path": icon_file_clean,
        "command": open_cmd,
        "expected_command": expected_cmd,
    }
