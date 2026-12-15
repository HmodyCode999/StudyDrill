"""Silent Windows desktop launcher for StudyDrill v3.0 (pythonw.exe, no console window)."""

from __future__ import annotations

import ctypes
import os
import sys
import traceback
from collections.abc import Sequence
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent


def _show_native_error(title: str, message: str) -> None:
    """Display a native Win32 error dialog when launched without a console."""
    if sys.platform != "win32":
        return
    try:
        mb_ok = 0x00000000
        mb_icon_error = 0x00000010
        ctypes.windll.user32.MessageBoxW(None, message, title, mb_ok | mb_icon_error)
    except Exception:
        pass


def launch(argv: Sequence[str] | None = None, *, show_dialog_on_error: bool = True) -> int:
    """Bootstrap path/CWD and start the StudyDrill v3.0 desktop workstation."""
    root_str = str(ROOT_DIR)
    if root_str not in sys.path:
        sys.path.insert(0, root_str)
    os.chdir(ROOT_DIR)

    try:
        import app

        return int(app.main(argv))
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 0
    except Exception as exc:
        tb = traceback.format_exc()
        if show_dialog_on_error:
            _show_native_error(
                "StudyDrill",
                f"StudyDrill could not start:\n\n{exc}\n\nCheck logs in %LOCALAPPDATA%\\StudyDrill\\logs.",
            )
        elif sys.stderr is not None:
            sys.stderr.write(tb)
        return 1


if __name__ == "__main__":
    raise SystemExit(launch())
