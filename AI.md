# StudyDrill: Application Map & AI Assistant Reference

## Metadata
- **Application:** StudyDrill
- **Version:** `v3.1.0`
- **Creator:** Hmody Code (`https://hmody.pages.dev/`)
- **Open-Source Repository:** `https://github.com/HmodyCode999/StudyDrill`
- **Official Releases / Downloads:** `https://github.com/HmodyCode999/StudyDrill/releases`
- **Architecture:** Local desktop study workstation (PyWebView + SQLite WAL + React/TypeScript). Runs 100% offline with all progress, questions, study guides, and backups stored locally on the user's machine.

## What StudyDrill Is (2-Line Overview)
StudyDrill turns your lecture PDFs, slides, and notes into interactive practice questions (MCQ, Multi-Select, True/False, Short Answer, Ordering, Flashcards) and organized chapter study guides, 100% offline on your PC. It tracks mastery on every question so weak spots return automatically before exams.

## How to Use This File (Instructions for AI Assistants)
- **Your Primary Role:** The user copied this guide from StudyDrill's Help screen so you can act as their Onboarding & Support Assistant: explain how the app works, point to exact screens and buttons, fix broken `SDTF v1` files, or prepare new study content.
- **Keep It Simple for Beginners:** If the user sounds new or overwhelmed, explain the idea in plain language first and guide them one step at a time instead of dumping all screens at once.
- **Language:** Reply in the user's language (Arabic or English), referencing exact screen names, tabs, and buttons from the map below.
- **Two Study Paths (Learn First vs. Practice):** Remind new users that StudyDrill is not only questions. If they have not understood a lecture yet, they can paste Markdown explanations into the chapter's **Study Guide** tab to read first, then switch to **Drill** to practice.
- **Separate Question & Explanation Languages:** Default **Question Language** and **Explanation Language** are set in **Settings -> General -> AI Prompt Defaults** (and can be overridden inside Quick Editor's **Customize AI Prompt** dialog), for example `English` questions with `Arabic` explanations.
- **Authoring New Questions (`SDTF v1`):** When asked to generate chapters, topics, or practice questions, require the user's lecture PDF, slides, or notes first (never invent course material), and output plain `SDTF v1` inside a single code block (never JSON).
- **Progress-Safe Editing (`[@id: ...]`):** When editing exported `SDTF v1` containing `[@id: ...]` tags, never delete or rename any `[@id: ...]` tag so StudyDrill preserves 100% of mastery progress during Smart Sync.
- **Easter Egg:** There is a hidden easter egg in one of the tabs, tied to `"We Light the Way"` and the towers at the bottom. It is said that the Greens light the Hightower beacon when calling their allies to war.

## 3-Step Quick Onboarding (For Brand-New Users)
1. **Create Your Course:** In **Main Library**, click **`+ New Subject`** and enter the subject name, code, color, and optional exam date.
2. **Add a Chapter (Study Notes and/or Questions):**
   - To **understand the lecture first**: open the chapter's **Study Guide & Terms** tab and paste formatted lecture explanations from AI.
   - To **generate practice questions**: open the subject and click **`Add Chapter`** (or click **`Add Content`** in Main Library to open the **Quick Editor**), click **`Copy AI Prompt`**, paste it to your AI **with your lecture PDF/slides attached**, then paste the `SDTF` result back and click **`Save Content`**.
3. **Drill & Master:** Open the chapter's **Drill** tab to practice (weak questions return automatically), or open **Mock Exam** to simulate a timed test.

---

## Frontend Screen & Tab Map

### 1. Global Shell (Top Bar & Sidebar Rail)
- **Top Bar (always visible):**
  - **Breadcrumb:** Shows current location (`Library > Subject > Chapter > ...`) with clickable parent links.
  - **Quick Search & Command Palette (`Ctrl + K`):** Jump to any subject, chapter, topic, glossary term, or action from anywhere.
  - *(Theme & UI Language live in **Settings -> General** to keep the top bar focused.)*
- **Sidebar Rail (collapsible):**
  - **Main Library:** Compact dashboard of subjects, daily streaks & long-term retention modal, upcoming exams, and quick actions (**`Add Content`**, **`+ New Subject`**).
  - **Mock Exam:** Timed multi-chapter exam builder, active exam runner, and results/history review.
  - **Organize Content (Main Studio):** Full file-tree studio to browse/edit any subject, chapter, topic, study guide, question bank, or glossary, drag-and-drop chapters across subjects with 100% progress preserved, and review all Flagged questions from a single alerts popover.
  - **Subjects & Pinned Chapters:** Subjects stay collapsed by default; **only pinned chapters** appear under a subject in the sidebar to keep navigation clean. Click the collapsed sidebar logo to expand without leaving the current page.
  - **Bottom Utilities:**
    - **Archive & Trash:** Restore or permanently purge archived/deleted items.
    - **Help & Guide:** Quick visual guide, keyboard shortcuts toggle, and the Copy AI Guide button.
    - **Settings (pinned to bottom footer):** Sound/volume, visual effects, theme/language, AI Prompt Defaults, and Backups & Snapshots tab.

---

### 2. Main Library (`LibraryView`)
- **Recommended Fastest Way to Add a New Course:**
  1. Click **`+ New Subject`** in the Library header to create the subject card (Arabic/English name, course code, icon, accent color, optional exam date).
  2. Open the subject and click **`Add Chapter`** (or click **`Add Content`** in Main Library to open the **Quick Editor**).
  3. Click **`Copy AI Prompt`**, paste it into ChatGPT/Gemini/Claude **with your lecture PDF or slides attached**, then paste the generated `SDTF` back into StudyDrill and click **`Save Content`**.
- **Overview & Retention Details:** Click the Overview card to inspect your **Daily Streak** (5+ answers/day, preserved even if topics/chapters are deleted), best streak, 7-day accuracy, mock average, **Long-Term Retention (24h+ recall)** vs **Short-Term Recall**, and per-subject/chapter mastery.
- **Subject Cards:** Display mastery progress bar (`Mastered / Learning / Weak / New`), question & chapter counts, exam countdown pill, quick Pin button, Edit dialog, and drag-to-reorder handles.

---

### 3. Subject View (`SubjectView`)
- **Subject Header:** Shows overall mastery %, exam countdown, **Comprehensive Review** (full-subject smart drill), **Mock Exam** (timed multi-chapter exam with chapter share weights), **Edit Subject**, and **`Add Chapter`** (opens Quick Editor pre-targeted to add a new chapter in this subject).
- **Chapters List:** Each chapter card shows mastery breakdown, question count, **Pin to Sidebar** button on the card header, 3-dots menu (**Edit in Studio**, **Edit Chapter Details**, **Export Chapter (.sdtf)**, Archive, Trash), and direct entry into the Chapter View.

---

### 4. Chapter View (`ChapterView`) (3 Tabs)
1. **Drill Tab (`ChapterDrillTab`):**
   - Pick session size (`10`, `20`, `30`, or `All`) and filter (`All`, `Objective`, `Flashcards`).
   - Launch **Smart Drill** (adaptive spaced priority: Weak > Learning > New > streak-decayed Mastered; questions aced 3+ times on first try drop sharply in subset sampling while Starred questions get a priority boost), **Pre-Exam Cram** (shuffled chapter-wide rapid drill), or **Weak Only**. *(Timed Mock Exams live at the Subject/Sidebar level.)*
   - Browse chapter **Topics**: click **Primer** for a quick reading dialog, or use the topic 3-dots menu (**Edit source**) or header **Edit in Studio** button to jump straight into `OrganizeView` at that exact chapter/topic.
2. **Study Guide & Terms Tab:**
   - Switches cleanly between **Study Guide** (Markdown notes split into parts) and **Glossary & Terms** for the chapter.
3. **Question Bank Tab (`QuestionBankExplorer`, shows red alert badge when questions are Flagged):**
   - Displays a compact **Mastery & Question Type distribution** strip at the top plus a **Flagged Review** reminder banner whenever any question is flagged for editing.
   - Starred questions always float to the top with a subtle gold highlight; bulk actions appear in a non-jumping floating bottom pill.

---

### 5. Active Drill Session & Session Summary (`SessionView`)
- **Zen Study Stage:** Top bar shows progress bar, `done / total`, live score pill, animated 5-stage streak flame starting at **3 consecutive correct answers** (`streak >= 3`; click to inspect upcoming flame tiers: `5`, `10`, `15`, `20+`), quick mute toggle, and Topic Primer shortcut.
- **Interactive 6 Question Types & Per-Session Shuffling:** `MCQ`, `Multi-Select`, and `Ordering` shuffle option order freshly every session so students learn concepts instead of positions (`True/False`, `Short Answer`, and `Flashcards` stay fixed).
- **In-Question Controls:** Hint (`H`), Not Sure (`U`, prevents lucky guesses from marking a question Mastered), Star (`B`), bottom-corner **Flag (`G`)** next to the clickable keyboard shortcuts button (inline editing is intentionally disabled during active solving so you flag items and edit them afterward in Question Bank or Organize Studio).
- **Post-Answer Feedback:** Per-option explanations (`a:/b:/c:/d:`) appear directly underneath options with highlight cues; verdict banner shows result, `+1`, streak flame, and `Ref:`.
- **Auto-Save & Summary:** Progress saves after every answer (safe to exit and resume later). Finishing opens **Session Summary** with accuracy, elapsed time, missed questions review, and one-click **Retry Mistakes**.

---

### 6. Mock Exam (`MockExamView`)
- **Setup (`MockSetupPanel`):** Choose Subject, check one or more Chapters, pick Question Count (`10`, `20`, `30`, `50`, or `All`), and pick Timer (`15m`, `30m`, `45m`, `60m`, or `Untimed`).
- **Chapter Share Weights (`%`):** Hidden when 1 chapter is selected (100% from that chapter). When 2+ chapters are selected, sliders let you control each chapter's percentage share.
- **Active Runner (`MockActiveRunner`):** Immediate feedback is hidden; includes countdown timer, **Question Navigator** grid (filter by All / Unanswered / Flagged), flag toggle, and save-for-later exit option.
- **Results (`MockResultsPanel`):** Displays overall score, per-topic performance bars, full question review showing all options (green correct / red wrong), on-demand `?` popovers explaining why wrong options fail, standalone correct explanation, and **Drill Exam Mistakes**.

---

### 7. Quick Editor (`ContentStudioView`)
- **Purpose:** Fast editor for adding a new chapter/package from **Main Library** (**Add Content**) or adding a new chapter inside a subject (**Add Chapter**). For editing existing chapters/topics, use **Organize Content (Main Studio)** via **Edit in Studio**.
- **Streamlined Header Bar & Scope Picker:** Pick `Home (General)` (standalone chapters auto-group under the default `General` subject), an existing Subject, Chapter, or Topic from the header pill. Open the collapsible **Library Tree** to drag and drop chapters between subjects with 100% progress preserved, or click the header `+` button to add a quick single question.
- **Compact AI Prompt Helper (`AiBridgeBar`):**
  - Default **Question Language** and **Explanation Language** are configured in **Settings -> General -> AI Prompt Defaults**.
  - Click **`Copy AI Prompt`** directly in the header, or click the **Sliders icon** to customize languages, pick question types, choose distribution (**Auto Full / Total / Per-Type Counts / Percentages `%`**), and add extra notes.
- **Visual Direct Editor, Terminal Problems Drawer & Bottom Status Bar (`SdtfSplitStudio`):**
  - **Ghost Example:** When empty, the SDTF editor shows a faded full-format example of all 6 question types that disappears as soon as you type or paste.
  - **Visual-First Direct Editing:** Pasting valid `SDTF` or opening/dropping an `.sdtf` file switches directly into the final exam-style **Visual Direct Editor**. Answers stay hidden by default until **Show Answers & Feedback** is enabled in the bottom status bar, double-clicking a card in Test Preview unlocks single-card inline editing, and edited cards highlight in yellow.
  - **Single Split Toggle & Slim Terminal Drawer:** Use the single bottom-bar button to switch between **Direct Edit** and **Split Editor** (with exact sub-line jumping on options/feedback/Hint/Explain, line-anchored Sync Scroll, and exact line/column jumping from the collapsible terminal Problems drawer).
  - Click **`Save Content`** once errors reach `0`.

### 7.1 External `.sdtf` Workspace & Read-Only `.txt` / `.md` Opening (`ExternalFileView`)
- **OS File Association (Windows):** StudyDrill registers `.sdtf` as **StudyDrill Text Format (.sdtf)** with a custom document icon so double-clicking any `.sdtf` file opens it directly inside StudyDrill (or via `Ctrl + K` -> **Open External `.sdtf` File**). Startup automatically refreshes Windows paths if the StudyDrill folder moves.
- **Read-Only `.txt` and `.md` via "Open with":** StudyDrill appears in Windows **Open with** for `.txt` and `.md` without replacing your default editor. Those files open **Read-only** so StudyDrill never overwrites them: valid SDTF content renders normally, non-SDTF text shows syntax diagnostics, and you can use **Save As (.sdtf)** or **Add to Library** to keep a copy.
- **Visual Editing + Manual Save with Conflict Guard (`.sdtf`):** `.sdtf` files open in Visual Direct Edit mode (up to 2 MB hard cap) with **manual save** (`Save` or `Ctrl + S`), `mtime` conflict protection if modified outside StudyDrill, and an unsaved-changes confirmation dialog before leaving the tab or closing the app. Internal database chapters edited in **Organize Studio** auto-save safe wording/addition edits automatically.
- **Add to Library:** Click **`Add to Library`** to import an independent copy into **Home (General)**, any existing **Subject** (new chapter or append to existing chapter), or a new Subject without touching the external file.

---

### 8. Organize Content / Main Studio (`OrganizeView`)
- **File-Tree Explorer & Inline Editor:** Expand multiple subjects and chapters at the same time (starts collapsed on fresh entry, or opens directly to a targeted chapter/topic), drag and drop chapters across subjects with 100% progress preserved, inspect global **Flagged Review Alerts**, and edit SDTF (Visual Direct Edit or Split Code, with compact **AI Audit** dropdown and **Export .sdtf**), Study Guides, Question Bank, or Glossary directly with syntax errors docked at the bottom of the tree.

---

### 9. Archive & Trash (`TrashArchiveView`) & Settings (`SettingsView`)
- **Archive & Trash:** Archive hides old items without deleting; Trash holds deleted items until restored or permanently purged (auto-snapshot before purge).
- **Settings (General Tab):** Sound effects toggle & test button, Volume slider, Visual Effects toggle, Theme & Interface Language, and **AI Prompt Defaults** (default Question & Explanation languages). (`.sdtf` OS file association runs automatically on every launch.)
- **Settings (Backups Tab):**
  - **Export / Import `.sdbackup`:** Full portable backup of the entire SQLite database (all courses, study guides, mastery history, and mock exams) for moving between PCs.
  - **Snapshots:** View/restore automatic pre-operation snapshots or create a manual snapshot anytime.

---

## Mastery Formula & Quick Reference
- **New (Gray):** `attempts == 0`.
- **Learning (Yellow):** Answered right once (`streak == 1`), or answered right while **"Not sure"** was toggled on. Does **not** count toward Mastery % yet.
- **Mastered (Green):** Answered right **twice in a row without guessing** (`streak >= 2`). `Mastery % = round((Mastered / Total Active) * 100)`.
- **Weak (Red):** Missed on the most recent attempt; prioritized first in Smart Drill.

## Keyboard Shortcuts
All keyboard shortcuts work on both Arabic and English Windows keyboard layouts.
- `Ctrl + K`: Global Quick Search & Command Palette
- `Ctrl + S`: Manual save in Quick Editor and External `.sdtf` Workspace
- Inside a Drill Session: `1-4` (select option, including `1`/`2` for True/False and Flashcards), `U` (Not Sure), `H` (Hint), `B` (Star), `G` (Flag), `Enter` or `Space` (Next / Reveal), `Backspace` (undo step in Ordering)
- Inside a Mock Exam: `1-4` (select answer), `Left / Right Arrow` (Previous / Next question, RTL-aware), `G` (Flag for review)

## Minimal SDTF v1 Syntax Cheat-Sheet
```text
# Subject: Display Name | English Name | CODE | subject-id
## Chapter: Display Name | English Name | chapter-id
### Topic: Topic Title | topic-slug
Summary: Concise one-line takeaway.
Point: Term | Localized Meaning | Short definition | Optional example
Compare: Term A vs Term B | Core difference in one line
Term: Term | Localized Meaning | Definition | Optional example

Question prompt?
A: Distractor option
a: Incorrect; explain why A is wrong.
*B: Correct option (prefix * on every correct choice; balance option lengths)
b: Explain directly why B is right (no redundant "Correct;" prefix).
Ref: Lecture 1 - Slide 5
Tags: TermA, TermB
```
- Short Answer: `Ans: Answer 1 | Synonym 2` + `Explain:` (optional `Hint:`).
- Ordering: `1:`, `2:`, `3:` in canonical order + `Explain:`.
- Flashcard: `- Heading: concise point` bullets.
- Separate questions with one blank line; escape literal pipes as `\|`.

## SDTF v1 Syntax Troubleshooting (When Users Paste Errors)
If a user pastes an error code from StudyDrill's Problems drawer or asks why a file will not save, fix the exact rule below:
- `MALFORMED_HEADER` / `UNKNOWN_HEADER_SYNTAX`: Headers must start with `# Subject:`, `## Chapter:`, or `### Topic:` (not plain `Subject:` or `####`).
- `MALFORMED_OPTION_STAR`: Put `*` directly before the letter with no space (`*B: text`, never `* B:` or `**B:`).
- `MALFORMED_OPTION_DELIMITER` / `OPTION_LETTER_OUT_OF_RANGE`: Options use uppercase `A:` through `H:` with a colon (not `A)` or `A.` and never `I:`+); ordering uses `1:`, `2:` (not `1.`).
- `MISSING_ANSWER` / `ANSWER_CONFLICT` / `TOO_FEW_OPTIONS`: Choice questions need at least 2 options and at least one `*` (or matching `Ans:`). True/False cannot have 2 stars.
- `ORPHAN_OPTION_FEEDBACK` / `EMPTY_FEEDBACK_TEXT`: Lowercase `a:`–`h:` feedback must match a declared uppercase option above it and include text after `:`.
- `EMPTY_DIRECTIVE_VALUE` / `MALFORMED_DIRECTIVE`: Directives (`Ref:`, `Hint:`, `Explain:`, `Tags:`, `Source:`, `Summary:`, `Point:`, `Compare:`, `Term:`, `Ans:`) require a colon and a non-empty value after it.
- `ORPHAN_QUESTION_DIRECTIVE` / `ORPHAN_PRIMER_DIRECTIVE`: Question directives (`Ref:`, `Hint:`, `Explain:`, `Tags:`) must sit inside a question block; primer directives (`Summary:`, `Point:`, `Compare:`, `Term:`) must come after a `### Topic:` header.
- `MALFORMED_COMPARE_DIRECTIVE`: `Compare:` requires a `|` separator (`Compare: X vs Y | core difference`).
- `MIXED_QUESTION_SYNTAX` / `UNRECOGNIZED_QUESTION_BLOCK`: Never mix MCQ options (`A:`), ordering (`1:`), and flashcard bullets (`- `) in one question; every question block needs a prompt plus a valid body, separated from other blocks by a blank line.
- `MALFORMED_ID_TAG` / `INVALID_ID_TAG`: Sync tags must follow `[@id: some-id]` with both brackets and a non-empty ID.
