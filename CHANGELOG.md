# Changelog

All notable changes to **StudyDrill** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.1.0] - 2026-12-25

### Added
- **Windows `.sdtf` File Association, Custom Icon & Read-Only `.md`/`.txt` Open-With (`backend/file_association.py`):**
  - Registered `.sdtf` as **StudyDrill Text Format (.sdtf)** under per-user `HKCU\Software\Classes` (`StudyDrill.SDTF.1`) with a clean multi-DPI document icon (`sdtf-file.ico`, `16..256px`) persisted inside `<data_dir>/icons/` so Windows Explorer retains the icon across single-file `StudyDrill.exe` launches and relocations.
  - Added relocation-aware OS path syncing on startup (updates `.sdtf` ProgID, `Applications\StudyDrill.exe`, `App Paths\StudyDrill.exe`, and any existing `HKCU\...\Run` entry if the app folder moves) automatically without needing a manual Settings toggle.
  - Registered StudyDrill in Windows **Open with** (`SupportedTypes` and `OpenWithProgids`) for `.txt` and `.md` without taking over their default app. Opening `.txt` or `.md` loads them strictly read-only so you can inspect SDTF content (or view syntax errors), save a `.sdtf` copy via **Save As**, or import a copy into your library without touching the original file on disk.
  - Wired cold-start CLI arguments and warm-start `SingleInstanceGuard` IPC file handoff for double-clicked `.sdtf` and "Open with" `.txt`/`.md` files.
- **External `.sdtf` Document Workspace & One-File Subject Package Sharing (`ExternalFileView`, `PackageOutlineTree`, `AddToLibraryDialog`, `sdtf_serializer.py`):**
  - Double-clicking an `.sdtf` file (or opening via `Ctrl+K`) opens it in Visual Direct Edit mode with manual save (`Ctrl+S`), Reload, Save As, and unsaved-changes protection.
  - Full-subject `.sdtf` exports now embed optional subject metadata (`Icon:`, `Color:`, `Desc:`), chapter descriptions (`Desc:`), chapter Markdown Study Guides (`<<<Guide: ... >>>`), and chapter-scoped glossary terms (`Term:`) while remaining 100% backward-compatible with `SDTF v1`.
  - Opening or pasting any structured multi-chapter/full-subject `.sdtf` package automatically displays an interactive **Package Outline Tree** (Subject -> Chapters -> Topics + Study Guide previews) to browse and filter chapters cleanly in Visual mode.
  - **Add to Library** auto-detects full Subject Packages and lets receivers import an independent new subject copy in one click (preserving all chapters, metadata, guides, glossary, and questions without colliding with existing subjects) or selectively check chapters to add to an existing subject.
- **IDE-Grade SDTF Language Support (`tokenizer.ts`, `SdtfCodeEditor`, `SdtfDiagnosticsPanel`):**
  - Full SDTF syntax highlighting across `Dark`, `Light`, and `Paper` themes (headers, `[@id]`, directives, prompts, `*` correct options, regular options, feedback, ordering, flashcards, pipes) with inline wavy error/warning underlines.
  - Upgraded Python + TypeScript compiler diagnostics with 100% parity: granular detection for malformed headers, `* B:` star spacing, `A)`/`1.` delimiter mistakes, out-of-range letters (`I:`–`Z:`), empty options/directives/bullets, and malformed `[@id` / `Compare:` lines, each with `category`, `Line:Col`, offending token snippet, and localized AR/EN fix hints.
- **Visual-First Direct Mouse Editing (`VisualDocumentCanvas`, `VisualQuestionCard`, `patcher.ts`):**
  - Pasting valid SDTF or opening/dropping a file automatically switches to full-width Visual Direct Editing mode matching the final quiz layout, with direct inline editing for prompts, options, `*` correct toggles, feedback, hints, explanations, ordering steps, flashcards, topics, and glossary via surgical line-range patching.
  - Correct answers and explanations stay hidden by default in Direct Edit mode until **Show Answers & Feedback** is enabled, and edited cards/cells highlight in warm yellow (`Edited`).
