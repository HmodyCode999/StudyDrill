# StudyDrill v3.1: Complete Application Guide & SDTF v1 Specification

> **Purpose:** This document serves two roles whenever a user shares it with an AI assistant (ChatGPT, Claude, Gemini, etc.):
> 1. **Part A: Complete Application & User Guide:** Explains every screen, workflow, mastery calculation, mock-exam rule, organization studio, backup mechanism, and shortcut in **StudyDrill v3.1**, so the AI can accurately help users navigate and troubleshoot the app in any language (Arabic or English).
> 2. **Part B: Canonical `SDTF v1` Content Authoring & Audit Specification:** Enables the AI to generate or upgrade exam-grade questions, topic primers, and glossary terms in token-efficient plain text (`SDTF v1`) ready for instant import or progress-preserving Smart Sync.

---

# Part A: StudyDrill v3.1 Application & User Guide

## A.1 What StudyDrill Is & How Data Is Stored
- **Local Desktop Study App:** StudyDrill runs natively on the user's computer (PyWebView desktop window + local SQLite WAL database). Zero cloud account or internet connection is required during study.
- **Content Hierarchy:**
  1. **Subject** (e.g., Information Security `IT304`, Introduction to Big Data `IS303`)
  2. **Chapter** (e.g., Chapter 1, Chapter 4, Practical Labs)
  3. **Topic** (sub-sections inside a chapter, each with optional Summary, Key Points, Comparisons, and Questions)
  4. **Question** (6 supported types: MCQ, Multi-Select, True/False, Short Answer, Ordering, Flashcard)
  5. **Glossary Term** (searchable vocabulary definitions attached to a chapter)
- **Themes & Languages:** Switch instantly between **Arabic (RTL)** and **English (LTR)** and between **Light**, **Dark**, and **Paper** themes in **Settings -> General**.

## A.2 Sidebar Navigation & Pinning
The sidebar on the side of the window provides direct access to every major section:
1. **Main Library**: Compact overview dashboard with persistent daily streak and long-term retention details, exam countdowns, Mock Exam launcher, **Add Content** (Quick Editor), and drag-to-reorder Subject cards.
2. **Mock Exam**: Configure and take timed multi-chapter exams simulating real exam conditions.
3. **Organize Content (Main Studio)**: Full file-tree workspace to browse and edit subjects, chapters, topics, SDTF source, Study Guides, Question Bank, and Glossary, move chapters across subjects via drag-and-drop, and inspect Flagged Review Alerts.
4. **Subjects & Pinned Chapters**:
   - Subjects stay cleanly collapsed by default and remember their expand/collapse state across restarts.
   - To keep the sidebar uncluttered as chapters grow, **only chapters pinned by the user** appear underneath a subject in the sidebar.
   - To pin or unpin a chapter: click the **Pin** icon on any chapter card inside a Subject, or click **Pin to Sidebar** in a Chapter's header.
   - Clicking the collapsed sidebar logo button expands the sidebar without leaving the current page.
5. **Bottom Utility Section**:
   - **Archive & Trash**: View, restore, or permanently purge archived and deleted items.
   - **Help & Guide**: Built-in in-app guide covering workflow, mastery colors, mock exam weights, keyboard shortcut preferences, and the Copy AI Guide button.
   - **Settings (pinned to footer)**: Theme, UI Language, AI Prompt Defaults, sound/effects, and **Backups & Snapshots** (`.sdbackup` export/import).

## A.3 How Mastery Levels & Points Are Calculated
Every question tracks the student's performance (`attempts`, `correct`, `wrong`, `streak`, `last_result`). StudyDrill classifies every question into exactly one of **4 mastery states**:

1. **New (Gray)** (`attempts == 0`)
   - The question has never been answered yet.
