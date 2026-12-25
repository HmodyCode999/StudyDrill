<div align="center">
  <img src="frontend/public/brand/studydrill-logo.png" alt="StudyDrill Logo" width="128" />

  <h1>StudyDrill</h1>

  <p><em>“We Light the Way”</em></p>

  <p>
    <strong>Desktop Academic Workstation for Active Recall, AI-Assisted Question Banks &amp; Timed Mock Exams</strong>
  </p>

  <p>
    <a href="https://github.com/HmodyCode999/StudyDrill/releases">
      <img src="https://img.shields.io/badge/version-v3.1.0-10B981?style=flat-square" alt="Version v3.1.0" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-047857?style=flat-square" alt="MIT License" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0EA5E9?style=flat-square" alt="Platform Windows" />
    <img src="https://img.shields.io/badge/stack-Python%20%E2%80%A2%20PyWebView%20%E2%80%A2%20SQLite%20WAL%20%E2%80%A2%20React%2019%20%E2%80%A2%20TypeScript-1E293B?style=flat-square" alt="Tech Stack" />
    <img src="https://img.shields.io/badge/offline--first-100%25%20Local-059669?style=flat-square" alt="100% Local Offline-First" />
  </p>

  <p>
    <a href="#overview--philosophy">Overview</a> &bull;
    <a href="#features">Features</a> &bull;
    <a href="#repository-file-map">File Map</a> &bull;
    <a href="#getting-started">Quick Start</a> &bull;
    <a href="#architecture">Architecture</a> &bull;
    <a href="#sdtf-v1-format">SDTF Format</a> &bull;
    <a href="#building-the-windows-exe">Building .exe</a> &bull;
    <a href="#documentation-index">Docs</a>
  </p>
</div>

---

## Overview & Philosophy

**StudyDrill** is a **100% local-first, offline-capable desktop study workstation** designed for university students and self-learners who want to convert dense lecture PDFs, slides, and textbook notes into structured, exam-grade active recall drills—without cloud lock-in, subscriptions, or paid API keys.

### Core Design Principles

1. **Zero Cloud or API Lock-In (Bring Your Own AI):**
   StudyDrill never forces you to pay for an embedded AI API key. Instead, its **Context-Aware AI Bridge** generates a clean, database-aware prompt tailored to your exact subject, chapter, and language preferences. You copy it in one click, paste it into **ChatGPT, Gemini, Claude, or any LLM** alongside your lecture slides, and paste the resulting **`SDTF v1`** plain-text block right back into StudyDrill.
2. **Honest Mastery Tracking (Anti-Guessing Guard):**
   Answering a multiple-choice question right once by luck does not mean you know it. StudyDrill enforces a strict 4-state mastery model (`New` &rarr; `Learning` &rarr; `Mastered` / `Weak`): a question only counts toward **Mastery %** after **two consecutive confident correct answers** (`streak >= 2`). Toggling **"Not Sure"** (`U`) records a lucky guess as `Learning` instead of inflating your mastery score.
3. **Diagnostic Per-Option Learning & Confused Terms Radar:**
   Every objective question supports per-option feedback (`a:`, `b:`, `c:`, `d:`) explaining *why* the right answer holds and *why* each distractor is a trap. Commonly confused term pairs (`Tags: RPO, RTO`) feed directly into the chapter's **Confused Terms Radar**.
4. **First-Class Bilingual & Mixed-Script Typography:**
   Built from the ground up for courses where exam questions are in **English** while explanations and study notes are in **Arabic** (or any custom language pair). StudyDrill provides instant **Arabic (RTL) / English (LTR)** UI switching, `Dark` / `Light` / `Paper` reading themes, and prose-aware BiDi isolation (`BidiText` + `detectDir`) so mixed Arabic/English sentences never scramble punctuation or flip option badges.
5. **Local SQLite WAL Durability & Zero-Data-Loss Safety:**
   All subjects, chapters, questions, study guides, mastery history, and mock exams live in a hardened local **SQLite WAL** database (`%LOCALAPPDATA%\StudyDrill\studydrill.db`, or `./portable_data/` in `--portable` mode). Destructive or structural operations (Split, Merge, Purge) automatically create safety snapshots beforehand, and your entire database exports to a single portable `.sdbackup` file.

---

## Features

