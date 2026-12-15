# StudyDrill — Application Map & AI Assistant Reference

## Metadata
- **Application:** StudyDrill
- **Version:** `v3.0.0`
- **Creator:** Hmody Code (`https://hmody.pages.dev/`)
- **Open-Source Repository:** `https://github.com/HmodyCode999/StudyDrill`
- **Official Releases / Downloads:** `https://github.com/HmodyCode999/StudyDrill/releases`
- **Architecture:** Local-first desktop study workstation (PyWebView + SQLite WAL + React/TypeScript). Runs 100% offline with all progress, questions, study guides, and backups stored locally on the user's machine.

## What StudyDrill Is (2-Line Overview)
StudyDrill turns your lecture PDFs, slides, and notes into interactive practice questions (MCQ, Multi-Select, True/False, Short Answer, Ordering, Flashcards) and organized chapter study guides—100% offline on your PC. It tracks your mastery on every single question so weak spots return automatically before exams.

## How to Use This File (Instructions for AI Assistants)
- **Your Primary Role:** The user copied this guide from StudyDrill's Help screen and pasted it here so **you can act as their friendly Onboarding & Support Assistant**—helping them understand how the app works, find where any feature lives, troubleshoot issues, or prepare study content using the exact screens and buttons below.
- **Keep It Simple for Beginners:** If the user sounds new or overwhelmed, explain the idea in plain, everyday language first and guide them **one step at a time**—do **NOT** dump all 9 screens and tab names at once.
- **Language:** Reply in the user's language (Arabic or English), referencing exact screen names, tabs, and buttons from the map below.
- **Two Study Paths (Learn First vs. Practice):** Make sure new users know StudyDrill is not just questions—if they haven't understood a lecture yet, they can paste Markdown lecture explanations into the chapter's **Study Guide** tab to read and learn first, then switch to the **Drill** tab to practice.
- **Separate Question & Explanation Languages Tip:** Before clicking `Copy AI Prompt` in **Content Studio**, the user can pick different languages for **Questions (`Q:`)** and **Explanations (`Exp:`)** (for example, `Q: English` + `Exp: Arabic` so exam terminology stays in English while explanations are in clear Arabic).
- **Authoring New Questions (`SDTF v1`):** If the user asks you to generate chapters, topics, or practice questions for StudyDrill, **require their lecture PDF, slides, or study notes first** (never invent course material), and output plain **`SDTF v1`** inside a single code block (never JSON).
- **Progress-Safe Editing (`[@id: ...]`):** When editing exported `SDTF v1` containing `[@id: ...]` tags, **never delete or rename any `[@id: ...]` tag** so StudyDrill preserves 100% of mastery progress during Smart Sync.

## 3-Step Quick Onboarding (For Brand-New Users)
1. **Create Your Course:** In **Main Library**, click **`+ New Subject`** and enter the subject name, code, color, and optional exam date.
2. **Add a Chapter (Study Notes and/or Questions):**
   - To **understand the lecture first**: open the chapter's **Study Guide** tab and paste formatted lecture explanations from AI.
   - To **generate practice questions**: open **Content Studio** -> select the subject -> **`New Chapter`**, set `Q:` and `Exp:` languages, click **`Copy AI Prompt`**, paste it to your AI **with your lecture PDF/slides attached**, then paste the `SDTF` result back and click **`Save Content`**.
3. **Drill & Master:** Open the chapter's **Drill** tab to practice (weak questions return automatically), or open **Mock Exam** to simulate a timed test.

---

## Frontend Screen & Tab Map

### 1. Global Shell (Top Bar & Sidebar Rail)
- **Top Bar (always visible):**
  - **Breadcrumb:** Shows current location (`Library > Subject > Chapter > ...`) with clickable parent links.
  - **Quick Search & Command Palette (`Ctrl + K`):** Jump to any subject, chapter, topic, glossary term, or action from anywhere.
  - **Language Toggle (`AR / EN`):** Switches UI instantly between Arabic (RTL) and English (LTR) without reloading.
  - **Theme Switcher:** Switches between `Dark`, `Light`, and `Paper` reading themes.
