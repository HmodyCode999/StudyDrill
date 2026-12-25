# StudyDrill v3.1: Complete User Guide

> **Navigation:** [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · [SDTF v1 Specification](./SDTF_SPECIFICATION.md) · **User Guide** · [Build & Release](./BUILD_AND_RELEASE.md)

---

## 1. Welcome & Core Study Workflow

**StudyDrill** is a 100% offline, local desktop study workstation. Subjects, chapters, lecture study guides, question banks, mastery history, daily activity logs, mock exam results, and safety snapshots stay on your computer in a fast SQLite WAL database with zero accounts, subscriptions, or cloud lock-in.

### The Fastest 3-Step Workflow (From Lecture PDF to Mastery)

1. **Create a Subject:** In **Main Library**, click **`+ New Subject`** and fill in the subject name (Arabic and/or English), course code (e.g., `IT304`), accent color, and optional exam date.
2. **Add a Chapter (Notes and/or Questions):**
   - **Learn First (Optional):** Open the chapter's **Study Guide & Terms** tab and paste Markdown lecture explanations from ChatGPT, Claude, or Gemini split into readable parts (`Part 1`, `Part 2`, ...).
   - **Generate Practice Questions:** Open the subject and click **`Add Chapter`** (or click **`Add Content`** in Main Library to open the **Quick Editor**) -> click **`Copy AI Prompt`** (or click the Sliders icon to customize question types, counts, or percentages) -> paste it into your preferred AI **with your lecture PDF or slides attached** -> copy the returned `SDTF v1` block back into StudyDrill and click **`Save Content`**.
3. **Drill & Simulate Exams:** Practice inside the chapter's **Drill** tab (weak questions return automatically until mastered), then test yourself across multiple chapters in **Mock Exam**.

> **Feeling lost at any time?** Open **Help & Guide** in the bottom of the sidebar and click the **Copy Guide for your AI** button. Paste it into ChatGPT, Claude, or Gemini and ask anything in Arabic or English: the AI receives the complete map of StudyDrill's screens, buttons, and `SDTF v1` troubleshooting rules to guide you step by step.

---

## 2. Global Navigation & Workspace Controls

### Top Bar (Always Available)

| Control | Function |
|---|---|
| **Breadcrumb Trail** | Displays your exact location (`Library > Subject > Chapter > ...`) with clickable parent links. |
| **Quick Search & Command Palette (`Ctrl + K`)** | Instantly search across all subjects, chapters, topics, glossary terms, and global actions from anywhere in the app. |

*(UI Language (`AR / EN`) and Theme (`Light / Dark / Paper`) live in **Settings -> General** to keep the top bar focused.)*

### Collapsible Sidebar Rail

- **Main Library**: Compact course dashboard with persistent **Daily Streak & Long-Term Retention** details modal, exam countdowns, **`Add Content`** (Quick Editor), **`+ New Subject`**, and drag-to-reorder subject cards.
- **Mock Exam**: Timed multi-chapter exam builder, active exam runner, and historical exam analytics.
- **Organize Content (Main Studio)**: Full file-tree studio to browse and edit subjects, chapters, topics, SDTF source, Study Guides, Question Bank, and Glossary, drag-and-drop chapters across subjects with 100% progress preserved, and inspect global **Flagged Review Alerts**.
- **Subjects & Pinned Chapters**:
  - Subjects stay cleanly collapsed by default and remember their expanded/collapsed state across restarts.
  - Only **pinned chapters** appear beneath a subject in the sidebar to keep navigation uncluttered. Click the **Pin** icon on any chapter card or in the chapter header to pin/unpin it.
  - Clicking the StudyDrill emblem when the sidebar is collapsed expands the sidebar without navigating away from your current view.
- **Bottom Utility Bar**:
  - **Archive & Trash**: Restore or permanently purge archived and deleted items.
  - **Help & Guide**: Visual quick-start guide, keyboard shortcut badges toggle, Copy AI Guide button, and app release links.
  - **Settings (pinned to footer)**: Audio/volume, visual effects, language/theme, **AI Prompt Defaults**, and **Backups & Snapshots**.

---

## 3. Mastery Algorithm & Progress States

StudyDrill tracks every question individually (`attempts`, `correct`, `wrong`, `streak`, `last_result`, `starred`, `flagged`) and classifies each active question into exactly one of **4 mastery states**:

| State | Color | Exact Condition | Meaning & Behavior |
|---|---|---|---|
| **New** | Gray | `attempts == 0` | Never answered yet. |
| **Learning** | Yellow | `streak == 1` OR (`correct > 0` and `wrong == 0` with `streak < 2`) | Answered correctly **once** (needs one more consecutive confident correct answer), OR answered correctly while **"Not Sure"** (`U`) was toggled on. **Does not count toward Mastery % yet.** |
| **Mastered** | Green | `streak >= 2` | Answered correctly **twice in a row with confidence** (without marking "Not Sure"). |
| **Weak** | Red | `attempts > 0` and `streak == 0` (missed on most recent attempt) | Automatically prioritized first in **Smart Drill** and **Weak Only** sessions. |

### Mastery Percentage Formula

$$\text{Mastery \%} = \text{round}\!\left(\frac{\text{Mastered Questions}}{\text{Total Active Questions}} \times 100\right)$$

- **Why "Not Sure" (`U`) Matters:** If you guess an answer and get lucky, toggling **Not Sure** before checking tells StudyDrill *not* to increment your mastery streak. The question stays **Learning (Yellow)** instead of falsely inflating your Mastery %.
- **Star (`B`) vs. Flag (`G`):**
  - **Star / Bookmark** marks high-yield or tricky questions for quick filtering in the Question Bank.
  - **Flag for Review** marks questions whose wording, explanation, or answer key you want to edit later.

---

## 4. Subject View & Chapter View (3 Focused Tabs)

### 4.0 Subject View (`SubjectView`)

- **Subject Header:** Shows overall mastery %, exam countdown, **Comprehensive Review** (full-subject smart drill), **Mock Exam** (timed multi-chapter exam), **Edit Subject**, and **`Add Chapter`** (opens Quick Editor pre-targeted to add a new chapter in this subject).
- **Chapter Cards:** Show topic & question counts, mastery progress, a direct **Pin** button on the header, and a 3-dots menu (**Edit in Studio**, **Edit Chapter Details**, **Export Chapter (.sdtf)**, Archive, Trash).

### 4.1 Chapter View: Drill Tab (`ChapterDrillTab`)

- **Session Configuration:** Choose session size (`10`, `20`, `30`, or `All`) and filter (`All`, `Objective`, or `Flashcards`).
- **3 Launch Modes:**
  1. **Smart Drill:** Orders questions with adaptive spaced priority: **Weak > Learning > New > streak-decayed Mastered**. Questions aced 3+ times in a row without guessing drop sharply in subset sampling so fresh and weak items surface first, while Starred questions get a priority boost.
  2. **Pre-Exam Cram:** Shuffled chapter-wide rapid drill with instant correction.
  3. **Weak Only:** Focuses exclusively on red (missed) questions until cleared.
- **Topic Cards & Primers:** Every topic displays its mastery bar, a **Primer** button (opens a focused modal with `Summary`, `Points`, and `Comparisons`, plus a one-click **Drill This Topic** button), and a 3-dots menu (**Edit source** jumps straight into Organize Studio at that topic).
- **Header `Edit in Studio` Button:** Opens the chapter directly inside **Organize Content (Main Studio)** to edit raw SDTF, run Smart Sync, or export `.sdtf`.

### 4.2 Study Guide & Terms Tab (`ChapterStudyGuideTab` + `ChapterGlossaryTab`)

- Designed for **understanding a lecture before drilling**, with a top segmented switcher between **Study Guide** and **Glossary & Terms**.
- Paste formatted Markdown notes or AI-generated explanations split into organized parts (`Part 1`, `Part 2`, ...). StudyDrill strips pasted AI artifacts (such as external image carousel URLs), renders headings, callouts, tables, copyable code/JSON blocks, and inline self-check questions in the active theme, and stores them inside SQLite.
- Switch to **Glossary & Terms** in the same tab to browse searchable chapter vocabulary definitions and examples.

### 4.3 Question Bank Tab (`QuestionBankExplorer`)

- Shows a **red alert badge** on the tab whenever any question in the chapter is Flagged for review, plus a top **Flagged Review** reminder banner.
- Displays a compact **Mastery & Question Type distribution** summary strip at the top.
- Filter the chapter's questions by mastery state (`Weak`, `Learning`, `Mastered`, `New`), question type, **Starred**, or **Flagged**.
- **Starred** questions always float to the top with a subtle gold border; bulk actions appear in a non-jumping floating bottom pill.

---

## 5. Active Drill Session & Session Summary (`SessionView`)

### Zen Study Stage

- **Top Progress Bar:** Shows live completion (`done / total`), live score pill, animated 5-stage streak flame starting at **3 consecutive correct answers** (`streak >= 3`; click the streak pill to inspect upcoming flame tiers at `5`, `10`, `15`, and `20+`), quick sound mute toggle, and a **Topic Primer** shortcut.
- **Interactive 6 Question Types & Stable Per-Session Shuffling:**
  - `MCQ` & `Multi-Select`: Options shuffle freshly per session and stay locked in place while evaluating answers (never jumping after you pick an answer).
  - `True/False`: Fixed `True` / `False` order (`1` / `2` numeric shortcuts).
  - `Short Answer`: Type your answer (case-insensitive matching against all `|`-separated synonyms).
  - `Ordering`: Steps shuffle freshly every session; click chips or press `1`–`N` to place steps and `Backspace` to undo.
  - `Flashcard`: Press `Space` or `Enter` to reveal takeaway bullets, then press `1` (`Knew It`) or `2` (`Need Review`).
- **Flag & Keyboard Corner:** The **Flag for review (`G`)** button sits cleanly next to the bottom-corner keyboard shortcuts button; inline editing is intentionally disabled during active solving so you flag items and edit them later in Question Bank or Organize Studio.
- **BiDi / RTL Clarity:** Mixed Arabic/English questions lock option letter badges (`A`, `B`, `C`, `D`) to the question's base direction while rendering Arabic per-option explanations underneath with animated highlight cues.
- **Auto-Save & Resume:** Every answered question is persisted immediately to SQLite (and appended to the persistent `study_activity_log` so daily streaks survive deletions). Exiting mid-session shows a dedicated **Resume Session** banner above the chapter launch buttons without displacing your primary Start button.
- **Session Summary & Banked Finishing Streaks:** Displays a circular accuracy gauge, elapsed time, average pace, earned finishing flame streak (only streaks held upon finishing a drill or mock exam are banked in Library & Study Progress analytics), a full review list of every missed question with its correct answer and explanation, and a one-click **Retry Session Mistakes** button.

---

## 6. Mock Exam Simulator (`MockExamView`)

Simulate real exam conditions across one or multiple chapters of a subject.

### 6.1 Exam Setup & Chapter Share Weights

1. Pick the **Subject** and check one or more **Chapters** to include.
2. Select **Question Count** (`10`, `20`, `30`, `50`, or `All Available`) and **Timer** (`15m`, `30m`, `45m`, `60m`, or `Untimed`).
3. **Chapter Share Sliders (`%`):**
   - When **1 chapter** is checked, 100% of questions automatically come from that chapter (no slider shown).
   - When **2 or more chapters** are checked, a **Chapter Share** slider appears on each checked chapter. StudyDrill normalizes your slider weights and displays the exact percentage share and approximate question count (`~N Q`) drawn from each chapter:

$$\text{Chapter Questions}_i \approx \text{round}\!\left(\text{Total Questions} \times \frac{w_i}{\sum_j w_j}\right)$$

### 6.2 Active Exam Runner & Post-Exam Results

- **Active Runner:** Immediate feedback is hidden until submission. Includes a live countdown timer, **Flag** toggle for uncertain questions, and a clickable **Question Navigator** grid filterable by `All`, `Unanswered`, and `Flagged`. You can also exit and resume an active mock exam later.
- **Results Panel:** Shows overall score %, pass/fail breakdown, per-topic mastery bars, and a full question-by-question review displaying all options (green correct / red chosen wrong), on-demand `?` popovers explaining why wrong options fail, standalone explanations, and a one-click **Drill Exam Mistakes** launcher.

---

## 7. Quick Editor (`ContentStudioView`)

Quick Editor is the fastest way to add new `SDTF v1` content from **Main Library** (**`Add Content`**) or add a new chapter inside a subject (**`Add Chapter`**):

1. **Streamlined Header Bar & Destination Scope Picker:**
   - Click the **Destination Pill** in the header to target **Home (General)** (auto-places standalone chapters under a default **General** category), a specific **Subject**, a **Chapter**, or a **Topic**.
   - Click the **Library Tree** icon to open a collapsible Subjects & Chapters tree where you can **drag and drop any chapter onto another subject** to move it cleanly with 100% progress preserved (also available in **Organize Content**).
   - Click the **`+` Quick Single Question** icon right in the header bar to open the single-question modal without switching tabs.
2. **Compact AI Bridge Controls & Streamlined Customization Dialog:**
   - Default **Question Language** and **Explanation Language** are configured explicitly in **Settings -> General -> AI Prompt Defaults** (persisted locally with no guessing from UI language).
   - Click **`Copy AI Prompt`** directly in the header, or click the **Sliders** button to open the focused customization dialog (languages, question types with **Auto Full / Total / Per-Type Counts / Percentages `%`** distribution, and additional notes).
3. **Visual Direct Editor, Slim Terminal Problems Drawer & Bottom Status Bar:**
   - **Ghost Example (Empty Editor):** When empty, the editor displays a subtle full-format ghost example covering all 6 question types (`MCQ`, `Multi-Select`, `True/False`, `Short Answer`, `Ordering`, `Flashcard`) that disappears the instant you type or paste.
   - **Visual-First Direct Editing:** Pasting valid `SDTF` content or opening/dropping a `.sdtf` file automatically switches to **Visual Direct Editing** mode. Correct answers and explanations stay **hidden by default** until you toggle **Show Answers & Feedback** in the editor bottom bar; double-clicking any card in Test Preview unlocks inline editing for that card alone, and any question/cell you edit glows in **warm yellow (`Edited`)**.
   - **Bottom Editor Status Bar & Slim Terminal Drawer:** Consolidates `Ln, Col`, line count, clickable Problems Terminal indicator (opens a compact terminal-style error list on syntax errors with exact line-anchored jumping), **Show Answers & Feedback**, **Sync Scroll** (line-anchored in Split mode with exact sub-line jumping for options, feedback, Hint, and Explain), and a **single 1-click `Split Editor <-> Direct Edit` toggle**.
   - Click **`Save Content`** once errors reach `0`.

### 7.1 External `.sdtf` File Association & Read-Only `.txt` / `.md` Opening

StudyDrill automatically registers `.sdtf` as **StudyDrill Text Format (.sdtf)** with its custom document icon (`sdtf-file.ico`) on Windows on every launch (per-user `HKCU`, zero admin elevation required, automatically updating paths if the StudyDrill folder moves):

- **Double-Click Any `.sdtf` File:** Double-clicking an `.sdtf` file in Windows Explorer opens it directly inside StudyDrill (both on cold start and when StudyDrill is already running via single-instance IPC).
- **Open `.txt` and `.md` via "Open with":** StudyDrill registers as an optional handler for `.txt` and `.md` without changing your default text or Markdown editor. Files with `.txt` or `.md` extensions open in **Read-only** mode: if they contain SDTF text you can preview and import them, and if they are plain notes the diagnostics drawer shows where SDTF syntax is missing. Use **Save As (.sdtf)** or **Add to Library** to keep a copy without modifying the original file.
- **Visual Direct Editing + Manual Save & Conflict Guard (`.sdtf`):** `.sdtf` files (up to a 2 MB hard cap for smooth live highlighting) open in **Visual Direct Editing** mode (or Split mode if syntax errors need fixing first). External files require **manual save** (`Save` or `Ctrl + S`) with `mtime` disk-conflict detection so external changes are never silently overwritten, and an unsaved-changes confirmation dialog protects you if you switch tabs or close the app before saving. Internal library chapters edited in **Organize Content (Main Studio)** auto-save safe non-destructive edits automatically.
- **Add Copy to Library:** Click **`Add to Library`** to import an independent copy into **Home (General)**, any existing **Subject** (as a new chapter or appended to an existing chapter), or a new Subject, while leaving the external file untouched on disk.
- You can also open any external `.sdtf`, `.txt`, or `.md` file from inside the app via **`Ctrl + K` -> Open External `.sdtf` File**.

---

## 8. Organizing Content (Main Studio), Archive/Trash & Backups

### 8.1 Organize Content / Main Studio (`OrganizeView`)

- **File-Tree Studio:** Expand multiple subjects and chapters simultaneously (starts collapsed on fresh entry, or opens straight to the targeted chapter/topic when clicking **Edit in Studio** from a Subject or Chapter).
- **Drag-and-Drop Chapter Move:** Drag any chapter onto another subject in the tree to move it safely with an automatic pre-operation SQLite snapshot and **100% of question mastery progress preserved**.
- **Global Flagged Review Alerts:** Inspect every Flagged question across your library from the header alerts popover and jump straight to its chapter.
- **Unified Inline Editor:** Edit raw SDTF in Visual Direct Edit or Split Code mode, run progress-preserving **Smart Sync** with `[@id: ...]` fingerprints, copy an **AI Audit** prompt from the compact dropdown, **Export .sdtf**, or switch to Study Guides, Question Bank, and Glossary with syntax diagnostics docked cleanly at the bottom of the tree.

### 8.2 Archive & Trash (`TrashArchiveView`)

- **Archive:** Hides finished or old subjects/chapters/topics from your active dashboard without deleting anything; restore anytime in one click.
- **Trash:** Soft-deleted items wait safely in Trash until restored or permanently purged. Permanent purging also triggers an automatic pre-operation safety snapshot.

### 8.3 Settings, Backups & Snapshots (`SettingsView`)

- **General Tab:** Toggle sound effects, test audio cues, adjust master volume, toggle visual effects, change UI language/theme, and configure **AI Prompt Defaults** (default Question & Explanation languages).
- **Backups Tab:**
  - **Portable `.sdbackup` Export / Import:** Exports your entire SQLite database (all subjects, chapters, study guides, primers, questions, glossary, mastery progress, daily activity history, and mock exam history) into a single `.sdbackup` file to transfer between computers or store safely.
  - **Automatic & Manual Snapshots:** View timestamped safety snapshots created before destructive/structural operations, create a manual snapshot anytime, or restore any snapshot in one click.

---

## 9. Keyboard Shortcuts Reference

Inline keyboard shortcut badges are **hidden by default** to keep the study screen calm and distraction-free, while **every shortcut works immediately** on both Arabic and English Windows keyboard layouts. Toggle inline badges anytime from **Help & Guide** or the keyboard icon button in the bottom corner of a Drill Session.

| Context | Shortcut | Action |
|---|---|---|
| **Global (Anywhere)** | `Ctrl + K` | Open Quick Search & Command Palette |
| **Editors (Quick / External)** | `Ctrl + S` | Save current document |
| **Drill & Mock Session** | `1` – `4` | Select option `A` – `D` (`1` / `2` for True/False & Flashcards, `1`–`N` for Ordering) |
| **Drill Session** | `U` | Toggle **Not Sure** (prevents lucky-guess mastery inflation) |
| **Drill Session** | `H` | Reveal / hide **Hint** |
| **Drill Session** | `B` | Toggle **Star / Bookmark** |
| **Drill & Mock Session** | `G` | Toggle **Flag for Review** |
| **Drill Session** | `Enter` / `Space` | Submit answer, reveal flashcard, or advance to **Next Question** |
| **Drill Session (Ordering)** | `Backspace` | Undo the last placed ordering step |
| **Mock Exam** | `←` / `→` | Move between Previous and Next questions (RTL-aware) |

---

> **Continue Reading:** [Previous: SDTF v1 Specification](./SDTF_SPECIFICATION.md) · [Next: Build & Release](./BUILD_AND_RELEASE.md) · [Back to README](../README.md)