- **Streamlined Content Studio, Drag-and-Drop Library Tree & Default General Category (`ContentStudioView`, `StudioLibraryTree`, `OrganizeExplorerPane`, `StructureOpsService.move_chapter`):**
  - Removed the redundant manual subject tab and top tabs bar; moved Quick Single Question (`+`) and compact AI controls (`Copy AI Prompt` + `Customize`) cleanly into the Studio header with an interactive Destination Scope popover.
  - Standalone chapters imported without a subject automatically group under a default `general` (`الرئيسية` / `General`) category.
  - Added progress-preserving `move_chapter` backend op (`ON UPDATE CASCADE` + automatic safety snapshot) and `@dnd-kit/core` drag-and-drop chapter moving across subjects in both Studio's collapsible Library Tree and Organize Explorer.
- **Grounded App Status Bar, Consolidated Editor Footer, Slim Terminal Problems Drawer & Line-Anchored Sync Scroll (`AppShell`, `SdtfSplitStudio`, `SdtfDiagnosticsPanel`, `SdtfCodeEditor`):**
  - Added a clean, empty grounded bottom border bar across `AppShell`, moved **Settings** to the bottom footer slot of `SidebarRail` (removing redundant local-saved/version text), and consolidated cursor position (`Ln, Col`), line count, clickable Problems Terminal toggle, **Show Answers & Feedback**, **Sync Scroll**, and a single 1-click **`Split Editor ↔ Direct Edit`** toggle into the Editor Status Bar.
  - Replaced the bulky error card with a compact terminal-style Problems drawer and upgraded jump-to-error & Split Sync Scroll to exact rendered `[data-line-number]` / `[data-start-line]` anchoring.
- **AI Prompt Distribution Controls & Settings AI Language Defaults (`AiBridgeBar`, `PromptBuilder`, `SettingsView`):**
  - Removed the bottom prompt preview section and confusing style-samples / full-spec controls from the AI Customize dialog, and added flexible **Auto Full / Total / Per-Type Counts / Percentages (`%`)** question distribution controls.
  - Added dedicated **Default Question Language** and **Default Explanation Language** selectors in **Settings -> General**.
  - Gave the auto-created `general` (**الرئيسية / General**) category a fixed `inbox` icon (`#64748b`) and distinctive dashed neutral card appearance, plus a direct **Home (General)** destination option inside `AddToLibraryDialog`.
- **Compact Library Dashboard, Persistent Daily Streaks & Long-Term Retention (`002_study_activity.sql`, `ProgressRepository.get_study_analytics`, `ProgressDetailsDialog`, `LibraryHeroBanner`, `SubjectBentoCard`):**
  - Added an append-only `study_activity_log` table (no cascade delete) so earned daily streaks, answer totals, and spaced-retention metrics survive topic/chapter/subject deletions or moves.
  - Designed a clickable Overview card on the Library dashboard that opens **Study Progress & Retention** showing daily streak (5+ answers/day), best streak, 7-day accuracy, mock exam average, **Long-Term Retention (24h+ recall)** vs **Short-Term Recall**, and per-subject/per-chapter mastery levels.
  - Simplified subject cards by replacing bulky chapter pill lists with a compact folder-icon + count indicator in a responsive 2–3 column grid, and fixed button clipping inside the Upcoming Exams card.
  - Raised the in-session streak badge & flame trigger to start at **3 consecutive correct answers** (`streak >= 3`).
- **Streamlined Organize Explorer, Exact Sub-Line Jump & Double-Click Single-Card Edit (`OrganizeView`, `OrganizeExplorerPane`, `VisualQuestionCard`, `VisualDocumentCanvas`, `TopBar`, `QuickQuestionForm`):**
  - Removed confusing Split/Merge wizard tabs from `OrganizeView` and upgraded `OrganizeExplorerPane` so multiple subjects and chapters stay expanded simultaneously while starting collapsed on fresh entry.
  - Clicking an option, feedback line (`a:`–`h:`), `Hint:`, or `Explain:` in Visual view now jumps to that exact line in the SDTF code editor; double-clicking a card in Test Preview mode unlocks inline editing for that single card only.
  - Removed duplicate Theme/Language switchers from `TopBar`, removed the manual `.sdtf` association row from `SettingsView`, and fixed `QuickQuestionForm` modal header duplication and input alignment.