### 1. Content Studio & Context-Aware AI Bridge (`SDTF v1`)
- **Fastest Course Creation Flow:** Create a subject card from the Library (`+ New Subject`), open **Content Studio** (`New Chapter`), pick your **Question Language (`Q:`)** and **Explanation Language (`Exp:`)**, click **`Copy AI Prompt`**, attach your lecture PDF/slides in your preferred AI, and paste the output back.
- **Mandatory Source Material Gate:** Generated prompts strictly instruct AI assistants to stop and request your lecture material rather than hallucinating fake chapters or slide references, and to organize content organically into cohesive topics (avoiding micro-fragmentation) with comprehensive multi-angle coverage.
- **Split-Screen Editor & Live Interactive Preview:** Monospace `SDTF v1` editor with drag-and-drop `.sdtf`/`.txt` support, real-time syntax linting (exact line numbers, duplicate detection, `ANSWER_LENGTH_BIAS` checks), synchronized scrolling, and an interactive preview where **answers are hidden by default** so you can test questions like a student before saving.
- **Progress-Preserving Smart Sync (`[@id: ...]`):** Export any chapter's raw `SDTF v1` source with persistent `[@id: ...]` fingerprints, edit or audit it with AI, preview the dry-run diff, and sync updates in place while preserving **100% of your mastery history**.

### 2. Active Drill Engine (`SessionView`)
- **6 Interactive Question Types:**
  - **Multiple Choice (`MCQ`)** — single correct answer with per-option feedback (`a:/b:/c:/d:`).
  - **Multi-Select (`Multi`)** — multiple correct options with per-option feedback.
  - **True / False (`T/F`)** — binary verification with reasoning for both `a:` and `b:`.
  - **Short Answer (`Short`)** — synonym-tolerant grading (`Ans: RPO | Recovery Point Objective`) with whitespace/code normalization and manual override.
  - **Ordering (`Order`)** — step-sequence assembly (auto-shuffled during practice).
  - **Flashcards (`Flash`)** — structured multi-bullet recall cards with self-grading.
- **Smart Queue Modes:** **Smart Drill** (prioritizes Weak &rarr; Learning &rarr; New &rarr; Mastered), **Weak Only**, and **Pre-Exam Cram**, with automatic missed-question reinjection and auto-save after every answer.
- **Tactile Feedback & Audio:** 5-stage escalating streak flame (`5`, `10`, `15`, `20+`) with filled-vector counter-rotating motion, procedural Web Audio API fire-ignition synthesis (whoosh + hearth roar + ember crackles), streak-break shatter cue, and attention-guiding per-option explanation highlights.
- **Full Keyboard Workflow (Arabic & English Layouts):** `1–4` (select option, including `1`/`2` for True/False and Flashcards), `U` (Not Sure), `H` (Hint), `B` (Star), `G` (Flag), `Enter` / `Space` (Next / Reveal), `←` / `→` (Mock Exam navigation, RTL-aware), `Ctrl+S` (Save in editors), `Ctrl+K` (Global Command Palette).

### 3. Chapter Study Guides, Topic Primers & Question Bank (3-Tab Chapter View)
- **Drill Tab:** Adaptive Smart Drill (streak-decay weighting so aced questions surface far less often in subset drills), Pre-Exam Cram (shuffled chapter-wide drill), Weak Only, and Topic Primers (`Summary`, `Point`, `Compare`).
- **Study Guide & Terms Tab:** Switches cleanly between multi-part Markdown lecture Study Guides (`Part 1`, `Part 2`, ...) and the Chapter Glossary.
- **Question Bank Tab:** Compact mastery & question-type summary strip, red Flag review alert badge and top reminder banner, Starred questions pinned to the top with a subtle gold highlight, and floating bottom bulk actions.

### 4. Mock Exam Simulator (`MockExamView`)
- **Weighted Multi-Chapter Builder:** Select any combination of chapters, pick question count (`10`, `20`, `30`, `50`, or `All`) and timer (`15m`, `30m`, `45m`, `60m`, or `Untimed`). When 2+ chapters are selected, **Chapter Share (`%`)** sliders normalize question allocation across chapters.
- **Exam Runner:** Immediate feedback hidden, live countdown timer, docked **Question Navigator** grid (filter by All / Unanswered / Flagged), and save-for-later exit.
- **Post-Exam Analytics & Review:** Overall score, per-topic performance bars, full question review cards highlighting all options, on-demand `?` popovers explaining why wrong options fail, standalone correct explanation, and one-click **Drill Exam Mistakes**.

