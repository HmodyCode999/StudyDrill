"""Runtime configuration and directory path resolution for StudyDrill v3.0."""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

APP_NAME = "StudyDrill"
APP_VERSION = "3.0.0"
DEFAULT_MUTEX_NAME = "Local\\StudyDrill_SingleInstance_v3"


def is_frozen() -> bool:
    """Return True when running inside a PyInstaller or Nuitka frozen executable."""
    return bool(
        getattr(sys, "frozen", False)
        or hasattr(sys, "_MEIPASS")
        or "__compiled__" in globals()
    )


def get_project_root() -> Path:
    """Return the repository root directory (or executable directory when frozen).

    Used for executable-adjacent writable paths such as ``--portable`` ``portable_data/``.
    """
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def get_resource_root() -> Path:
    """Return the read-only bundled assets root in dev, PyInstaller, and Nuitka builds.

    Precedence:
    1. PyInstaller ``sys._MEIPASS`` (covers PyInstaller 6+ ``--onedir`` ``_internal/`` and ``--onefile``)
    2. Frozen executable directory (Nuitka ``--standalone`` and legacy frozen layouts)
    3. Repository root in development mode
    """
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        return Path(meipass).resolve()
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def resolve_data_dir(
    *,
    portable: bool = False,
    project_root: Path | None = None,
    data_dir_override: str | Path | None = None,
) -> Path:
    """Resolve the writable application data directory.

    Precedence:
    1. Explicit ``data_dir_override`` argument
    2. ``STUDYDRILL_DATA_DIR`` environment variable
    3. Portable mode (``--portable`` or ``STUDYDRILL_PORTABLE=1``) -> ``<project_root>/portable_data``
    4. OS user data directory (``%LOCALAPPDATA%\\StudyDrill`` on Windows)
    """
    root = (project_root or get_project_root()).resolve()

    if data_dir_override is not None:
        return Path(data_dir_override).expanduser().resolve()

    env_dir = os.environ.get("STUDYDRILL_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir).expanduser().resolve()

    env_portable = os.environ.get("STUDYDRILL_PORTABLE", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }
    if portable or env_portable:
        return (root / "portable_data").resolve()

    if sys.platform == "win32":
        local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
        if local_app_data:
            return (Path(local_app_data) / APP_NAME).resolve()
        return (Path.home() / "AppData" / "Local" / APP_NAME).resolve()

    xdg_data_home = os.environ.get("XDG_DATA_HOME", "").strip()
    if xdg_data_home:
        return (Path(xdg_data_home) / APP_NAME).resolve()
    return (Path.home() / ".local" / "share" / APP_NAME).resolve()


def build_mutex_name(data_dir: Path, *, portable: bool = False) -> str:
    """Build a Win32 Named Mutex identifier scoped cleanly for standard or portable mode."""
    if not portable:
        return DEFAULT_MUTEX_NAME
    digest = hashlib.sha256(str(data_dir.resolve()).lower().encode("utf-8")).hexdigest()[:12]
    return f"{DEFAULT_MUTEX_NAME}_portable_{digest}"


@dataclass(frozen=True, slots=True)
class AppConfig:
    """Immutable runtime configuration for all backend subsystems."""

    app_name: str
    version: str
    project_root: Path
    resource_root: Path
    data_dir: Path
    db_path: Path
    logs_dir: Path
    log_file: Path
    backups_dir: Path
    lock_file: Path
    seed_dir: Path
    migrations_dir: Path
    portable: bool
    debug: bool
    mutex_name: str

    def ensure_directories(self) -> None:
        """Create required writable runtime directories idempotently."""
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        self.backups_dir.mkdir(parents=True, exist_ok=True)


def parse_cli_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Parse desktop host CLI arguments without failing on unrecognized OS flags."""
    parser = argparse.ArgumentParser(prog=APP_NAME, add_help=True)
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
    args, _unknown = parser.parse_known_args(list(argv) if argv is not None else None)
    return args


def build_config(
    *,
    portable: bool = False,
    debug: bool = False,
    project_root: Path | None = None,
    resource_root: Path | None = None,
    data_dir_override: str | Path | None = None,
    mutex_name: str | None = None,
    ensure_dirs: bool = True,
) -> AppConfig:
    """Construct an ``AppConfig`` instance and optionally ensure writable directories."""
    root = (project_root or get_project_root()).resolve()
    res_root = (
        resource_root
        or (project_root if project_root is not None else get_resource_root())
    ).resolve()
    data_dir = resolve_data_dir(
        portable=portable,
        project_root=root,
        data_dir_override=data_dir_override,
    )
    logs_dir = data_dir / "logs"
    backups_dir = data_dir / "backups"

    resolved_mutex = mutex_name or build_mutex_name(
        data_dir,
        portable=portable or data_dir_override is not None,
    )

    config = AppConfig(
        app_name=APP_NAME,
        version=APP_VERSION,
        project_root=root,
        resource_root=res_root,
        data_dir=data_dir,
        db_path=data_dir / "studydrill.db",
        logs_dir=logs_dir,
        log_file=logs_dir / "studydrill.log",
        backups_dir=backups_dir,
        lock_file=data_dir / "instance_lock.json",
        seed_dir=res_root / "seeds" / "v3_academic_seed",
        migrations_dir=res_root / "backend" / "db" / "migrations",
        portable=portable,
        debug=debug,
        mutex_name=resolved_mutex,
    )
    if ensure_dirs:
        config.ensure_directories()
    return config


def build_config_from_cli(argv: Sequence[str] | None = None) -> AppConfig:
    """Parse CLI arguments and construct the active ``AppConfig``."""
    args = parse_cli_args(argv)
    return build_config(
        portable=bool(args.portable),
        debug=bool(args.debug),
        data_dir_override=args.data_dir,
    )