- **Streamlined 3-Tab Chapter View, Flag Review Alerts, Per-Session Shuffling & Adaptive Streak-Decay Selection (`ChapterView`, `QuestionBankExplorer`, `SessionQuestionCard`, `SdtfSourceEditor`, `selection.ts`):**
  - Consolidated `ChapterView` into 3 clean tabs (**Drill**, **Study Guide & Terms**, and **Question Bank**), absorbing mastery/type distribution into the top of Question Bank and routing source editing straight into `OrganizeView`.
  - Relocated the **Flag** button next to the bottom-corner keyboard shortcuts trigger during active sessions (removing in-session editing to prevent peeking), added a red Flag alert badge on the Question Bank tab, a top reminder banner inside Question Bank, and a global Flagged Review Alerts popover inside `OrganizeExplorerPane`.
  - Floated **Starred** questions to the top of Question Bank with a warm gold border, moved bulk selection actions to a non-jumping floating bottom pill, simplified filters to the current chapter, and converted **AI Audit** in `SdtfSourceEditor` to a compact dropdown while renaming export to **Export .sdtf** and removing redundant Reload/Saved clutter.
  - Added fresh per-session random option shuffling for `MCQ`, `Multi-Select`, and `Ordering` (leaving `True/False`, `Short Answer`, and `Flashcards` untouched) and upgraded `pickWeightedQuestions` with adaptive streak-decay so questions aced 3+ times on first try surface far less often in subset drills.
- **Safe Internal Auto-Save, Manual External Save with `mtime` Conflict Protection, Unsaved-Changes Guard & 2 MB Cap (`ExternalFileView`, `ContentStudioView`, `SdtfSourceEditor`, `AppShell`, `useUIStore`, `bridge_api.py`):**
  - Switched external `.sdtf` files and Quick Editor to **manual save** (`Save` / `Ctrl+S`) with a global **Unsaved Changes Confirmation Dialog** intercepting both in-app tab navigation and native PyWebView window close (`X` / `Alt+F4`).
  - Added optimistic `expected_mtime_ms` conflict detection to `write_external_sdtf` (alerting with Reload / Overwrite options if modified externally on disk) and tightened the external file hard cap to **2 MB** to prevent WebView2 freezes on huge files.
  - Enabled debounced safe **auto-save** for internal database copies inside Organize Studio (`SdtfSourceEditor`) for non-destructive edits while keeping explicit confirmation for answer-key changes or deletions.
  - Expanded shared Python/TypeScript golden fixtures (`tests/fixtures/sdtf_golden.json`) to enforce 100% parity on v3.1.0 IDE diagnostic `column`, `end_column`, `category`, and `offending_text` spans across both `pytest` and `vitest`, and synced `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`, and `README.md`.
- **5-Stage Vector Streak Flame (`20+` Legendary Tier), Banked Finishing Streaks & Visual Polish (`StudyDrillFlame`, `StudyDrillEmblem`, `BootSplash`, `BrandLoaderOverlay`, `StreakBadgeInteractive`, `ProgressDetailsDialog`, `SessionSummaryPanel`, `MockResultsPanel`, `HelpView`, `soundEngine.ts`):**
  - Replaced the streak flame with a 5-stage filled-vector design featuring base-pivoted counter-rotating flame layers, dynamic side tongues (`0 / 1 / 2 / 4`), rising embers, and a new **Tier 4 (`20+`)** emerald-and-gold legendary milestone across the session HUD, bespoke continuous flame ridge popover (with honest proportional progress), milestone & escalating break stages, distinct Web Audio synthesis, and Library views.
  - Added **Ending Streak Persistence** (`record_session_streak`, `save_mock_exam` trailing run calculation, and `get_study_analytics`): only streaks held at the finish of a drill session or mock exam are banked externally and showcased in Session Summary, Mock Results, Library Overview, and the expanded **Study Progress & Retention** modal (now featuring a full-width, uncramped per-subject and 2-column per-chapter breakdown).
  - Polished grounded layouts across `SessionSummaryPanel` (SVG accuracy ring + pace telemetry), `MockSetupPanel` (live exam briefing cards), `MockActiveRunner`, floating `Next Question` button, stable primary Start button with a dedicated Resume banner strip in `ChapterDrillTab`, and stable session-seeded option shuffling so options never jump or re-shuffle upon answering.
  - Added a coastal headland beacon scene beneath the Help & Guide footer with theme-harmonized palettes (`Dark`, `Light`, and `Paper`) and a persistent hidden visual Easter egg with custom Web Audio effects.