2. **Learning (Yellow)** (`streak == 1` OR `correct > 0` and `wrong == 0` with `streak < 2`)
   - **What the yellow "Learning" badge means:** The student answered the question correctly **once** (needs one more consecutive confident correct answer to prove retention), OR answered correctly while marking **"Not sure"** (which does not increment the mastery streak so lucky guesses are not counted as mastered).
3. **Mastered (Green)** (`streak >= 2`)
   - Answered correctly **twice in a row with confidence** (without marking "Not sure").
   - A subject's or chapter's **Mastery Percentage (`%`)** is calculated as:
     `Mastery % = round((Mastered Questions / Total Active Questions) * 100)`.
   - Only **Mastered** questions count toward Mastery %; **Learning (Yellow)** questions are in progress and turn Green on the next confident correct answer.
4. **Weak (Red)** (Answered wrong on the most recent attempt, `streak == 0` after at least one attempt)
   - Weak questions are automatically prioritized in **Smart Drill** and **Weak Review** sessions until the student answers them correctly.

### Extra Question Flags
- **Star / Bookmark (`B`):** Save important or tricky questions; Starred questions float to the top of the Question Bank with a gold highlight and get a priority boost in Smart Drill.
- **Flag for Review (`G`):** Located in the bottom corner next to the `?` keyboard button during sessions; marks questions whose wording or answer key needs editing later and surfaces red alert badges on the chapter's Question Bank tab and Organize Studio.
- **Not Sure (`U`, During Practice):** Tell StudyDrill that the answer was a guess. Even if correct, the question stays **Learning (Yellow)** instead of jumping straight to Mastered.

## A.4 Study Modes Explained Step-by-Step

### 1. Chapter View (3 Focused Tabs: Drill, Study Guide & Terms, Question Bank)
- Open a Subject -> click a Chapter -> choose session size (`10`, `20`, `30`, or `All`) and question filter (`All`, `Objective`, `Flashcards`).
- Click **Start Smart Drill** (adaptive priority: Weak > Learning > New > streak-decayed Mastered; questions aced 3+ times on first try drop sharply in subset sampling), **Weak Only**, or **Pre-Exam Cram** (shuffled chapter-wide rapid drill).
- Click **Primer** on any topic to open a focused reading dialog with summary, key points, comparisons, and a direct button to drill that topic.
- Open the **Study Guide & Terms** tab inside any Chapter to switch between Markdown Study Guides (`Part 1`, `Part 2`, ...) and the Chapter Glossary. StudyDrill strips external image artifacts, renders headings, callouts, tables, copyable code/JSON blocks, and embedded self-check blocks in the active theme, and stores them inside SQLite.
- Open the **Question Bank** tab (shows a red alert badge when questions are Flagged) to see the mastery & question-type summary strip, review flagged items, search/filter the chapter's questions, or run bulk actions from the floating bottom pill.
- **During a Session:**
  - `MCQ`, `Multi-Select`, and `Ordering` options shuffle freshly on every session so students learn concepts rather than option positions.
  - Correct answers trigger tactile visual feedback (animated badge pop, floating `+1`, and an animated streak flame starting at **3 consecutive correct answers**).
  - Sessions auto-save after every answer so you can exit and click **Resume Session** later from the exact question.

### 2. Mock Exam & Chapter Share Weights
- Open **Mock Exam** from the sidebar or from a Subject header (**Mock Exam**).
- Select the **Subject**, check the **Chapters** to include, choose **Question Count** (`10`, `20`, `30`, `50`, or `All Available`), and pick a **Timer** (`15m`, `30m`, `45m`, `60m`, or `Open / Untimed`).
- **What the Chapter Weight / Share Slider (`%`) means:**
  - When only **1 chapter** is checked, 100% of exam questions automatically come from that chapter (no slider is shown).
  - When **2 or more chapters** are checked, a **Chapter Share** slider appears on each checked chapter so you can control how many questions are drawn from each chapter (for example: 60% from Chapter 1 and 40% from Chapter 2). StudyDrill displays the normalized percentage and approximate question count (`~N Q`) for each chapter.