### 5. Content Organization, Archive/Trash & Data Safety
- **Organize Content / Main Studio (`OrganizeView`):** Multi-expand file-tree studio with drag-and-drop chapter moving across subjects (automatic safety snapshot + 100% progress preserved), global Flagged Review Alerts, inline Visual/Split SDTF editing, compact AI Audit dropdown, and progress-preserving Smart Sync.
- **Archive & Trash:** Non-destructive archiving and recoverable trash with pre-purge safety snapshots.
- **Backups & Snapshots:** Export/import your entire SQLite database as a single portable `.sdbackup` file to transfer between PCs, or restore any automatic/manual snapshot in one click.

---

## Repository File Map

```text
StudyDrill/
├── app.py                              # Desktop entrypoint (CLI args, single-instance guard, WebView2 check, PyWebView boot)
├── StudyDrill.pyw                      # Silent Windows pythonw.exe launcher (zero console window + native Win32 error dialog)
├── AI.md                               # Pure-English user-facing app map copied from Help & Guide for external AI assistants
├── pyproject.toml                      # Python packaging, pytest, and Ruff lint/format configuration
├── requirements.txt                    # Runtime Python dependencies (pywebview, pythonnet)
├── package.json                        # Root workspace convenience scripts (dev, build, test, lint, release:build)
├── LICENSE                             # MIT License (Copyright 2026 Hmody Code)
├── CHANGELOG.md                        # Versioned release notes (v3.1.0)
├── CONTRIBUTING.md                     # Contributor guidelines, architectural rules, and verification checklist
│
├── backend/                            # Python 3.12+ local desktop engine
│   ├── config.py                       # AppConfig, frozen/dev resource_root resolution, %LOCALAPPDATA% & --portable paths
│   ├── bridge_api.py                   # Complete PyWebView JS <-> Python RPC surface (80+ typed methods)
│   ├── file_association.py             # Windows HKCU .sdtf file association, custom icon, relocation sync & read-only .txt/.md Open-With
│   ├── window_manager.py               # Win32 HWND lifecycle, multi-monitor geometry persistence, close guards, DWM dark chrome, icons
│   ├── single_instance.py              # Win32 Named Mutex + loopback IPC foreground wake-up & external file handoff
│   ├── logging_setup.py                # Rotating file + optional console logger
│   ├── db/
│   │   ├── connection.py               # Thread-safe SQLite WAL manager (RLock, BEGIN IMMEDIATE, shutdown wal_checkpoint)
│   │   ├── migrator.py                 # Idempotent SQL schema migration runner with SHA-256 checksums
│   │   ├── seeder.py                   # Content/answer SHA-256 hashing & optional JSON bundle importer
│   │   └── migrations/
│   │       ├── 001_initial_v3.sql      # Complete relational SQLite schema + 13 hot-path covering indexes
│   │       └── 002_study_activity.sql  # Append-only study_activity_log for deletion-proof streaks & 24h+ retention
│   ├── parser/
│   │   ├── sdtf_parser.py              # Canonical SDTF v1 parser, AST builder, and IDE-grade diagnostic linter
│   │   └── sdtf_serializer.py          # Bidirectional SDTF v1 serializer with [@id: ...] fingerprints & Smart Sync
│   ├── prompts/
│   │   └── sdtf_guide.md               # Internal pure-English SDTF v1 specification & audit rules for PromptBuilder
│   ├── repositories/                   # Pure data-access layer (catalog, questions, progress, glossary, mock, backup)
│   └── services/
│       ├── prompt_builder.py           # Context-aware AI prompt generator (4 modes, language directives, source gate)
│       └── structure_ops.py            # Transactional move_chapter (drag-and-drop) & safe structural ops with snapshots
│
├── frontend/                           # React 19 + TypeScript + Tailwind CSS v4 + Zustand UI
│   ├── package.json                    # Frontend dependencies & Vite/Vitest/tsc scripts
│   ├── vite.config.ts                  # Vite bundler & manual chunk splitting config
│   ├── public/brand/                   # Canonical PNG/SVG logo marks and multi-DPI studydrill.ico
│   └── src/
│       ├── App.tsx                     # Root application shell & route dispatcher
│       ├── components/
│       │   ├── brand/                  # StudyDrillEmblem (classic & dragon-crest), 5-stage StudyDrillFlame, heraldic vectors (flag, banner, castle, dragon), loaders
│       │   ├── catalog/                # Subject/Chapter/Question editor dialogs, Split & Merge wizards
│       │   ├── chapter/                # StudyGuideRenderer, ChapterStudyGuideTab, QuestionBankList, Glossary, Stats
│       │   ├── drill/                  # QuestionInteractiveBody, ChoiceRenderer, InputOrderRenderer, FlashcardRenderer
│       │   ├── feedback/               # AnswerBurstOverlay, StreakBadgeInteractive, StreakMilestoneStage, StreakBreakStage
│       │   ├── layout/                 # AppShell, TopBar, SidebarRail, CommandPalette, BootSplash, WorkstationStage
│       │   ├── primitives/             # BidiText/detectDir, Icons, Button, Badge, Dialog, Drawer, Popover, Select, Switch
│       │   └── studio/                 # AiBridgeBar, SdtfSplitStudio, SdtfLivePreview, SdtfSourceEditor
│       ├── engine/                     # Pure UI-free logic (audio synthesis, drill grading, i18n, bridgeClient, sdtf, studyGuide)
│       ├── hooks/                      # useAppBootstrap, useViewEntranceLoader
│       ├── services/                   # Typed service wrappers decoupling views/components from bridgeClient
│       ├── stores/                     # Zustand stores (useCatalogStore, useSessionStore, useUIStore)
│       ├── styles/                     # Design tokens (Dark/Light/Paper), brand-motion.css, transitions.css
│       ├── types/                      # Shared TypeScript contracts (bridge, catalog, question, sdtf)
│       └── views/                      # Route views (library, subject, chapter, session, mock, studio, organize, archive, settings, help)
│
├── lan/                                # Modular i18n dictionaries (100% key & placeholder parity)
│   ├── ar/                             # Arabic (RTL) modules (archive, catalog, chapter, common, drill, help, layout, ...)
│   └── en/                             # English (LTR) modules
│
├── scripts/
│   └── build_release.py                # Optimized Windows .exe release builder (PyInstaller --onedir / Nuitka --standalone)
├── docs/                               # Deep-dive technical & user documentation
│   ├── ARCHITECTURE.md                 # System architecture, Bridge API, SQLite WAL schema, and lifecycle
│   ├── SDTF_SPECIFICATION.md           # Formal SDTF v1 grammar, Smart Sync, and linter reference
│   ├── USER_GUIDE.md                   # Complete view-by-view & tab-by-tab user manual
│   └── BUILD_AND_RELEASE.md            # Windows packaging pipeline, Nuitka/PyInstaller tuning, and release checklist
└── tests/
    ├── backend/                        # Pytest suite (SQLite WAL, parser/golden, Smart Sync, prompt builder, launcher)
    ├── frontend/                       # Vitest + Testing Library suite (i18n parity, BiDi, audio, all views)
    └── fixtures/                       # Golden SDTF parser fixtures
```

