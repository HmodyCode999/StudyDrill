# StudyDrill v3.1: System Architecture

> [Back to README](../README.md) &bull; [Next: SDTF v1 Specification &rarr;](./SDTF_SPECIFICATION.md)

This document details StudyDrill's end-to-end runtime architecture, Python&harr;JavaScript bridge contract, SQLite WAL schema and indexing strategy, frontend state management, and startup/shutdown durability lifecycle.

---

## 1. High-Level System Overview

StudyDrill is a **single-process, local-first desktop application** on Windows. A Python 3.12+ host owns OS integration, single-instance locking, static asset serving, and SQLite persistence, while an embedded **Microsoft Edge WebView2** runtime renders a modern **React 19 + TypeScript + Tailwind CSS v4** workstation UI.

```mermaid
flowchart TB
    subgraph OS["Windows 10 / 11 Desktop Host"]
        Launcher["app.py / StudyDrill.exe"]
        Guard["SingleInstanceGuard<br/>(Win32 Mutex + Loopback IPC)"]
        WM["WindowManager<br/>(HWND, Multi-Monitor Geometry, DWM Chrome, Icons)"]
        HTTP["Local No-Cache HTTP Server<br/>(Serves frontend/dist offline)"]
    end

    subgraph WebView["PyWebView (Edge WebView2)"]
        UI["React 19 Views & Components<br/>(Library, Chapter, Session, Mock, Studio, Organize, Help)"]
        Stores["Zustand Stores<br/>(useCatalogStore, useSessionStore, useUIStore)"]
        Services["Frontend Services Layer<br/>(catalog, drill, studio, lifecycle, aiPrompt)"]
        BridgeClient["bridgeClient.ts<br/>(Typed RPC Wrapper + Timeouts)"]
    end

    subgraph Backend["Python Backend Engine"]
        API["BridgeAPI<br/>(JSON Envelope RPC Surface)"]
        Parser["SDTF v1 Parser & Serializer<br/>(AST, Linter, Smart Sync)"]
        Prompt["PromptBuilder<br/>(Context Injection + Source Gate)"]
        Ops["StructureOps<br/>(Split / Merge + Auto-Snapshot)"]
        Repos["Repositories Layer<br/>(Catalog, Question, Progress, Glossary, Mock, Backup)"]
        DB["DatabaseManager<br/>(RLock + SQLite WAL + Shutdown Checkpoint)"]
    end

    subgraph Storage["Local Writable Data Directory (%LOCALAPPDATA%\\StudyDrill)"]
        SQLite[("studydrill.db<br/>(+ -wal / -shm)")]
        Backups["backups/<br/>(.sdbackup & Snapshots)"]
        Logs["logs/<br/>(studydrill.log)"]
        WVStorage["webview_storage/<br/>(LocalStorage + Build Hash Marker)"]
    end

    Launcher --> Guard
    Launcher --> WM
    Launcher --> HTTP
    Launcher --> DB
    UI --> Stores
    UI --> Services
    Stores --> Services
    Services --> BridgeClient
    BridgeClient <-->|"window.pywebview.api"| API
    API --> Parser
    API --> Prompt
    API --> Ops
    API --> Repos
    Ops --> Repos
    Repos --> DB
    DB <--> SQLite
    Repos --> Backups
    Launcher --> Logs
    WM --> WVStorage
```

---

## 2. Startup, Runtime & Shutdown Lifecycle

### 2.1 Boot Sequence (`app.py`)
1. **CLI & Config Resolution (`backend/config.py`):**
   - Resolves two distinct roots so frozen executables work cleanly without ever writing into read-only install directories:
     - `resource_root` (`get_resource_root()`): `sys._MEIPASS` under PyInstaller (runtime extraction dir in default `--onefile` mode, or `_internal/` in optional `--onedir` mode), executable directory under Nuitka `--standalone`, or repository root in dev mode. Used for read-only bundled assets (`frontend/dist`, `backend/db/migrations`, `backend/prompts/sdtf_guide.md`, `AI.md`).
     - `data_dir` (`resolve_data_dir()`): Explicit `--data-dir` &rarr; `STUDYDRILL_DATA_DIR` &rarr; `--portable` (`<exe_dir>/portable_data`) &rarr; `%LOCALAPPDATA%\StudyDrill` on Windows. Used for all writable state (`studydrill.db`, `logs/`, `backups/`, `instance_lock.json`, `webview_storage/`).