- **Layout-Independent Keyboard Shortcuts & Removal of `?` and `T/F` (`keyboard.ts`, `SessionView`, `QuestionInteractiveBody`, `MockActiveRunner`, `CommandPalette`, `ExternalFileView`, `ContentStudioView`, `HelpView`):**
  - Removed the `?` shortcuts-popover key and the `T`/`F` True/False letter shortcuts (numeric `1` and `2` handle True/False cleanly alongside MCQ, Multi-Select, Ordering, and Flashcards).
  - Fixed keyboard shortcuts across Windows Arabic and English keyboard layouts by matching physical `event.code` (`KeyK`, `KeyS`, `KeyB`, `KeyG`, `KeyH`, `KeyU`, `Digit1-9`, `Numpad1-9`) with safe `event.key` and Arabic-Indic numeral fallbacks.
  - Fixed `hasBlockingDialog()` so non-modal hover popovers (like the streak roadmap) no longer block active session shortcuts, added RTL-aware `ArrowLeft`/`ArrowRight` navigation and `G` flagging to `MockActiveRunner`, fixed keyboard multi-select syncing in Mock Exam mode, added `1..N` keyboard chip picking for Ordering questions, and removed the dead `E` legend badge.
- **Clean Subject & Chapter Actions and Clear Two-Editor Separation (`SubjectView`, `SubjectHeaderCard`, `ChapterListCard`, `ChapterView`, `ChapterDrillTab`, `StudioContextPanel`):**
  - Removed duplicate Pin-to-Sidebar and Split Chapter actions from `ChapterListCard` (replacing with **Edit in Studio** -> `OrganizeView`) and removed redundant Subject-level Pre-Exam Cram from `SubjectHeaderCard` (keeping **Comprehensive Review** and **Mock Exam** at Subject level, while Pre-Exam Cram lives inside each Chapter).
  - Clarified the two-editor split: renamed the quick-add screen to **Quick Editor** (`المحرر السريع`, or **Add New Chapter** when opened from a Subject), removed redundant `+ Add Content` buttons inside `ChapterView` and topic menus (routing all in-chapter editing straight to **Organize Content / Main Studio**), and synced `AI.md`, `backend/prompts/sdtf_guide.md`, `docs/SDTF_SPECIFICATION.md`, `docs/USER_GUIDE.md`, and `README.md`.

### Changed
- **Exhaustive Per-Construct SDTF Compiler Diagnostics (`sdtf_parser.py`, `parser.ts`, `lan/{ar,en}/sdtf.json`):** Added dedicated errors with spans and fix hints for empty `Ref:`/`Hint:`/`Explain:`/`Tags:`/`Source:` directives (`EMPTY_DIRECTIVE_VALUE`), empty per-option feedback (`EMPTY_FEEDBACK_TEXT`), directives missing `:` (`MALFORMED_DIRECTIVE`), headers missing `#` (`MALFORMED_HEADER`), unrecognized `#` headings (`UNKNOWN_HEADER_SYNTAX`), and orphan question metadata (`ORPHAN_QUESTION_DIRECTIVE`).
- **Ghost Placeholder Instead of Insert Template Button:** Removed the `Insert Sample Template` button from Content Studio and replaced empty-editor state with a subtle, syntax-tinted full 6-type SDTF ghost example (in both Arabic and English dictionaries) that disappears immediately upon typing or pasting.
- **Cleaner AI Correct-Option Feedback Rule (`sdtf_guide.md`, `prompt_builder.py`):** Instructed external AI prompts to explain correct options directly without redundant leading `"Correct;"` confirmation words, reserving `"Incorrect;"` prefixes for distractors only.