- During a Mock Exam, immediate feedback is hidden until submission; you can jump freely between questions via the **Question Navigator**, flag uncertain items, and review the full breakdown by chapter and topic after submitting.

### 3. Quick Editor & Organize Studio (Two Clean Editors)
- **Quick Editor (`Add Content` from Library / `Add Chapter` from Subject):**
  - Pick the destination scope (**Home (General)**, an existing **Subject**, or a **Chapter/Topic**).
  - Use the **AI Prompt Helper** (with default Question & Explanation languages set in **Settings -> General**) to copy a prompt or customize question counts/percentages (`%`).
  - Paste the generated `SDTF v1` text into the Visual Direct Editor / Split Editor. The live linter validates syntax in milliseconds and switches valid content straight into visual editing mode. Click **Save Content** once errors = 0.
- **Organize Content / Main Studio (`Edit in Studio` from any Subject/Chapter/Topic):**
  - Expand multiple subjects and chapters in the file tree, drag and drop chapters across subjects (with an automatic safety snapshot and 100% progress preserved), check global **Flagged Review Alerts**, and edit SDTF source directly (with compact **AI Audit** dropdown, **Export .sdtf**, and progress-preserving **Smart Sync** with `[@id: ...]`).

### 4. Archive & Trash vs. Backups & Snapshots
- **Archive & Trash:**
  - **Archive** hides old subjects/chapters/topics from active study without deleting them; restore anytime in one click.
  - **Trash** holds deleted items safely until restored or permanently purged (purging also creates an automatic safety snapshot).
- **Backups (Inside Settings -> Backups):**
  - **Full Portable Backup (`.sdbackup`):** Exports the entire SQLite database (all subjects, chapters, topics, primers, questions, glossary, mastery progress, daily activity history, and mock exam history) into one portable file to transfer between PCs or keep safe.
  - **Snapshots:** View automatic pre-operation safety snapshots or create a manual snapshot / raw `.db` copy on demand, and restore any snapshot in one click.

### 5. Keyboard Shortcuts (Hidden by Default)
- To keep the study screen clean and distraction-free, keyboard shortcut badges (`1-4`, `U`, `Enter`, `Ctrl K`) are **hidden by default**.
- All shortcuts still work anytime you press them:
  - `Ctrl + K`: Open Quick Search & Command Palette from anywhere.
  - Inside a Drill Session: `1-4` (select choice), `T`/`F` (True/False), `U` (toggle Not Sure), `H` (toggle Hint), `B` (Star), `G` (Flag for review), `Enter` (Next question), `?` (open Shortcuts popover).
- Click the quiet **Keyboard** button in the bottom corner of a Drill Session (or press `?`, or visit **Help & Guide**) to view all shortcuts or turn on inline keyboard badges permanently.

---

# Part B: SDTF v1 Content Authoring & Audit Specification

> **Canonical Format:** `SDTF v1` (`StudyDrill Text Format`)
> **Note:** StudyDrill v3.1 is pure `SDTF v1` for content authoring and import. **Never output JSON** for study content.

<!-- SECTION: CORE_SPEC -->
## 1. Strict Source Gate, Coverage Policy & Output Rules

0. **Mandatory Source Material Gate (Zero Hallucination — Highest Priority for New Content):**
   - **Never invent, guess, or fabricate** a chapter, topics, lecture content, or `Ref:` slide numbers when generating new content without supplied course material.
   - Unless an existing `SDTF v1` audit source block is already embedded in the prompt, if the user has **NOT** attached a file (PDF, slides, textbook pages, or study notes) and has **NOT** pasted source material in this message or earlier in the conversation, **STOP immediately** and do **NOT** generate any `SDTF v1` output yet. Reply concisely asking the user to upload or paste their lecture/chapter material (and chapter title if not explicit in the file), then wait.
   - Only emit `Ref:` when exact lecture, slide, or page references actually exist in the supplied source material; omit `Ref:` rather than guessing numbers.