2. **Single-Instance Lock & External File IPC (`backend/single_instance.py`, `backend/file_association.py`):**
   - Acquires a scoped Win32 Named Mutex (`Local\StudyDrill_SingleInstance_v3`, hashed per directory in portable mode).
   - If another instance is already running, sends a loopback IPC focus signal (carrying any `.sdtf` file paths from `argv`) to wake the existing window and dispatch `studydrill:external-file-pending` into the WebView, then exits with code `0`.
   - On Windows startup, `backend/file_association.py` ensures HKCU `.sdtf` ProgID (`StudyDrill.SDTF.1`, **StudyDrill Text Format (.sdtf)**), adds `.txt` and `.md` to `Applications\StudyDrill.exe\SupportedTypes` and `OpenWithProgids` (read-only on open, without taking over their default handler), syncs relocated executable paths automatically, and persists `sdtf-file.ico` under `<data_dir>/icons/`, invoking `SHChangeNotify` only when registry entries change.
3. **Database Initialization & Migrations (`backend/db/`):**
   - Opens `DatabaseManager(config.db_path)` with strict WAL & foreign-key PRAGMAs.
   - Runs idempotent SQL migrations from `backend/db/migrations/` (verified via SHA-256 checksums in `schema_migrations`).
   - Initializes a clean, empty SQLite WAL database on first boot (zero pre-loaded courses).
4. **WebView2 Runtime Pre-Flight Check (`app.py`):**
   - Queries Windows Registry (`HKLM` / `HKCU`) for Microsoft Edge WebView2 Runtime GUID `{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`.
   - If missing, displays a native Win32 dialog with the official Microsoft download URL and exits cleanly instead of crashing with an unhandled CLR exception.
5. **Stale WebView2 Cache Invalidation (`invalidate_stale_webview_cache`):**
   - Hashes `frontend/dist/index.html` into `webview_storage/.ui_build_hash`. When a newer build is installed, purges WebView2's HTTP/V8 code caches while preserving `LocalStorage` and SQLite data.
6. **Window Creation & Native Chrome (`backend/window_manager.py`):**
   - Restores saved window geometry clamped against active multi-monitor `WorkingArea` rectangles (preventing off-screen or taskbar-buried windows).
   - Applies theme-matched boot background (`#0E1312` dark, `#F6F8F7` light, `#E9E8E2` paper), Windows 10/11 immersive dark titlebar via `DwmSetWindowAttribute`, and multi-DPI small/big icons via `LoadImageW` + `WM_SETICON`.

### 2.2 Deterministic Shutdown Sequence
When the user closes the window:
1. `WindowManager` captures the final non-minimized window geometry and persists it to `app_preferences` (`window_geometry`).
2. Registered shutdown hooks execute `_cleanup()`:
   - `DatabaseManager.close()` rolls back any dangling transaction, executes **`PRAGMA wal_checkpoint(TRUNCATE)`** to fold the write-ahead log back into `studydrill.db`, and closes the SQLite handle cleanly.
   - `SingleInstanceGuard.release()` releases the Win32 Mutex and IPC socket.
   - `shutdown_logging()` flushes and closes log file handlers.

---

## 3. PyWebView Python &harr; JS Bridge Contract

All frontend&harr;backend communication uses a uniform JSON envelope defined in `frontend/src/types/bridge.ts` and returned by `BridgeAPI._run()` in `backend/bridge_api.py`:

```ts
export interface ApiEnvelope<T> {
  ok: boolean;
  data: T | null;
  error: { code: string; message: string; details?: unknown } | null;
}
```

### Bridge Method Groups (`backend/bridge_api.py`)

