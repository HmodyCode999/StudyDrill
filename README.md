<div align="center">
  <img src="frontend/public/brand/studydrill-logo.png" alt="StudyDrill Logo" width="128" />

  <h1>StudyDrill</h1>

  <p><em>“We Light the Way”</em></p>

  <p>
    <strong>Offline Desktop Study Workstation for Active Recall, AI-Assisted Question Banks &amp; Timed Mock Exams</strong>
  </p>

  <p>
    <a href="https://github.com/HmodyCode999/StudyDrill/releases">
      <img src="https://img.shields.io/badge/version-v3.1.0-10B981?style=flat-square" alt="Version v3.1.0" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-047857?style=flat-square" alt="MIT License" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0EA5E9?style=flat-square" alt="Platform Windows" />
    <img src="https://img.shields.io/badge/offline--first-100%25%20Local-059669?style=flat-square" alt="100% Local Offline-First" />
  </p>

  <p>
    <a href="#getting-started">Download &amp; Quick Start</a> &bull;
    <a href="#features">Features</a> &bull;
    <a href="#sdtf-v1-format">SDTF Format</a> &bull;
    <a href="#architecture">Architecture</a> &bull;
    <a href="#project-structure">Project Structure</a> &bull;
    <a href="#building-the-windows-exe">Building .exe</a> &bull;
    <a href="#documentation">Docs</a>
  </p>
</div>

---

## Overview

**StudyDrill** is a local-first, offline desktop study workstation for Windows. It turns lecture PDFs, slides, and notes into interactive active-recall drills, Markdown study guides, and timed mock exams without accounts, subscriptions, or paid API keys.

### Core Principles

1. **Bring Your Own AI (Zero API Lock-In):** Generate a context-aware prompt in one click, paste it into ChatGPT, Gemini, Claude, or any LLM alongside your lecture slides, and paste the returned `SDTF v1` plain text back into StudyDrill.
2. **Honest Mastery Tracking:** A 4-state model (`New` &rarr; `Learning` &rarr; `Mastered` / `Weak`) requires **two consecutive confident correct answers** (`streak >= 2`) before a question counts toward Mastery %. Toggling **Not Sure (`U`)** keeps lucky guesses in `Learning`.
3. **Bilingual & Mixed-Script Ready:** Designed for courses where questions are in English and explanations are in Arabic (or any custom language pair), with instant Arabic (RTL) / English (LTR) UI switching, `Dark` / `Light` / `Paper` themes, and BiDi-safe rendering.
4. **Local SQLite WAL & Data Safety:** Everything lives in a local SQLite WAL database (`%LOCALAPPDATA%\StudyDrill\studydrill.db`, or `./portable_data/` in `--portable` mode) with automatic pre-operation snapshots and portable `.sdbackup` exports.

---

## Getting Started

### Option 1: Download for Windows (Recommended for Users)