1. **Plain `SDTF v1` Only (Once Source Material Is Provided):**
   - Once the source material is provided, output valid `SDTF v1` inside a single plain-text/code block with zero conversational intro or outro. **Never output JSON.**
2. **Organic Topic Grouping & Comprehensive Multi-Angle Coverage:**
   - Group content into logical, cohesive `### Topic:` sections that naturally reflect the major conceptual units of the source material. **Do NOT fragment into tiny micro-topics** (avoid 1–2 question trivial topics; combine closely related sub-points under one well-scoped topic).
   - Unless the user explicitly requests a fixed question count, **do NOT cap output at an arbitrary small number** (such as 10 or 15 questions). For each topic, generate as many high-value questions as needed to cover **every key concept, definition, mechanism, comparison, practical scenario/application, edge case, and common misconception** from the source material—without filler or repetitive paraphrasing.
3. **Language Policy (Configurable per Task):**
   - Write question prompts, answer options, ordering steps, and accepted short answers in the requested **Exam / Question Language** (default: `English`, matching lecture and exam terminology).
   - Write per-option feedback (`a:/b:/c:/d:`), `Explain:`, `Summary:`, `Compare:`, and `Primer` definitions in the requested **Explanation / Simplification Language** (default: `Arabic` — clear academic or colloquial Arabic while keeping technical terms in English, unless another language is specified in the task header).
