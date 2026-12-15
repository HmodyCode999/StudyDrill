# Contributing to StudyDrill

Thank you for considering contributing to **StudyDrill**! Every bug report, documentation improvement, test case, and pull request helps make local-first active-recall studying better for students everywhere.

## Development Setup

### Prerequisites
- **Python 3.12+** (tested on Python 3.13)
- **Node.js 20+** and **npm 10+**
- **Windows 10/11** with **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11)

### Clone & Install
```bash
git clone https://github.com/HmodyCode999/StudyDrill.git
cd StudyDrill

# Python backend environment
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"

# React/TypeScript frontend
npm --prefix frontend install
```

### Running Locally
- **Dev mode (live Vite HMR + PyWebView desktop host):**
  ```bash
  npm --prefix frontend run dev
  # In a second terminal:
  python app.py --dev
  ```
- **Production-bundled desktop launch:**
  ```bash
  npm --prefix frontend run build
  python app.py
  ```

## Architectural & Code Quality Rules

StudyDrill enforces strict architectural boundaries that are verified automatically by tests:

1. **Zero Hardcoded Arabic in `frontend/src/**/*.{ts,tsx}`:**
   - All UI strings must live in `lan/ar/*.json` and `lan/en/*.json` with **100% key and interpolation-placeholder parity**.
2. **Strict UI <-> Engine Decoupling:**
   - `frontend/src/components/` and `frontend/src/views/` must **never** import `bridgeClient` or `nativeFileIO` directly—always go through `frontend/src/services/` or Zustand stores.
   - `useCatalogStore` and `useSessionStore` must stay strictly decoupled from `useUIStore`.
3. **Pure-English Internal AI Spec:**
   - `backend/prompts/sdtf_guide.md` and root `AI.md` must remain pure English (no hardcoded Arabic characters).
4. **Python Code Style:**
   - Format and lint with **Ruff** (`ruff check .`).
   - All SQLite mutations must run inside `DatabaseManager.transaction()` with parameterized queries.
5. **TypeScript & React:**
   - Must pass `npm --prefix frontend run typecheck` (`tsc --noEmit`) with zero errors.
   - Preserve RTL/LTR BiDi isolation (`BidiText`, `detectDir`) for mixed Arabic/English study content.

## Verification Checklist Before Opening a PR

Run all checks locally and make sure everything passes:

```bash
# Backend lint & test suite
ruff check .
pytest tests/backend

# Frontend typecheck, production build & test suite
npm --prefix frontend run build
npm --prefix frontend test
```

## Pull Request Workflow

1. Fork the repository and create a descriptive branch (`feat/short-name`, `fix/short-name`, or `docs/short-name`).
2. Keep changes focused and atomic; include unit or integration tests for new behavior or bug fixes.
3. Use clear, semantic commit messages (e.g., `feat(drill): ...`, `fix(bidi): ...`, `docs(guide): ...`).
4. Open a Pull Request filling out the PR template with what changed and how you verified it.

## Reporting Bugs & Requesting Features

Please use the GitHub Issue templates under `.github/ISSUE_TEMPLATE/` and include:
- StudyDrill version (`v3.0.0`), OS version, and steps to reproduce.
- Relevant log excerpts from `%LOCALAPPDATA%\StudyDrill\logs\studydrill.log` (excluding any personal data).
