# Changelog

All notable changes to **StudyDrill** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
