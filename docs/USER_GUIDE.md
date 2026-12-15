# StudyDrill v3.0 — Complete User Guide

> **Navigation:** [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · [SDTF v1 Specification](./SDTF_SPECIFICATION.md) · **User Guide** · [Build & Release](./BUILD_AND_RELEASE.md)

---

## 1. Welcome & Core Study Workflow

**StudyDrill** is a 100% offline, local-first desktop study workstation. Everything—subjects, chapters, lecture study guides, question banks, mastery history, mock exam results, and safety snapshots—stays on your computer in a fast SQLite WAL database with zero accounts, subscriptions, or cloud lock-in.

### The Fastest 3-Step Workflow (From Lecture PDF to Mastery)

1. **Create a Subject:** In **Main Library**, click **`+ New Subject`** and fill in the subject name (Arabic and/or English), course code (e.g., `IT304`), accent color, and optional exam date.
2. **Add a Chapter (Notes and/or Questions):**
   - **Learn First (Optional):** Open the chapter's **Study Guide** tab and paste Markdown lecture explanations from ChatGPT, Claude, or Gemini split into readable parts (`Part 1`, `Part 2`, ...).
   - **Generate Practice Questions:** Open **Content Studio** -> select your subject -> **`New Chapter`** -> pick your **Question Language (`Q:`)** and **Explanation Language (`Exp:`)** -> click **`Copy AI Prompt`** -> paste it into your preferred AI **with your lecture PDF or slides attached** -> copy the returned `SDTF v1` block back into StudyDrill and click **`Save Content`**.
3. **Drill & Simulate Exams:** Practice inside the chapter's **Drill** tab (weak questions return automatically until mastered), then test yourself across multiple chapters in **Mock Exam**.

> **Feeling lost at any time?** Open **Help & Guide** in the bottom of the sidebar and click the **Copy AI Guide** button. Paste it into ChatGPT, Claude, or Gemini and ask anything in Arabic or English—the AI receives the complete map of StudyDrill's screens and buttons to guide you step by step.

---

## 2. Global Navigation & Workspace Controls

### Top Bar (Always Available)

| Control | Function |
|---|---|
| **Breadcrumb Trail** | Displays your exact location (`Library > Subject > Chapter > ...`) with clickable parent links. |
| **Quick Search & Command Palette (`Ctrl + K`)** | Instantly search across all subjects, chapters, topics, glossary terms, and global actions from anywhere in the app. |
| **Language Toggle (`AR / EN`)** | Switches the entire interface between **Arabic (RTL)** and **English (LTR)** instantaneously without reloading or losing your place. |
| **Theme Switcher** | Cycles between **Light**, **Dark**, and **Paper** (warm low-glare reading theme). |

### Collapsible Sidebar Rail

- **Content Studio** *(Primary Top Action)*: Import/paste `SDTF v1`, generate context-aware AI prompts, or create empty subjects/chapters manually.
- **Main Library**: Course dashboard with mastery rings/bars, exam countdowns, and drag-to-reorder subject cards.
- **Mock Exam**: Timed multi-chapter exam builder, active exam runner, and historical exam analytics.
- **Organize Content**: File-tree quick editor plus safe Split Chapter, Merge Chapters, and Merge Topics wizards.
- **Subjects & Pinned Chapters**:
  - Subjects stay cleanly collapsed by default and remember their expanded/collapsed state across restarts.
  - Only **pinned chapters** appear beneath a subject in the sidebar to keep navigation uncluttered. Click the **Pin** icon on any chapter card or in the chapter header to pin/unpin it.
  - Clicking the StudyDrill emblem when the sidebar is collapsed expands the sidebar without navigating away from your current view.
- **Bottom Utility Bar**:
  - **Archive & Trash**: Restore or permanently purge archived and deleted items.
  - **Settings**: Audio/volume, visual effects, language/theme, and **Backups & Snapshots**.
  - **Help & Guide**: Visual quick-start guide, keyboard shortcut badges toggle, Copy AI Guide button, and app release links.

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

## 4. Chapter View — The 5 Specialized Tabs

Opening any chapter from **Main Library** or **Subject View** presents 5 focused tabs:

### 4.1 Drill Tab (`ChapterDrillTab`)

- **Session Configuration:** Choose session size (`10`, `15`, `20`, `30`, or `All`) and filter (`All`, `Objective`, or `Flashcards`).
- **3 Launch Modes:**
  1. **Smart Drill:** Orders questions automatically by learning priority: **Weak -> Learning -> New -> Mastered**.
  2. **Weak Only:** Focuses exclusively on red (missed) questions until cleared.
  3. **Pre-Exam Cram:** High-density rapid review across the chapter.
- **Topic Cards & Primers:** Every topic inside the chapter displays its own mastery bar, a **Primer** button (opens a focused modal with the topic's `Summary`, `Points`, and `Comparisons`, plus a one-click **Drill This Topic** button), and quick topic launch.

### 4.2 Study Guide Tab (`ChapterStudyGuideTab`)

- Designed for **understanding a lecture before drilling**.
- Paste formatted Markdown notes or AI-generated explanations split into organized parts (`Part 1`, `Part 2`, ...).
- StudyDrill automatically cleans up pasted AI artifacts (such as external image carousel URLs), renders structured headings, callouts, tables, copyable code/JSON blocks, and inline self-check questions in the active theme.
- Saved directly inside the chapter's SQLite metadata—automatically included in `.sdbackup` exports and safety snapshots.

### 4.3 Question Bank Tab (`QuestionBankList`)

- Browse, search, and filter every question in the chapter (or across the entire subject) by mastery state (`Weak`, `Learning`, `Mastered`, `New`), question type (`MCQ`, `Multi-Select`, `True/False`, `Short`, `Ordering`, `Flashcard`), **Starred**, or **Flagged**.
- Expand any card to inspect all options, per-option feedback (`a:/b:/c:/d:`), hint, reference, and tags.
- Edit any question inline or reset progress selectively.

### 4.4 Glossary & Stats Tabs (`ChapterGlossaryTab` & `ChapterStatsTab`)

- **Glossary:** Searchable chapter vocabulary cards showing each term, localized meaning, precise definition, and concrete example.
- **Confused Terms Radar:** Automatically correlates `Tags:` on questions you missed, surfacing look-alike concept pairs (e.g., `RPO` vs `RTO`, `NameNode` vs `ResourceManager`) so you know exactly which distinctions cost you exam points.

### 4.5 SDTF Source Tab (`SdtfSourceEditor`)

- View or copy the entire chapter serialized in `SDTF v1` with persistent `[@id: ...]` fingerprints.
- Use **Audit & Upgrade** to copy an AI audit prompt + source block, send it to ChatGPT/Claude/Gemini to enrich per-option feedback or fix distractor bias, paste the result back, and run **Smart Sync**.
- **Smart Sync** always previews a dry-run diff (`Updated`, `Created`, `Reset`, `Moved to Trash`) and creates an automatic safety snapshot before applying changes—preserving 100% of mastery history for untouched answer keys.

---

## 5. Active Drill Session & Session Summary (`SessionView`)

### Zen Study Stage

- **Top Progress Bar:** Shows live completion (`done / total`), live score pill, animated streak counter (click the streak pill to inspect upcoming flame tiers at `5`, `10`, and `15+` consecutive correct answers), quick sound mute toggle, and a **Topic Primer** shortcut.
- **Interactive 6 Question Types:**
  - `MCQ` / `True/False`: Click an option or press `1–4` (`T`/`F` for True/False).
  - `Multi-Select`: Toggle all matching options, then submit.
  - `Short Answer`: Type your answer (case-insensitive matching against all `|`-separated synonyms).
  - `Ordering`: Drag or use arrow controls to arrange shuffled steps into canonical order.
  - `Flashcard`: Reveal structured takeaway bullets and self-grade (`Knew It` / `Need Review`).
- **BiDi / RTL Clarity:** Mixed Arabic/English questions automatically lock option letter badges (`A`, `B`, `C`, `D`) to the question's base direction while rendering Arabic per-option explanations naturally underneath with animated highlight cues.
- **Inline Reference & Verdict Banner:** After answering, the verdict banner displays result status, `+1` point badge, and `Ref:` inline (when no separate general explanation block is needed) for minimal eye movement.
- **Auto-Save & Resume:** Every answered question is persisted immediately to SQLite. Exiting mid-session lets you click **Resume Session** later from the exact question.
- **Session Summary:** Displays accuracy %, elapsed time, first-attempt correct count, a full review list of every missed question with its correct answer and explanation, and a one-click **Retry Session Mistakes** button.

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

## 7. Content Studio (`ContentStudioView`)

Content Studio is the fastest way to author or import `SDTF v1` content:

1. **Top Scope Bar:** Choose `New Subject`, `New Chapter (inside existing subject)`, or `Add to Existing Chapter / Topic`.
2. **AI Bridge Bar:**
   - Select **Question Language (`Q:`)** and **Explanation Language (`Exp:`)** independently (saved automatically).
   - Click **`Copy AI Prompt`** and paste it into ChatGPT, Claude, or Gemini **with your lecture PDF or slides attached**.
   - Click the **Sliders** button to inspect the full generated prompt, optionally cap the question count (leave blank for automatic comprehensive coverage), toggle specific question types, or add custom instructions.
3. **Split-Screen Editor & Interactive Preview:**
   - **Editor Pane:** Monospace `SDTF v1` editor supporting drag-and-drop `.sdtf`/`.txt` files, line counter, and instant linter diagnostics (errors block save; warnings allow save).
   - **Live Preview Pane:** Renders every parsed question, topic primer, and glossary term in real time. **Answers are hidden by default** so you can self-test right inside the preview, with a toolbar toggle to **Show/Hide Answers & Feedback** and a **Sync Scroll** toggle to lock editor and preview scrolling together.
   - Click **`Save Content`** once errors reach `0`.

---

## 8. Organizing Content, Archive/Trash & Backups

### 8.1 Organize Content (`OrganizeView`)

- **File-Tree Quick Editor (Default):** Expand subjects, chapters, and topics in a clean tree to inspect or edit raw `SDTF` inline with syntax diagnostics docked at the bottom.
- **3 Safe Structural Wizards:**
  1. **Split Chapter:** Select topics from a large chapter (or click **Select Second Half**) and move them into a new chapter.
  2. **Merge Chapters:** Choose one **Target Chapter** and one or more **Source Chapters** to combine into it, then Archive (recommended) or Trash the empty sources.
  3. **Merge Topics:** Combine multiple topics inside the same chapter into a single target topic.
- **Safety Guarantee:** Every split/merge automatically creates a pre-operation SQLite snapshot and preserves **100% of question mastery progress**.

### 8.2 Archive & Trash (`TrashArchiveView`)

- **Archive:** Hides finished or old subjects/chapters/topics from your active dashboard without deleting anything; restore anytime in one click.
- **Trash:** Soft-deleted items wait safely in Trash until restored or permanently purged. Permanent purging also triggers an automatic pre-operation safety snapshot.

### 8.3 Settings, Backups & Snapshots (`SettingsView`)

- **General Tab:** Toggle sound effects, test audio cues, adjust master volume, toggle visual effects, and change UI language/theme.
- **Backups Tab:**
  - **Portable `.sdbackup` Export / Import:** Exports your entire SQLite database (all subjects, chapters, study guides, primers, questions, glossary, mastery progress, and mock exam history) into a single `.sdbackup` file to transfer between computers or store safely.
  - **Automatic & Manual Snapshots:** View timestamped safety snapshots created before destructive/structural operations, create a manual snapshot anytime, or restore any snapshot in one click.

---

## 9. Keyboard Shortcuts Reference

Inline keyboard shortcut badges are **hidden by default** to keep the study screen calm and distraction-free, but **every shortcut works immediately** when pressed. Toggle inline badges anytime from **Help & Guide** or the `?` button in the bottom corner of a Drill Session.

| Context | Shortcut | Action |
|---|---|---|
| **Global (Anywhere)** | `Ctrl + K` | Open Quick Search & Command Palette |
| **Drill Session** | `1` – `4` | Select option `A` – `D` |
| **Drill Session** | `T` / `F` | Select `True` / `False` on True/False questions |
| **Drill Session** | `U` | Toggle **Not Sure** (prevents lucky-guess mastery inflation) |
| **Drill Session** | `H` | Reveal / hide **Hint** |
| **Drill Session** | `B` | Toggle **Star / Bookmark** |
| **Drill Session** | `G` | Toggle **Flag for Review** |
| **Drill Session** | `E` | Open live **Edit Question** dialog |
| **Drill Session** | `Enter` | Submit answer / Advance to **Next Question** |
| **Drill Session** | `?` | Open the **Keyboard Shortcuts** popover |

---

> **Continue Reading:** [Previous: SDTF v1 Specification](./SDTF_SPECIFICATION.md) · [Next: Build & Release](./BUILD_AND_RELEASE.md) · [Back to README](../README.md)
