"""Production-grade Windows release builder for StudyDrill v3.0.0.

Builds the React/TypeScript frontend, packages the PyWebView + SQLite WAL desktop
application into a fast-startup standalone Windows binary (zero %TEMP% extraction
overhead), embeds the multi-DPI icon and Windows version metadata, generates a
portable release ZIP + SHA256SUMS.txt, and optionally runs a live --smoke-test.

Usage:
    python scripts/build_release.py                       # Tuned PyInstaller --onedir (default)
    python scripts/build_release.py --engine nuitka       # Nuitka C++ --standalone build
    python scripts/build_release.py --smoke-test          # Build + verify compiled .exe end-to-end
    python scripts/build_release.py --skip-frontend       # Reuse existing frontend/dist
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import APP_NAME, APP_VERSION  # noqa: E402

FRONTEND_DIR = ROOT_DIR / "frontend"
FRONTEND_DIST = FRONTEND_DIR / "dist"
BUILD_WORK_DIR = ROOT_DIR / "build" / "release_work"
RELEASE_DIR = ROOT_DIR / "release"
ICON_PATH = FRONTEND_DIR / "public" / "brand" / "studydrill.ico"

# Static assets required inside the frozen bundle's resource_root
BUNDLE_DATA_DIRS: tuple[tuple[Path, str], ...] = (
    (FRONTEND_DIST, "frontend/dist"),
    (ROOT_DIR / "backend" / "db" / "migrations", "backend/db/migrations"),
    (ROOT_DIR / "backend" / "prompts", "backend/prompts"),
)
BUNDLE_DATA_FILES: tuple[tuple[Path, str], ...] = (
    (ROOT_DIR / "AI.md", "."),
    (ROOT_DIR / "LICENSE", "."),
)

# Explicit hidden imports required by PyWebView + pythonnet + bottle on Windows
PYINSTALLER_HIDDEN_IMPORTS: tuple[str, ...] = (
    "webview",
    "webview.platforms.edgechromium",
    "webview.platforms.winforms",
    "clr",
    "pythonnet",
    "bottle",
    "proxy_tools",
    "sqlite3",
    "backend",
    "backend.bridge_api",
    "backend.config",
    "backend.logging_setup",
    "backend.single_instance",
    "backend.window_manager",
)

# Unused heavy stdlib/third-party modules excluded for smaller size & faster startup
PYINSTALLER_EXCLUDES: tuple[str, ...] = (
    "tkinter",
    "_tkinter",
    "matplotlib",
    "numpy",
    "pandas",
    "scipy",
    "PIL",
    "PyQt5",
    "PyQt6",
    "PySide2",
    "PySide6",
    "wx",
    "gi",
    "gtk",
    "pytest",
    "ruff",
    "pip",
    "setuptools",
    "wheel",
    "unittest",
    "pydoc",
    "doctest",
    "xmlrpc",
    "ftplib",
    "imaplib",
    "poplib",
    "smtplib",
    "telnetlib",
    "turtle",
    "turtledemo",
)


def _run(cmd: list[str], *, cwd: Path = ROOT_DIR) -> None:
    print(f"\n>>> {' '.join(cmd)}")
    subprocess.run(cmd, cwd=str(cwd), check=True)


def _version_tuple(version: str) -> tuple[int, int, int, int]:
    parts = [int(p) for p in version.split(".") if p.isdigit()]
    while len(parts) < 4:
        parts.append(0)
    return (parts[0], parts[1], parts[2], parts[3])


def write_pyinstaller_version_file(target: Path) -> Path:
    """Generate a Windows VSVersionInfo metadata file for PyInstaller."""
    v = _version_tuple(APP_VERSION)
    content = f"""# UTF-8