---

## Getting Started

### Prerequisites
- **Windows 10 / 11 (x64)** with **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11; [download here](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if needed)
- **Python 3.12+** (tested on Python 3.13)
- **Node.js 20+** and **npm 10+**

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/HmodyCode999/StudyDrill.git
cd StudyDrill

# Create and activate Python virtual environment
python -m venv .venv
.venv\Scripts\activate

# Install Python backend + dev tools
pip install -e ".[dev]"

# Install React/TypeScript frontend dependencies
npm --prefix frontend install
```

### 2. Run in Development Mode (Live HMR)

```bash
# Terminal 1: Start Vite dev server
npm --prefix frontend run dev

# Terminal 2: Launch PyWebView desktop window connected to Vite
python app.py --dev
```

### 3. Run in Production Mode (Offline Bundled Assets)

```bash
# Build static frontend into frontend/dist
npm --prefix frontend run build

# Launch desktop workstation
python app.py

# Or launch silently on Windows with no console window:
pythonw StudyDrill.pyw

# Portable mode (stores SQLite DB, logs, and backups in ./portable_data/):
python app.py --portable
```

### 4. Run Tests & Linters

```bash
# Python backend lint & tests
ruff check .
pytest tests/backend

# Frontend typecheck, build & tests
npm --prefix frontend run build
npm --prefix frontend test
```

---

## Architecture

StudyDrill runs a **two-tier local desktop architecture** inside a single native Windows process:

- **Python Desktop Host (`app.py` + `backend/`):** Manages single-instance Win32 Mutex locking, native DWM titlebar theming, multi-monitor geometry persistence, local static asset serving, and a thread-safe **SQLite WAL** database (`PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`, deterministic `PRAGMA wal_checkpoint(TRUNCATE)` on close).
- **React 19 Workstation UI (`frontend/`):** Communicates with Python over PyWebView's synchronous/async RPC bridge (`window.pywebview.api`) wrapped behind `bridgeClient.ts` and domain services (`frontend/src/services/`).

For full architecture diagrams, Bridge RPC contracts, SQLite schema tables/indexes, and lifecycle details, see **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**.

---

## SDTF v1 Format

StudyDrill uses **SDTF v1** (*StudyDrill Plain-Text Format*) instead of verbose JSON—cutting AI token usage dramatically while remaining trivially human-readable and editable:

```text
### Topic: Network Layer & Routing | net-routing
Summary: Routes packets across distinct networks using logical IP addressing.
Point: Router | Network Layer Device | Forwards IP packets between networks using routing tables | Operates at OSI Layer 3
Compare: Switch vs Router | Switches forward Layer 2 frames inside a LAN; routers forward Layer 3 IP packets across networks