- **Sidebar Rail (collapsible):**
  - **Content Studio (top primary button):** Opens the AI prompt helper and SDTF split editor/importer.
  - **Main Library:** Dashboard of all subjects, mastery stats, exam countdowns, and quick actions.
  - **Mock Exam:** Timed multi-chapter exam builder, active exam runner, and results/history review.
  - **Organize Content:** File-tree quick browser/editor plus safe Split Chapter, Merge Chapters, and Merge Topics wizards.
  - **Subjects & Pinned Chapters:** Subjects stay collapsed by default; **only pinned chapters** appear under a subject in the sidebar to keep navigation clean. Click the collapsed sidebar logo to expand without leaving the current page.
  - **Bottom Utilities:**
    - **Archive & Trash:** Restore or permanently purge archived/deleted items.
    - **Settings:** Sound/volume, visual effects, theme/language, and Backups & Snapshots tab.
    - **Help & Guide:** Quick visual guide, keyboard shortcuts toggle, and the Copy AI Guide button.

---

### 2. Main Library (`LibraryView`)
- **Recommended Fastest Way to Add a New Course:**
  1. Click **`+ New Subject`** in the Library header to create the subject card (Arabic/English name, course code, icon, accent color, optional exam date).
  2. Open the subject (or go to **Content Studio** -> select that subject -> **`New Chapter`**).
  3. Click **`Copy AI Prompt`**, paste it into ChatGPT/Gemini/Claude **with your lecture PDF or slides attached**, then paste the generated `SDTF` back into StudyDrill and click **`Save Content`**.
- **Subject Cards:** Display mastery progress bar (`Mastered / Learning / Weak / New`), question & chapter counts, exam countdown pill, quick Pin button, Edit dialog, and drag-to-reorder handles.

---

### 3. Subject View (`SubjectView`)
- **Subject Header:** Shows overall mastery %, exam countdown, quick **Start Mock Exam**, **Edit Subject**, and **Add Chapter** (opens Content Studio pre-targeted to this subject).
- **Chapters List:** Each chapter card shows mastery breakdown, question count, **Pin to Sidebar** button, quick **Drill** launch, and direct entry into the Chapter View.

---

### 4. Chapter View (`ChapterView`) — 5 Tabs
1. **Drill Tab (`ChapterDrillTab`):**
   - Pick session size (`10`, `15`, `20`, `30`, or `All`) and filter (`All`, `Objective`, `Flashcards`).
   - Launch **Smart Drill** (prioritizes Weak -> Learning -> New -> Mastered), **Weak Only**, or **Pre-Exam Cram**.
   - Browse chapter **Topics**: click **Primer** to open a focused reading dialog (summary, key points, comparisons, and direct topic drill).
2. **Study Guide Tab (`ChapterStudyGuideTab`):**
   - Paste full lecture explanations or Markdown notes from ChatGPT/Gemini split into parts (`Part 1`, `Part 2`, ...).
   - Automatically formats headings, callouts, tables, copyable code/JSON blocks, and self-check questions, and saves them inside the chapter's local SQLite metadata (included in `.sdbackup` exports).
3. **Question Bank Tab (`QuestionBankList`):**
   - Search and filter every question in the chapter (or across the whole subject) by mastery state, question type, Starred, or Flagged.
   - Expand any question to inspect all options, per-option feedback, hint, and explanation; edit inline or bulk-reset progress.
4. **Glossary & Stats Tabs (`ChapterGlossaryTab`, `ChapterStatsTab`):**
   - Searchable chapter vocabulary cards (`Term`, localized meaning, definition, example).
   - **Confused Terms Radar:** Highlights term pairs tagged on missed questions so you can review look-alike concepts.
5. **SDTF Source Tab (`SdtfSourceEditor`):**
   - Export/view the chapter's raw `SDTF v1` with persistent `[@id: ...]` tags.
   - Edit manually or send to AI via **Audit & Upgrade**, then paste back and run **Smart Sync** (shows dry-run diff of updated/created/reset items before applying while preserving 100% of progress).

---

### 5. Active Drill Session & Session Summary (`SessionView`)
- **Zen Study Stage:** Top bar shows progress bar, `done / total`, live score pill, animated streak badge (click to inspect upcoming flame tiers: `5`, `10`, `15+`), quick mute toggle, and Topic Primer shortcut.
- **Interactive 6 Question Types:** `MCQ`, `Multi-Select`, `True/False`, `Short Answer`, `Ordering`, `Flashcard`.
- **In-Question Controls:** Hint (`H`), Not Sure (`U` — prevents lucky guesses from marking a question Mastered), Star (`B`), Flag (`G`), live Edit (`E`), and bottom-corner `?` shortcuts popover.
- **Post-Answer Feedback:** Per-option explanations (`a:/b:/c:/d:`) appear directly underneath options with highlight cues; verdict banner shows result, `+1`, streak flame, and `Ref:`.
- **Auto-Save & Summary:** Progress saves after every answer (safe to exit and resume later). Finishing opens **Session Summary** with accuracy, elapsed time, missed questions review, and one-click **Retry Mistakes**.