---

## [3.0.0] — 2026-12-15

### Added
- **Local-First Desktop Architecture:** Native Windows desktop workstation powered by **PyWebView (Edge WebView2)** + **SQLite WAL** (`BEGIN IMMEDIATE`, foreign keys enforced, deterministic `PRAGMA wal_checkpoint(TRUNCATE)` on shutdown) + **React 19 / TypeScript / Tailwind CSS v4**.
- **StudyDrill Text Format (`SDTF v1`):** Token-efficient plain-text authoring format supporting 6 interactive question types (`MCQ`, `Multi-Select`, `True/False`, `Short Answer`, `Ordering`, `Flashcard`), per-option feedback (`a:/b:/c:/d:`), topic primers (`Summary:`, `Point:`, `Compare:`, `Term:`), and persistent round-trip identity tags (`[@id: ...]`).
- **Content Studio & Context-Aware AI Bridge:**
  - Parameterized Question (`Q:`) and Explanation (`Exp:`) language selectors persisted across sessions.
  - Mandatory Source Material Gate instructing external AI models (ChatGPT, Gemini, Claude) to request lecture PDFs/slides instead of fabricating content, with organic topic grouping and comprehensive multi-angle coverage.
  - Real-time split-screen SDTF editor with millisecond linting, drag-and-drop `.sdtf`/`.txt` import, synchronized scrolling, and interactive preview (answers hidden by default with reveal toggle).
  - Progress-preserving **Smart Sync** (`SDTF Source` tab) with dry-run diff preview.
- **Active Drill Engine & Mastery Tracking:**
  - 4-state mastery model (`New`, `Learning`, `Mastered`, `Weak`) requiring two consecutive confident answers (`streak >= 2`) for Mastery, plus a **"Not Sure"** (`U`) flag that prevents lucky guesses from inflating Mastery %.
  - Escalating 3-tier streak flame celebration (`5`, `10`, `15+`) with procedural Web Audio API fire-ignition synthesis (`whoosh` + `hearth roar` + `ember crackles`) and streak-break shatter feedback.
  - Per-option explanation callouts with directional BiDi isolation (`BidiText` + prose-aware `detectDir`) and visual reveal highlights.
  - Full keyboard shortcut suite (`1-4`, `T/F`, `U`, `H`, `B`, `G`, `E`, `Enter`, `?`, `Ctrl+K`).
- **Chapter Study Guides, Glossary & Confused Terms Radar:**
  - Rich Markdown **Study Guide** tab inside every chapter for pasting multi-part lecture explanations with tables, callouts, and code blocks.
  - Searchable chapter glossary and **Confused Terms Radar** surfacing look-alike term pairs from missed questions.
- **Mock Exam Simulator:**
  - Multi-chapter exam builder with normalized **Chapter Share (`%`)** weight sliders, countdown timer, Question Navigator grid, and full post-exam review with on-demand `?` wrong-option popovers.
- **Organize Content, Archive/Trash & Portable Backups:**
  - File-tree quick editor plus **Split Chapter**, **Merge Chapters**, and **Merge Topics** wizards with automatic pre-operation safety snapshots.
  - Full portable `.sdbackup` export/import and one-click snapshot restoration.
- **Bilingual UI & Themes:** Instant RTL Arabic / LTR English switching (`lan/{ar,en}/*.json`) and `Dark`, `Light`, and `Paper` reading themes with Windows DWM titlebar syncing.
- **Windows Release Pipeline (`scripts/build_release.py`):** Optimized `--onedir` PyInstaller and `--standalone` Nuitka build pipeline with embedded icon, Windows version metadata, WebView2 pre-flight check, portable `.zip`, and `SHA256SUMS.txt`.
- **In-App Help & AI Onboarding Guide (`AI.md`):** Built-in Help & Guide screen with one-click copy of the full app map for external AI assistants.