| Domain | Representative RPC Methods | Purpose |
| :--- | :--- | :--- |
| **Health & Window** | `ping`, `get_preferences`, `set_preference`, `set_window_theme` | Boot hydration, persisted UI prefs, native DWM titlebar sync |
| **Catalog CRUD** | `list_subjects`, `get_subject_detail`, `create_subject`, `update_subject`, `list_chapters`, `get_chapter_detail`, `create_chapter`, `update_chapter`, `reorder_entities` | Subject, chapter, and topic hierarchy + mastery summaries |
| **Questions & Study** | `list_questions`, `create_question`, `update_question`, `toggle_question_flag`, `bulk_reset_progress`, `record_attempt`, `get_study_analytics`, `get_active_session`, `save_active_session`, `clear_active_session` | Active drill engine, mastery updates, persistent daily streaks & 24h+ retention analytics, auto-saved resumable sessions |
| **Primers & Glossary** | `upsert_topic_primer`, `list_glossary`, `upsert_glossary_term`, `get_confused_terms` | Topic primers, chapter glossary, Confused Terms Radar |
| **Mock Exams** | `submit_mock_exam`, `list_mock_exams`, `get_mock_exam` | Timed exam grading, topic breakdown, historical exam archive |
| **SDTF & Smart Sync** | `export_sdtf`, `import_sdtf`, `preview_sdtf_sync`, `apply_sdtf_sync` | Plain-text authoring, dry-run diff preview, safe internal auto-save & progress-preserving sync |
| **AI Bridge & Help** | `build_ai_prompt`, `get_ai_guide`, `get_app_help_doc` | Context-aware AI prompts, internal SDTF spec, root `AI.md` app map |
| **Structure Ops** | `move_chapter`, `split_chapter`, `merge_chapters`, `merge_topics` | Drag-and-drop cross-subject chapter moves (`ON UPDATE CASCADE`) and safe structural refactors with automatic pre-op snapshots |
| **Lifecycle & Backups** | `archive_entity`, `trash_entity`, `restore_entity`, `purge_entity`, `list_lifecycle_items`, `create_snapshot`, `list_snapshots`, `restore_snapshot`, `export_full_backup`, `restore_full_backup` | Soft-delete lifecycle, snapshots, and portable `.sdbackup` files |
| **Native File Dialogs, Unsaved Guard & External `.sdtf`** | `open_text_dialog`, `save_text_dialog`, `consume_pending_external_file`, `open_external_sdtf`, `write_external_sdtf`, `save_external_sdtf_as`, `set_unsaved_changes`, `confirm_app_close`, `get_file_association_status`, `register_file_association` | Native OS file pickers, 2 MB hard file cap, manual external `.sdtf` save with `expected_mtime_ms` conflict detection, unsaved close guard, and HKCU Windows `.sdtf` / `.txt` / `.md` association |

---

## 4. SQLite WAL Database Schema & Indexing

`DatabaseManager` (`backend/db/connection.py`) enforces:
- `PRAGMA journal_mode = WAL;`
- `PRAGMA foreign_keys = ON;`
- `PRAGMA synchronous = NORMAL;`
- `PRAGMA busy_timeout = 5000;`
- `PRAGMA cache_size = -16000;` (16 MiB page cache)
- Serialized access via `threading.RLock()` and atomic writes via `BEGIN IMMEDIATE` / nested `SAVEPOINT`.

### Core Tables (`001_initial_v3.sql` + `002_study_activity.sql`)