VSVersionInfo(
  ffi=FixedFileInfo(
    filevers={v},
    prodvers={v},
    mask=0x3f,
    flags=0x0,
    OS=0x40004,
    fileType=0x1,
    subtype=0x0,
    date=(0, 0)
  ),
  kids=[
    StringFileInfo([
      StringTable(
        '040904B0',
        [
          StringStruct('CompanyName', 'Hmody Code'),
          StringStruct('FileDescription', '{APP_NAME} — Local-First Desktop Study Workstation'),
          StringStruct('FileVersion', '{APP_VERSION}'),
          StringStruct('InternalName', '{APP_NAME}'),
          StringStruct('LegalCopyright', 'Copyright (c) 2026 Hmody Code (MIT License)'),
          StringStruct('OriginalFilename', '{APP_NAME}.exe'),
          StringStruct('ProductName', '{APP_NAME}'),
          StringStruct('ProductVersion', '{APP_VERSION}')
        ]
      )
    ]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"""
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return target


def build_frontend() -> None:
    """Build the React/TypeScript frontend production bundle into frontend/dist."""
    npm_cmd = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm_cmd:
        raise RuntimeError("npm was not found on PATH. Install Node.js 20+ to build the frontend.")
    _run([npm_cmd, "--prefix", str(FRONTEND_DIR), "run", "build"])
    dist_index = FRONTEND_DIST / "index.html"
    if not dist_index.is_file():
        raise FileNotFoundError(f"Frontend build did not produce {dist_index}")


def build_with_pyinstaller() -> Path:
    """Build a tuned, fast-startup PyInstaller --onedir bundle (no %TEMP% extraction)."""
    version_file = write_pyinstaller_version_file(BUILD_WORK_DIR / "version_info.txt")
    dist_parent = BUILD_WORK_DIR / "pyinstaller_dist"
    work_dir = BUILD_WORK_DIR / "pyinstaller_work"

    if dist_parent.exists():
        shutil.rmtree(dist_parent)
    if work_dir.exists():
        shutil.rmtree(work_dir)

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onedir",
        "--noconsole",
        "--name",
        APP_NAME,
        "--distpath",
        str(dist_parent),
        "--workpath",
        str(work_dir),
        "--specpath",
        str(BUILD_WORK_DIR),
        "--version-file",
        str(version_file),
        "--collect-all",
        "webview",
        "--collect-all",
        "pythonnet",
        "--collect-all",
        "clr_loader",
    ]

    if ICON_PATH.is_file():
        cmd.extend(["--icon", str(ICON_PATH)])

    for hidden in PYINSTALLER_HIDDEN_IMPORTS:
        cmd.extend(["--hidden-import", hidden])

    for excluded in PYINSTALLER_EXCLUDES:
        cmd.extend(["--exclude-module", excluded])

    sep = os.pathsep
    for src_dir, dest_rel in BUNDLE_DATA_DIRS:
        if src_dir.is_dir():
            cmd.extend(["--add-data", f"{src_dir}{sep}{dest_rel}"])
    for src_file, dest_rel in BUNDLE_DATA_FILES:
        if src_file.is_file():
            cmd.extend(["--add-data", f"{src_file}{sep}{dest_rel}"])

    cmd.append(str(ROOT_DIR / "app.py"))
    _run(cmd)

    out_dir = dist_parent / APP_NAME
    exe_path = out_dir / f"{APP_NAME}.exe"
    if not exe_path.is_file():
        raise FileNotFoundError(f"Expected compiled executable not found at {exe_path}")
    return out_dir


def build_with_nuitka() -> Path:
    """Build a native C++ compiled standalone Windows distribution using Nuitka."""
    nuitka_out = BUILD_WORK_DIR / "nuitka_out"
    if nuitka_out.exists():
        shutil.rmtree(nuitka_out)
    nuitka_out.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "nuitka",
        "--standalone",
        "--assume-yes-for-downloads",
        "--windows-console-mode=disable",
        f"--output-dir={nuitka_out}",
        f"--output-filename={APP_NAME}.exe",
        "--company-name=Hmody Code",
        f"--product-name={APP_NAME}",
        f"--file-version={APP_VERSION}.0",
        f"--product-version={APP_VERSION}.0",
        f"--file-description={APP_NAME} Local-First Desktop Study Workstation",
        "--copyright=Copyright (c) 2026 Hmody Code (MIT License)",
        "--include-package=backend",
        "--include-package=webview",
        "--include-package=pythonnet",
        "--include-package=clr_loader",
        "--nofollow-import-to=pytest,ruff,tkinter,matplotlib,numpy,scipy,PIL",
    ]

    if ICON_PATH.is_file():
        cmd.append(f"--windows-icon-from-ico={ICON_PATH}")

    for src_dir, dest_rel in BUNDLE_DATA_DIRS:
        if src_dir.is_dir():
            cmd.append(f"--include-data-dir={src_dir}={dest_rel}")
    for src_file, dest_rel in BUNDLE_DATA_FILES:
        if src_file.is_file():
            dest_name = src_file.name if dest_rel == "." else f"{dest_rel}/{src_file.name}"
            cmd.append(f"--include-data-files={src_file}={dest_name}")

    cmd.append(str(ROOT_DIR / "app.py"))
    _run(cmd)

    out_dir = nuitka_out / "app.dist"
    exe_path = out_dir / f"{APP_NAME}.exe"
    if not exe_path.is_file():
        raise FileNotFoundError(f"Expected Nuitka executable not found at {exe_path}")
    return out_dir


def stage_release_artifacts(bundle_dir: Path) -> tuple[Path, Path, Path]:
    """Copy bundle to release/StudyDrill, pack portable ZIP, and compute SHA256SUMS.txt."""
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    staged_dir = RELEASE_DIR / APP_NAME
    if staged_dir.exists():
        shutil.rmtree(staged_dir)
    shutil.copytree(bundle_dir, staged_dir)

    zip_name = f"{APP_NAME}-v{APP_VERSION}-win64.zip"
    zip_path = RELEASE_DIR / zip_name
    if zip_path.exists():
        zip_path.unlink()

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file_path in sorted(staged_dir.rglob("*")):
            if file_path.is_file():
                arcname = Path(APP_NAME) / file_path.relative_to(staged_dir)
                zf.write(file_path, arcname.as_posix())

    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    checksum_path = RELEASE_DIR / "SHA256SUMS.txt"
    checksum_path.write_text(f"{digest}  {zip_name}\n", encoding="utf-8")

    return staged_dir, zip_path, checksum_path


def run_exe_smoke_test(exe_path: Path, *, gui: bool = False) -> None:
    """Verify the packaged .exe end-to-end inside an isolated temp data directory."""
    flag = "--smoke-test" if gui else "--self-check"
    with tempfile.TemporaryDirectory(prefix="studydrill_exe_smoke_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        print(f"\n>>> Smoke testing {exe_path} ({flag}) with isolated data dir {tmp_path} ...")
        result = subprocess.run(
            [str(exe_path), flag, "--data-dir", str(tmp_path)],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        if result.stdout.strip():
            print("Smoke stdout:", result.stdout.strip())
        if result.stderr.strip():
            print("Smoke stderr:", result.stderr.strip())
        report_file = tmp_path / "self_check_report.json"
        if not gui and report_file.is_file():
            print("Self-check report:", report_file.read_text(encoding="utf-8").strip())
        if result.returncode != 0:
            raise RuntimeError(
                f"Packaged .exe smoke test ({flag}) failed with exit code {result.returncode}"
            )

        db_file = tmp_path / "studydrill.db"
        if not db_file.is_file() or db_file.stat().st_size == 0:
            raise RuntimeError(f"Packaged .exe did not initialize SQLite database at {db_file}")
        print(
            f"Smoke test PASSED ({flag}) — SQLite initialized cleanly ({db_file.stat().st_size:,} bytes)."
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=f"Build {APP_NAME} v{APP_VERSION} Windows release.")
    parser.add_argument(
        "--engine",
        choices=("pyinstaller", "nuitka"),
        default="pyinstaller",
        help="Packaging backend: tuned PyInstaller --onedir (default) or Nuitka --standalone.",
    )
    parser.add_argument(
        "--skip-frontend",
        action="store_true",
        help="Skip `npm --prefix frontend run build` and reuse existing frontend/dist.",
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Run headless --self-check on the compiled StudyDrill.exe in a temp data directory.",
    )
    parser.add_argument(
        "--gui-smoke-test",
        action="store_true",
        help="Also run interactive WebView2 --smoke-test (requires an unlocked interactive Windows desktop).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    print(f"=== {APP_NAME} v{APP_VERSION} Windows Release Builder (engine={args.engine}) ===")

    if not args.skip_frontend:
        build_frontend()
    elif not (FRONTEND_DIST / "index.html").is_file():
        raise FileNotFoundError("frontend/dist/index.html missing; run without --skip-frontend.")

    bundle_dir = build_with_nuitka() if args.engine == "nuitka" else build_with_pyinstaller()
    staged_dir, zip_path, checksum_path = stage_release_artifacts(bundle_dir)
    exe_path = staged_dir / f"{APP_NAME}.exe"

    if args.smoke_test:
        run_exe_smoke_test(exe_path, gui=False)
    if args.gui_smoke_test:
        run_exe_smoke_test(exe_path, gui=True)

    zip_mb = zip_path.stat().st_size / (1024 * 1024)
    print("\n=== Release Build Complete ===")
    print(f"Executable : {exe_path}")
    print(f"Archive    : {zip_path} ({zip_mb:.2f} MB)")
    print(f"Checksums  : {checksum_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