1. Download **`StudyDrill.exe`** (and optionally `SHA256SUMS.txt`) from **[GitHub Releases](https://github.com/HmodyCode999/StudyDrill/releases)**.
2. Run **`StudyDrill.exe`** directly (single standalone executable, no installer or extraction required).
3. *(Optional)* Run `StudyDrill.exe --portable` to keep your database, snapshots, and logs inside `portable_data\` beside the executable.

> **Requirements:** Windows 10 / 11 (x64) with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11; [download here](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if missing).

### Option 2: Run from Source (Developers)

**Prerequisites:** Python 3.12+, Node.js 20+, npm 10+, and Windows 10/11 with WebView2.

```bash
git clone https://github.com/HmodyCode999/StudyDrill.git
cd StudyDrill

# Python backend
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"

# React/TypeScript frontend
npm --prefix frontend install
```

**Development mode (live Vite HMR + PyWebView):**
```bash
# Terminal 1
npm --prefix frontend run dev

# Terminal 2
python app.py --dev
```

**Production mode (bundled offline assets):**
```bash
npm --prefix frontend run build
python app.py
# Or launch silently without a console window:
pythonw StudyDrill.pyw
```

**Tests & Linters:**
```bash
ruff check .
pytest tests/backend
npm --prefix frontend run build
npm --prefix frontend test
```

---

## Features

### 1. Native `.sdtf` Files & External Workspace
- **Windows File Association:** Automatically registers `.sdtf` (*StudyDrill Text Format*) with a custom icon and relocation-aware path syncing. Double-click any `.sdtf` file to open it directly in StudyDrill.
- **Read-Only `.txt` / `.md` Preview:** Appears in Windows **Open with** for `.txt` and `.md` without changing your default editor. Inspect, save as `.sdtf`, or import into your library without modifying the original file.
- **File Safety Guards:** Manual `Ctrl+S` saving for external files, `mtime` external-edit conflict detection, a 2 MB safety cap, and unsaved-changes prompts on navigation and window close.

### 2. SDTF Editor, Quick Editor & Organize Studio
- **Code & Visual Direct Editing:** Syntax highlighting across `Dark`, `Light`, and `Paper` themes, exact `Line:Col` diagnostics in Arabic and English, a collapsible Problems drawer, line-synced scrolling, and interactive card editing (answers hidden by default; edited cards highlighted).
- **Two-Editor Workflow:** **Quick Editor** for fast chapter creation (with configurable AI prompt languages and question distributions) and **Organize Content (Main Studio)** for full library management, drag-and-drop chapter moves across subjects (100% progress preserved), safe auto-save, and global Flagged Review alerts.
- **Progress-Preserving Smart Sync (`[@id: ...]`):** Export any chapter to `.sdtf`, edit or audit it with AI, preview the dry-run diff, and sync updates in place while keeping your mastery history intact.

### 3. Active Drill Engine & 5-Stage Streaks
- **6 Question Types:** `MCQ`, `Multi-Select`, `True/False`, `Short Answer` (synonym-tolerant), `Ordering`, and `Flashcards`, with per-option feedback (`a:`–`h:`) explaining why each distractor fails.
- **Smarter Practice:** Stable per-session option shuffling (`MCQ`, `Multi-Select`, `Ordering`), adaptive streak-decay weighting so mastered questions surface less often in subset drills, and automatic session resume.
- **5-Stage Streak Flames & Audio:** Escalating vector flame tiers (`3+`, `5+`, `10+`, `15+`, `20+`) with procedural Web Audio cues.
- **Layout-Independent Keyboard Shortcuts:** Works identically on both Arabic and English Windows keyboards (`1–4`, `U`, `H`, `B`, `G`, `Enter/Space`, `←/→`, `Ctrl+K`, `Ctrl+S`).

### 4. Rich Study Guides & Chapter Workspace
- **3-Tab Chapter View:** Cleanly split into **Drill** (with Topic Primers), **Study Guide & Terms**, and **Question Bank** (with Flagged alerts and pinned Starred questions).
- **LaTeX & Mermaid Support:** Paste Markdown explanations from ChatGPT, Gemini, or Claude with KaTeX math rendering, toggleable Mermaid diagrams, tables, callouts, and automatic cleanup of pasted AI artifacts.
- **Confused Terms Radar:** Surfaces look-alike concept pairs from missed questions.

### 5. Persistent Streaks, 24h+ Retention & Mock Exams
- **Delete-Proof Analytics:** Daily Streaks (5+ answers/day) and **Long-Term Retention (24h+ recall)** are stored in an append-only activity log so they survive chapter or topic deletions.
- **Flame Vault:** Banks your highest finishing flame per chapter (`10+`, `15+`, `20+`) with anti-farming rules.
- **Weighted Mock Exam Simulator:** Multi-chapter timed exams with normalized **Chapter Share (`%`)** sliders, filterable Question Navigator, per-topic breakdown, and one-click **Drill Exam Mistakes**.

---

## SDTF v1 Format

**SDTF v1** (*StudyDrill Text Format*) replaces verbose JSON with clean plain text, cutting LLM token usage by ~55–65% while staying easy to read and edit by hand:

```text
### Topic: Network Layer & Routing | net-routing
Summary: Routes packets across distinct networks using logical IP addressing.
Point: Router | Network Layer Device | Forwards IP packets between networks using routing tables | Operates at OSI Layer 3
Compare: Switch vs Router | Switches forward Layer 2 frames inside a LAN; routers forward Layer 3 IP packets across networks

Which OSI layer is responsible for logical addressing and routing packets between networks?
A: Data Link Layer
a: Incorrect; Layer 2 uses MAC addresses for local-network framing.
*B: Network Layer
b: Layer 3 handles logical IP addressing and inter-network routing.
C: Transport Layer
c: Incorrect; Layer 4 manages end-to-end delivery and TCP/UDP ports.
D: Session Layer
d: Incorrect; Layer 5 manages session establishment and teardown.
Ref: Lecture 2 - Slide 10
Tags: Network Layer, Data Link Layer
```

See **[docs/SDTF_SPECIFICATION.md](./docs/SDTF_SPECIFICATION.md)** for the full grammar, all 6 question types, `[@id: ...]` Smart Sync rules, and linter codes.

---

## Architecture

StudyDrill runs as a single native Windows desktop process:

- **Python Host (`app.py` + `backend/`):** PyWebView (Edge WebView2), single-instance Win32 Mutex & IPC file handoff, HKCU `.sdtf` file association, DWM dark titlebar syncing, and a thread-safe SQLite WAL database with deterministic `wal_checkpoint(TRUNCATE)` on shutdown.
- **React 19 UI (`frontend/`):** TypeScript, Tailwind CSS v4, and Zustand stores communicating with Python through a typed RPC bridge (`window.pywebview.api`).

See **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** for diagrams, RPC contracts, and the SQLite schema.

---

## Project Structure

```text
StudyDrill/
├── app.py                  # Desktop entrypoint (CLI, single-instance guard, WebView2 check)
├── StudyDrill.pyw          # Silent Windows launcher (no console window)
├── AI.md                   # User-facing app map for external AI assistants
├── backend/                # Python desktop engine
│   ├── db/                 # SQLite WAL connection manager & SQL migrations
│   ├── parser/             # SDTF v1 parser, linter & bidirectional serializer
│   ├── repositories/       # Data-access layer (catalog, questions, progress, mock, backup)
│   ├── services/           # AI prompt builder, Smart Sync & structural operations
│   └── ...                 # Bridge API, Windows file association, window & IPC managers
├── frontend/               # React 19 + TypeScript + Tailwind CSS v4 + Zustand
│   ├── public/brand/       # App logos and multi-DPI icons
│   └── src/                # Views, components, engine, services, stores, styles & types
├── lan/                    # Modular Arabic (RTL) and English (LTR) i18n dictionaries
├── scripts/                # Windows release builder (build_release.py)
├── docs/                   # Architecture, SDTF spec, User Guide & Build Guide
└── tests/                  # Pytest (backend), Vitest (frontend) & shared golden fixtures
```

---

## Building the Windows `.exe`

StudyDrill includes an automated Windows release script ([`scripts/build_release.py`](./scripts/build_release.py)) that outputs a single standalone `release/StudyDrill.exe` and `release/SHA256SUMS.txt` by default:

```bash
# Build frontend + single-file release/StudyDrill.exe + release/SHA256SUMS.txt
python scripts/build_release.py

# Build and run the automated headless --self-check against release/StudyDrill.exe
python scripts/build_release.py --smoke-test

# Optional: build a folder bundle (--onedir) or Nuitka --standalone build
python scripts/build_release.py --mode onedir
python scripts/build_release.py --engine nuitka --mode onedir
```

See **[docs/BUILD_AND_RELEASE.md](./docs/BUILD_AND_RELEASE.md)** for packaging details, WebView2 checks, and the release checklist.

---

## Documentation

| Document | Description |
| :--- | :--- |
| **[Architecture Guide](./docs/ARCHITECTURE.md)** | System diagram, Python&harr;JS Bridge API, SQLite WAL schema, and lifecycle. |
| **[SDTF v1 Specification](./docs/SDTF_SPECIFICATION.md)** | Complete grammar, 6 question types, `[@id: ...]` Smart Sync, and linter codes. |
| **[User Guide](./docs/USER_GUIDE.md)** | Screen-by-screen manual, mastery formula, mock exam weighting, and backups. |
| **[Build & Release Guide](./docs/BUILD_AND_RELEASE.md)** | Windows packaging pipeline, PyInstaller/Nuitka flags, and release checklist. |
| **[AI Assistant Reference](./AI.md)** | Compact app map copied from Help & Guide for external AI assistants. |
| **[Contributing](./CONTRIBUTING.md)** | Dev setup, architectural rules, and PR verification checklist. |
| **[Changelog](./CHANGELOG.md)** | Versioned release history. |

---

## Author & License

- **Author:** **[Hmody Code](https://hmody.pages.dev/)**
- **Repository:** [github.com/HmodyCode999/StudyDrill](https://github.com/HmodyCode999/StudyDrill)
- **Releases:** [github.com/HmodyCode999/StudyDrill/releases](https://github.com/HmodyCode999/StudyDrill/releases)
- **License:** Distributed under the **MIT License**. See [`LICENSE`](./LICENSE).