| Table | Primary Key | Key Relationships & Role |
| :--- | :--- | :--- |
| `subjects` | `id` | Course metadata (`name`, `name_en`, `code`, `icon`, `color`, `exam_date`, `sort_order`, `status`) |
| `chapters` | `id` | `subject_id -> subjects(id) ON DELETE CASCADE`; `meta_json` stores Chapter Study Guides; `UNIQUE(id, subject_id)` |
| `topics` | `id` | `chapter_id -> chapters(id) ON DELETE CASCADE`; `UNIQUE(chapter_id, slug)` |
| `topic_primers` | `topic_id` | 1:1 with `topics(id)`; stores `summary`, `points_json`, `compare_json` |
| `questions` | `id` | Composite FK `(chapter_id, subject_id) -> chapters(id, subject_id) ON UPDATE CASCADE ON DELETE CASCADE`; `topic_id -> topics(id) ON DELETE SET NULL`; stores `qtype`, `prompt`, `payload_json` (including per-option feedback), `explanation`, `hint`, `ref`, `tags_json`, `content_hash`, `answer_hash`, `is_starred`, `is_flagged` |
| `glossary_terms` | `id` | Chapter-scoped vocabulary (`UNIQUE(chapter_id, term)`) |
| `question_progress` | `question_id` | 1:1 with `questions(id)`; tracks `attempts`, `correct`, `wrong`, `streak`, `guessed_count`, `last_result`, `last_answered_at` |
| `study_activity_log` | `id` | Append-only activity telemetry (`002_study_activity.sql`, zero `ON DELETE CASCADE`) storing `question_id`, `subject_id`, `chapter_id`, `topic_id`, `is_correct`, `is_guessed`, `answered_at`, `day_key` so daily streaks and 24h+ long-term retention survive content moves or deletions |
| `active_sessions` | `id` | Auto-saved resumable `drill` and `mock` session state (`state_json`) |
| `mock_exams` | `id` | Completed mock exam telemetry (`score_percent`, `duration_sec`, `elapsed_sec`, `results_json`, `topic_breakdown_json`) |
| `snapshots` | `id` | Automatic pre-operation & manual snapshots (`json` or `sqlite_file`) |
| `app_preferences` | `key` | Key-value JSON store (theme, language, AI prompt languages, pinned items, window geometry) |
| `schema_migrations` / `seed_history` | `version` / `seed_name` | Migration & starter seed integrity audit trail |

### Hot-Path Indexes
Targeted B-Tree indexes cover all frequent queries without full table scans:
- Ordering & lifecycle: `idx_subjects_status_order`, `idx_chapters_subject_status_order`, `idx_topics_chapter_status_order`, `idx_questions_chapter_status_order`
- Filtering & deduplication: `idx_questions_subject_status`, `idx_questions_topic_status`, `idx_questions_content_hash`, `idx_questions_flags`
- Glossary, mastery, activity & history: `idx_glossary_chapter_status`, `idx_glossary_topic`, `idx_progress_streak_answered`, `idx_activity_day_key`, `idx_activity_question_time`, `idx_mock_exams_subject_completed`, `idx_snapshots_created`

---

## 5. Frontend Architecture & Strict Boundaries

The frontend (`frontend/src/`) enforces clean unidirectional layering verified automatically by `tests/frontend/i18nAndArchitecture.test.tsx`:

```text
views/ & components/  --->  services/ & stores/  --->  engine/platform/bridgeClient.ts  --->  PyWebView Bridge
```

- **Strict Decoupling Rules:**
  - `components/` and `views/` **never** import `bridgeClient` or `nativeFileIO` directly.
  - `useCatalogStore` (server/SQLite catalog state) and `useSessionStore` (active drill & mock runner state) **never** import `useUIStore` (theme, toasts, sound/visual preferences, navigation route).
  - Zero hardcoded Arabic characters in `frontend/src/**/*.{ts,tsx}`; all strings live in modular `lan/ar/*.json` and `lan/en/*.json` dictionaries with 100% key and placeholder parity.
- **BiDi & Mixed-Script Engine (`frontend/src/components/primitives/display/Bidi.tsx`):**
  - `detectDir()` determines content island direction (`ltr` vs `rtl`) while recognizing Arabic prose that opens with a short English technical term (e.g., `"Cybersecurity جزء (Subset) من InfoSec، مش العكس."` &rarr; `'rtl'`).
  - `BidiText` isolates embedded opposite-direction runs in `<bdi>` without capturing leading/trailing Arabic punctuation (`،`, `؛`, `؟`), keeping option letter badges aligned to the question's direction across every view.
- **Procedural Audio Engine (`frontend/src/engine/audio/soundEngine.ts`):**
  - Zero external audio assets; synthesizes low-latency tactile cues and a 3-layer procedural fire ignition sound (bandpass whoosh + low-passed flutter hearth roar + high-passed ember crackles) via Web Audio API.

---

> [Back to README](../README.md) &bull; [Next: SDTF v1 Specification &rarr;](./SDTF_SPECIFICATION.md)