4. **Mandatory Per-Option Feedback (`a:/b:/c:/d:`):**
   - For every `MCQ`, `Multi-Select`, and `True / False` question, write a concise lowercase feedback line (`a:`, `b:`, `c:`, `d:`) directly beneath each uppercase option explaining **why that specific option holds or why it is a trap/distractor**.
   - **Direct Correct-Option Feedback (No Redundant Prefix):** For **correct** options, state the reason **directly** — do **NOT** start the line with `"Correct;"`, `"Right;"`, or its equivalent word in the explanation language (StudyDrill's UI already displays a green correct verdict indicator). For **incorrect** options only, you may begin with `"Incorrect;"` (or its concise equivalent in the explanation language) followed by why that distractor fails.
5. **No Answer-Length Bias (`ANSWER_LENGTH_BIAS`):**
   - Keep all options roughly balanced in length. Never make the correct option disproportionately longer or more detailed than distractors, or the live linter will flag `ANSWER_LENGTH_BIAS`.
6. **Zero Structural Errors (Rejected with Line Numbers by the Live Linter):**
   - Missing answer key (`*` or `Ans:`) -> `MISSING_ANSWER`.
   - Conflicting `*A:` and `Ans: B` -> `ANSWER_CONFLICT`.
   - Lowercase feedback without a matching uppercase option (e.g., `e:` on a 4-option question) -> `ORPHAN_OPTION_FEEDBACK`.
   - Duplicate option text within the same question -> `DUPLICATE_OPTION`.
   - Duplicate question prompt in the batch or existing bank -> `DUPLICATE_QUESTION`.
7. **Block Separation:** Separate consecutive questions with exactly one blank line.

---

## 2. Structural Headers, Primers & Glossary

### 2.1 Structural Headers (Include Only as Needed by Scope)
```text
# Subject: Display Subject Name | English Subject Name | COURSE_CODE | subject-id
## Chapter: Display Chapter Name | English Chapter Name | chapter-id
### Topic: Topic Title | topic-slug
```
- When adding inside an existing chapter: emit `### Topic:` using an existing `topic-slug` from the injected context, or introduce a short, unique `kebab-case` slug.

### 2.2 Topic Primers & Explicit Glossary Terms
Place directly under `### Topic:` before that topic's questions:
- **`Summary:`** One concise sentence capturing the topic's core takeaway.
- **`Point:`** Key primer entry:
  `Point: Term | Localized Meaning | Concise Definition | Optional Example`
- **`Compare:`** Side-by-side distinction between two easily confused concepts:
  `Compare: Concept A vs Concept B | Core difference in one clear line`
- **`Term:`** Explicit chapter glossary entry:
  `Term: Term | Localized Meaning | Precise Definition | Optional Example`

> Escaping note: if a field contains a literal pipe character `|`, escape it as `\|`.

---

## 3. Grammar for the 6 Question Types

### Type 1: Multiple Choice (`MCQ`)
- Declare sequential uppercase options `A:`, `B:`, `C:`, `D:` (up to `H:`).
- Prefix the single correct option with `*` (e.g., `*B:`).
- Provide lowercase feedback (`a:`, `b:`, `c:`, `d:`) directly below each option.

```text
Which daemon arbitrates cluster resources across all competing applications in Hadoop 2.x?
A: NameNode
a: Incorrect; NameNode manages the HDFS namespace and block metadata, not cluster CPU/RAM scheduling.
*B: ResourceManager
b: ResourceManager is the central YARN master that schedules cluster resources and allocates Containers.
C: Secondary NameNode
c: Incorrect; Secondary NameNode only checkpoints FsImage and EditLogs periodically and does not schedule jobs.
D: JobTracker
d: Incorrect; JobTracker was part of Hadoop 1.x and was retired in YARN (Hadoop 2.x).
Ref: Lecture 5 - Slide 14
Tags: ResourceManager, NameNode
```

### Type 2: Multi-Select (`Multi-Select`)
- Prefix **every** correct option with `*` (`*A:`, `*B:`), or supply a matching `Ans: A, B` line (never conflict with `*`).
- Attach lowercase per-option feedback under every option.

```text
Select ALL daemons that run on Worker Nodes in a standard Hadoop 2.x cluster:
*A: DataNode
a: DataNode stores and serves actual HDFS data blocks on each worker node.
*B: NodeManager
b: NodeManager launches and monitors YARN Containers on each worker node.
C: ResourceManager
c: Incorrect; ResourceManager runs on the Master Node, not on Worker Nodes.
D: NameNode
d: Incorrect; NameNode manages HDFS metadata from the Master Node.
```

### Type 3: True / False (`True / False`)
- Use `A: True` with `a:` and `B: False` with `b:`, marking the correct one with `*`.

```text
HDFS is suited for low-latency random record updates and OLTP workloads.
A: True
a: Incorrect; HDFS follows a Write-Once-Read-Many streaming model unsuitable for low-latency random writes.
*B: False
b: Random low-latency updates require an OLTP database or HBase rather than raw HDFS.
```

### Type 4: Short Answer / Fill-in-the-Blank (`Short`)
- Do **not** use `A:/B:` option lines.
- Put all accepted answers/synonyms on `Ans:` separated by `|` (e.g., acronym and full name).
- Include `Explain:` for post-answer clarity and optional `Hint:` for pre-answer guidance.

```text
The maximum acceptable amount of data loss measured in time is called _______.
Ans: RPO | Recovery Point Objective
Hint: Focus on data-loss tolerance measured in time, not service restoration duration.
Explain: RPO measures the maximum acceptable data-loss window, whereas RTO measures service recovery time.
```

### Type 5: Ordering (`Order`)
- List steps in the **canonical correct order** numbered `1:`, `2:`, `3:`, `4:` (StudyDrill shuffles them automatically during practice).
- Add an optional `Explain:` summarizing the sequence logic.

```text
Order the execution phases of a MapReduce job from start to finish:
1: Input Splits
2: Map Phase
3: Shuffle and Sort
4: Reduce Phase
Explain: Input data is split first, transformed in Map, grouped and sorted by key during Shuffle, and aggregated in Reduce.
```

### Type 6: Flashcards & Comparisons (`Flash`)
- List structured key takeaways as `- Heading: concise explanation` bullets.

```text
Compare Authentication and Authorization with concrete examples:
- Authentication: Verifies identity ("who are you?"), e.g., password login, MFA, or biometrics.
- Authorization: Enforces permissions ("what can you do?"), e.g., allowing file read while denying delete.
- Dependency: Authorization cannot run reliably until Authentication succeeds first.
Ref: Lecture 1 - Slide 9
```

---

## 4. Metadata Fields & Round-Trip Identity

| Directive | Purpose | Example |
|---|---|---|
| `[@id: ...]` | Persistent question identity for in-place Smart Sync — **never alter or delete** | `[@id: bd5-12]` |
| `Explain:` | General explanation (primary for `short`/`order`, optional summary for `mcq`/`tf`) | `Explain: ...` |
| `Hint:` | Optional pre-answer hint revealed on demand | `Hint: ...` |
| `Ref:` | Lecture, textbook, or slide reference | `Ref: Lecture 5 - Slide 14` |
| `Tags:` | Comma-separated confused-term pairs for the Confused Terms radar | `Tags: RPO, RTO` |

---

## 5. Full Golden Example

```text
### Topic: YARN Architecture & Resource Management | bd5-yarn
Summary: Decouples cluster resource management from data-processing logic in Hadoop 2.x.
Point: ResourceManager | Central Resource Scheduler | Arbitrates cluster CPU and RAM Containers across competing jobs | Runs on the Master Node
Compare: ResourceManager vs NodeManager | ResourceManager schedules cluster-wide resources; NodeManager enforces local container lifecycles on each worker
Term: Container | Resource Allocation Unit | Encapsulated bundle of RAM and vCores assigned by YARN to a task | 2 vCores + 4GB RAM

Which daemon arbitrates cluster resources across all competing applications in Hadoop 2.x?
A: NameNode
a: Incorrect; NameNode only manages the HDFS file tree and block metadata.
*B: ResourceManager
b: ResourceManager is the central YARN arbiter scheduling Containers across applications.
C: Secondary NameNode
c: Incorrect; Secondary NameNode only merges FsImage and EditLogs periodically.
D: JobTracker
d: Incorrect; JobTracker belonged to Hadoop 1.x and was removed in Hadoop 2.x.
Ref: Lecture 5 - Slide 14
Tags: ResourceManager, NameNode
```
<!-- END_SECTION: CORE_SPEC -->

---

<!-- SECTION: AUDIT_PROMPT -->
## 6. Quality Audit & Upgrade Prompt

When given an exported `SDTF v1` document containing `[@id: ...]` fingerprints from **StudyDrill v3.1**:

1. **Strict Identity Preservation (`[@id: ...]`):**
   - **Never delete, rename, or reorder any `[@id: ...]` tag.** StudyDrill relies on these tags to update questions in place while preserving 100% of student mastery progress.
2. **Upgrade Per-Option Feedback (`a:/b:/c:/d:`):**
   - For every `MCQ`, `Multi-Select`, or `True / False` question missing `a:`, `b:`, `c:`, `d:` lines, add concise, specific per-option feedback explaining why the correct option holds (stated directly without a leading "Correct" label) and why each distractor fails (optionally prefixed with "Incorrect" in the explanation language).
3. **Academic Rigor & Distractor Hygiene:**
   - Verify the scientific accuracy of every marked answer (`*` or `Ans:`). If an answer key is wrong, fix `*` and explain clearly in the feedback.
   - Eliminate any **Answer-Length Bias (`ANSWER_LENGTH_BIAS`)** by balancing option lengths without distorting technical accuracy.
   - Replace weak, trivial, or duplicate distractors with plausible academic alternatives.
   - Add `Tags: TermA, TermB` whenever a question tests distinguishing between commonly confused terms.
4. **Output Contract:**
   - Return the complete upgraded document in 100% valid `SDTF v1` ready to paste directly into StudyDrill's **Raw SDTF Source View**, with zero commentary outside the output block.
<!-- END_SECTION: AUDIT_PROMPT -->