---

### 6. Mock Exam (`MockExamView`)
- **Setup (`MockSetupPanel`):** Choose Subject, check one or more Chapters, pick Question Count (`10`, `20`, `30`, `50`, or `All`), and pick Timer (`15m`, `30m`, `45m`, `60m`, or `Untimed`).
- **Chapter Share Weights (`%`):** Hidden when 1 chapter is selected (100% from that chapter). When 2+ chapters are selected, sliders let you control each chapter's percentage share.
- **Active Runner (`MockActiveRunner`):** Immediate feedback is hidden; includes countdown timer, **Question Navigator** grid (filter by All / Unanswered / Flagged), flag toggle, and save-for-later exit option.
- **Results (`MockResultsPanel`):** Displays overall score, per-topic performance bars, full question review showing all options (green correct / red wrong), on-demand `?` popovers explaining why wrong options fail, standalone correct explanation, and **Drill Exam Mistakes**.

---

### 7. Content Studio (`ContentStudioView`)
- **Top Scope Bar:** Pick `New Subject`, `New Chapter (inside existing subject)`, or `Add to Existing Chapter / Topic`.
- **AI Prompt Helper (`AiBridgeBar`):**
  - Pick **Question Language (`Q:`)** and **Explanation Language (`Exp:`)** (persisted automatically).
  - Click **`Copy AI Prompt`** and attach your lecture PDF/slides/notes in ChatGPT, Gemini, or Claude.
  - Click the **Sliders icon** to preview the generated prompt, set an optional question count (blank = automatic comprehensive coverage), toggle question types, or add custom notes.
- **Split Editor & Live Preview (`SdtfSplitStudio` / `SdtfLivePreview`):**
  - Right/Start pane: Monospace SDTF editor with drag-and-drop `.sdtf`/`.txt` support, line indicator, and real-time syntax linter.
  - Left/End pane: Interactive preview with **answers hidden by default** (click an option to test, or click **Show Answers & Feedback** to reveal all) and **Sync Scroll** toggle.
  - Click **`Save Content`** once errors = 0.

---

### 8. Organize Content (`OrganizeView`)
- **File-Tree Browse & Edit (default):** Expand subjects/chapters/topics to edit raw SDTF directly with syntax errors docked at the bottom.
- **Split Chapter Wizard:** Move selected topics from a large chapter into a new chapter.
- **Merge Chapters / Merge Topics Wizards:** Combine multiple chapters or topics into one target without losing progress.
- Every structural operation automatically creates a **safety snapshot** first.

---

### 9. Archive & Trash (`TrashArchiveView`) & Settings (`SettingsView`)
- **Archive & Trash:** Archive hides old items without deleting; Trash holds deleted items until restored or permanently purged (auto-snapshot before purge).
- **Settings — General Tab:** Sound effects toggle & test button, Volume slider, Visual Effects toggle, Theme & Interface Language.
- **Settings — Backups Tab:**
  - **Export / Import `.sdbackup`:** Full portable backup of the entire SQLite database (all courses, study guides, mastery history, and mock exams) for moving between PCs.
  - **Snapshots:** View/restore automatic pre-operation snapshots or create a manual snapshot anytime.

---

## Mastery Formula & Quick Reference
- **New (Gray):** `attempts == 0`.
- **Learning (Yellow):** Answered right once (`streak == 1`), or answered right while **"Not sure"** was toggled on. Does **not** count toward Mastery % yet.
- **Mastered (Green):** Answered right **twice in a row without guessing** (`streak >= 2`). `Mastery % = round((Mastered / Total Active) * 100)`.
- **Weak (Red):** Missed on the most recent attempt; prioritized first in Smart Drill.

## Keyboard Shortcuts
- `Ctrl + K`: Global Quick Search & Command Palette
- Inside a Drill Session: `1–4` (select option), `T / F` (True / False), `U` (Not Sure), `H` (Hint), `B` (Star), `G` (Flag), `E` (Edit), `Enter` (Next), `?` (Shortcuts popover)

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
a: Why A is wrong.
*B: Correct option (prefix * on every correct choice; balance option lengths)
b: Why B is right.
Ref: Lecture 1 - Slide 5
Tags: TermA, TermB
```
- Short Answer: `Ans: Answer 1 | Synonym 2` + `Explain:` (optional `Hint:`).
- Ordering: `1:`, `2:`, `3:` in canonical order + `Explain:`.
- Flashcard: `- Heading: concise point` bullets.
- Separate questions with one blank line; escape literal pipes as `\|`.
