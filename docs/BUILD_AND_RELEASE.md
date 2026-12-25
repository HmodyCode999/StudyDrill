# StudyDrill v3.1: Windows Build & Release Engineering Guide

> **Navigation:** [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · [SDTF v1 Specification](./SDTF_SPECIFICATION.md) · [User Guide](./USER_GUIDE.md) · **Build & Release**

---

## 1. Packaging Strategy: Single-File Standalone `StudyDrill.exe`

StudyDrill's release pipeline ([`scripts/build_release.py`](../scripts/build_release.py)) ships a **single standalone Windows executable** (`release/StudyDrill.exe`) alongside a verified `release/SHA256SUMS.txt` checksum file so users can download and run the app directly with zero installer or archive extraction:

- **Default Engine & Mode (`--engine pyinstaller --mode onefile`):** Packages the Python runtime, PyWebView/WebView2 bindings, SQLite migrations, and bundled `frontend/dist/` into a single `release/StudyDrill.exe` via PyInstaller `--onefile --noconsole`. Embeds the multi-DPI application icon (`studydrill.ico`) and Windows `VSVersionInfo` binary metadata, registers explicit hidden imports (`webview`, `pythonnet`, `clr_loader`, `bottle`, `sqlite3`, etc.), and aggressively excludes unused heavy modules (`tkinter`, `matplotlib`, `numpy`, `pandas`, `scipy`, `PIL`, `PyQt*`, `pytest`, etc.) to keep the binary compact and startup crisp.
- **Optional Folder & Nuitka Modes (`--mode onedir`, `--mode all`, `--engine nuitka --mode onedir`):** When zero-extraction startup is preferred over a single file, `--mode onedir` outputs `release/StudyDrill/StudyDrill.exe` + `_internal/` plus a portable `release/StudyDrill-v3.1.0-win64.zip`. `--engine nuitka --mode onedir` compiles Python modules to native C/C++ via Nuitka `--standalone` with `--windows-console-mode=disable` and the same bundled data directories.

---

## 2. Prerequisites

| Tool | Minimum Version | Purpose |
|---|---|---|
| **Windows 10 / 11 (x64)** | 1903+ | Target desktop platform |
| **Python** | 3.12+ (tested on 3.13) | Backend runtime + packager |
| **Node.js & npm** | Node 20+ | React/TypeScript production bundle (`tsc --noEmit && vite build`) |
| **Microsoft Edge WebView2 Runtime** | Evergreen (pre-installed on Win 11) | Native Chromium rendering surface for PyWebView |
| **PyInstaller** *(default)* | 6.x | `pip install pyinstaller` |
| **Nuitka + C Compiler** *(optional)* | 2.x + MinGW64 / MSVC | `pip install nuitka` (only required for `--engine nuitka --mode onedir`) |

---

## 3. One-Command Release Build

From the repository root:

```powershell
# Recommended: Full frontend build + single-file StudyDrill.exe + SHA256SUMS.txt + headless self-check
python scripts/build_release.py --smoke-test

# Default build via npm workspace script (runs `python scripts/build_release.py`):
npm run release:build
```

### All CLI Flags for `scripts/build_release.py`

| Flag | Default | Description |
|---|---|---|
| `--engine pyinstaller` | **Default** | Packaging backend: tuned PyInstaller (supports `onefile`, `onedir`, `all`). |
| `--engine nuitka` | — | Compiles a Nuitka `--standalone` C++ bundle in `release/StudyDrill/` + `.zip` (requires `--mode onedir`). |
| `--mode onefile` | **Default** | Produces a single standalone `release/StudyDrill.exe` and removes any stale `release/StudyDrill/` directory. |
| `--mode onedir` | — | Produces `release/StudyDrill/StudyDrill.exe` + `_internal/` and packs `release/StudyDrill-v3.1.0-win64.zip`. |
| `--mode all` | — | Builds both `onedir` (with `.zip`) and `onefile` (`release/StudyDrill.exe`) and checksums both. |
| `--skip-frontend` | `False` | Skips `npm --prefix frontend run build` and reuses an existing `frontend/dist/`. |
| `--smoke-test` | `False` | Runs the headless `StudyDrill.exe --self-check --data-dir <isolated_temp>` check after packaging to verify bundled assets, SQLite WAL initialization, and clean shutdown. |
| `--gui-smoke-test` | `False` | Also runs interactive WebView2 `StudyDrill.exe --smoke-test --data-dir <isolated_temp>` (requires an unlocked interactive Windows desktop). |

---

## 4. Bundled Assets & Runtime Path Resolution

StudyDrill strictly separates **read-only bundled application resources** from **writable user data** so the application works identically whether placed in `C:\Program Files\StudyDrill`, run from `Downloads`, or launched in `--portable` mode from a USB drive.

### 4.1 Read-Only Resource Root (`AppConfig.resource_root`)

Resolved by [`get_resource_root()`](../backend/config.py) in [`backend/config.py`](../backend/config.py):

1. **PyInstaller Frozen Mode (`sys.frozen` + `sys._MEIPASS`):** Points to `Path(sys._MEIPASS)` — the temporary runtime extraction directory in default `--onefile` mode (or the `_internal/` directory next to `StudyDrill.exe` in optional `--onedir` mode).
2. **Nuitka Frozen Mode (`__compiled__` or `sys.frozen` without `_MEIPASS`):** Points to `Path(sys.executable).resolve().parent`.
3. **Development Mode:** Points to the repository root (`c:\...\StudyDrill`).

The build script bundles these exact read-only assets into `resource_root`:

| Source in Repo | Destination in Bundle | Consumed By |
|---|---|---|
| `frontend/dist/` | `frontend/dist/` | `app.py` (PyWebView entry HTML + JS/CSS + `studydrill.ico` & `sdtf-file.ico`) |
| `backend/db/migrations/` | `backend/db/migrations/` | `backend/db/migrator.py` |
| `backend/prompts/` | `backend/prompts/` | `backend/services/prompt_builder.py` (`sdtf_guide.md`) |
| `AI.md` | `AI.md` | `backend/bridge_api.py` (`get_app_help_doc()`) |
| `LICENSE` | `LICENSE` | Open-source license attribution |

### 4.2 Writable User Data Root (`AppConfig.data_dir`)

**Never writes inside the executable directory unless `--portable` is explicitly passed:**

| Launch Mode | Writable Data Directory | Contents |
|---|---|---|
| **Standard Windows Launch** | `%LOCALAPPDATA%\StudyDrill\` | `studydrill.db` (+ `-wal`/`-shm`), `backups/`, `logs/`, `icons/`, `webview_storage/` |
| **Portable Mode (`StudyDrill.exe --portable`)** | `<exe_dir>\portable_data\` | Self-contained DB, backups, logs, icons, and WebView storage |
| **Custom Override (`--data-dir <path>` or `STUDYDRILL_DATA_DIR`)** | `<path>` | Used by `--self-check`, `--smoke-test`, and automated tests |

---

## 5. Edge WebView2 Pre-Flight Check & Shutdown Lifecycle

### 5.1 Missing WebView2 Runtime Handling

Before invoking `webview.start()`, [`app.py`](../app.py) runs [`is_webview2_runtime_available()`](../app.py), which checks both 64-bit and 32-bit Windows Registry keys (`HKLM` and `HKCU`) for the official Evergreen WebView2 Runtime client GUID `{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` (as well as Edge Stable/Beta/Dev fallbacks).

If the runtime is absent on a stripped Windows installation, StudyDrill displays a native Win32 `MessageBoxW` dialog explaining the requirement and providing the official Microsoft download link (`https://developer.microsoft.com/microsoft-edge/webview2/`) instead of crashing silently with an unhandled CLR exception.

### 5.2 Clean SQLite WAL Shutdown

On window close, [`app.py`](../app.py) executes its registered cleanup callback:

1. Releases the Windows single-instance named mutex (`SingleInstanceGuard.release()`).
2. Calls `DatabaseManager.close()`, which runs `PRAGMA wal_checkpoint(TRUNCATE)` before closing the SQLite connection, flushing every uncommitted WAL frame into `studydrill.db` so backups or portable folder copies never lose recent progress.

---

## 6. Release Outputs & Checksum Verification

After `python scripts/build_release.py --smoke-test` completes (default `--mode onefile`), `release/` contains:

```text
release/
├── StudyDrill.exe                    # Single standalone Windows executable (zero console)
└── SHA256SUMS.txt                    # Cryptographic integrity hash for StudyDrill.exe
```

> **Note:** Optional `--mode onedir`, `--mode all`, or `--engine nuitka --mode onedir` builds additionally stage `release/StudyDrill/` (`StudyDrill.exe` + `_internal/`) and `release/StudyDrill-v3.1.0-win64.zip`.

Users or CI pipelines can verify the downloaded executable in PowerShell:

```powershell
Get-FileHash .\StudyDrill.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

---

## 7. Pre-Release Verification & GitHub Publishing Checklist

Run every check before tagging a release on GitHub (`https://github.com/HmodyCode999/StudyDrill/releases`):

1. **Backend Lint & Tests:**
   ```powershell
   ruff check .
   pytest tests/backend
   ```
2. **Frontend Typecheck, Build & Tests:**
   ```powershell
   npm --prefix frontend run build
   npm --prefix frontend test
   ```
3. **End-to-End Packaged Binary Smoke Test:**
   ```powershell
   python scripts/build_release.py --smoke-test
   ```
4. **Git Hygiene Check:**
   - Run `git status` and confirm `release/`, `build/`, `*.db`, `*.sdbackup`, and `*.log` are strictly untracked/ignored.
5. **Version & Changelog Alignment:**
   - Verify `APP_VERSION` in [`backend/config.py`](../backend/config.py), `version` in [`package.json`](../package.json) and [`frontend/package.json`](../frontend/package.json), [`CHANGELOG.md`](../CHANGELOG.md), and [`AI.md`](../AI.md) all match.
6. **Publish GitHub Release:**
   - Create tag `v3.1.0` on `main` and upload `release/StudyDrill.exe` + `release/SHA256SUMS.txt`.

---

> **Navigation:** [Previous: User Guide](./USER_GUIDE.md) · [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · [SDTF v1 Specification](./SDTF_SPECIFICATION.md)