Which OSI layer is responsible for logical addressing and routing packets between networks?
A: Data Link Layer
a: Incorrect; Layer 2 uses MAC addresses for local-network framing.
*B: Network Layer
b: Correct; Layer 3 handles logical IP addressing and inter-network routing.
C: Transport Layer
c: Incorrect; Layer 4 manages end-to-end delivery and TCP/UDP ports.
D: Session Layer
d: Incorrect; Layer 5 manages session establishment and teardown.
Ref: Lecture 2 - Slide 10
Tags: Network Layer, Data Link Layer
```

For the complete formal grammar, all 6 question types, escaping rules, `[@id: ...]` Smart Sync mechanics, and linter error codes, see **[docs/SDTF_SPECIFICATION.md](./docs/SDTF_SPECIFICATION.md)**.

---

## Building the Windows `.exe`

StudyDrill ships with an optimized Windows release pipeline ([`scripts/build_release.py`](./scripts/build_release.py)) that avoids slow `%TEMP%` single-file extraction overhead on every launch.

### One-Command Release Build

```bash
# Build frontend + tuned PyInstaller --onedir bundle + portable ZIP + SHA256SUMS.txt
python scripts/build_release.py

# Build + immediately run a live --smoke-test against the compiled StudyDrill.exe
python scripts/build_release.py --smoke-test

# Compile a native C++ standalone binary via Nuitka instead:
python scripts/build_release.py --engine nuitka
```

### Release Output Artifacts
- `release/StudyDrill/StudyDrill.exe` — Ready-to-run standalone Windows executable (zero console flash, embedded multi-DPI icon, Windows version metadata, user data written to `%LOCALAPPDATA%\StudyDrill`).
- `release/StudyDrill-v3.1.0-win64.zip` — Portable archive ready for GitHub Releases.
- `release/SHA256SUMS.txt` — SHA-256 verification checksum.

For full packaging flags, Nuitka vs. PyInstaller trade-offs, WebView2 runtime handling, and the release checklist, see **[docs/BUILD_AND_RELEASE.md](./docs/BUILD_AND_RELEASE.md)**.

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| **[Architecture Guide](./docs/ARCHITECTURE.md)** | System diagram, PyWebView Python&harr;JS Bridge contract, SQLite WAL schema & indexes, Zustand state management, and shutdown lifecycle. |
| **[SDTF v1 Specification](./docs/SDTF_SPECIFICATION.md)** | Complete formal grammar for `SDTF v1`, all 6 question types, primers/glossary, escaping, `[@id: ...]` Smart Sync, and linter error codes. |
| **[User Guide](./docs/USER_GUIDE.md)** | Exhaustive end-to-end manual covering every screen, tab, mastery formula math, mock exam weighting, keyboard shortcuts, and `.sdbackup` recovery. |
| **[Build & Release Guide](./docs/BUILD_AND_RELEASE.md)** | Windows `.exe` build pipeline (`scripts/build_release.py`), PyInstaller/Nuitka tuning, asset bundling, WebView2 checks, and release publishing checklist. |
| **[AI Assistant Reference](./AI.md)** | Compact pure-English app map copied from Help & Guide so any external AI can act as your personal onboarding & support assistant. |
| **[Contributing](./CONTRIBUTING.md)** | Development environment setup, architectural boundary rules, lint/test commands, and PR workflow. |
| **[Changelog](./CHANGELOG.md)** | Full release history starting with `v3.0.0`. |

---

## Credits, Author & License

- **Created & Maintained by:** **[Hmody Code](https://hmody.pages.dev/)**
- **Repository:** [github.com/HmodyCode999/StudyDrill](https://github.com/HmodyCode999/StudyDrill)
- **Official Releases:** [github.com/HmodyCode999/StudyDrill/releases](https://github.com/HmodyCode999/StudyDrill/releases)

### License
Distributed under the **MIT License**. See [`LICENSE`](./LICENSE) for full terms.
