# StudyDrill Text Format (`SDTF v1`): Formal Specification

> **Navigation:** [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · **SDTF v1 Specification** · [User Guide](./USER_GUIDE.md) · [Build & Release](./BUILD_AND_RELEASE.md)

---

## 1. Design Philosophy & Why SDTF v1 Exists

**SDTF v1** (*StudyDrill Text Format, Version 1*, `.sdtf`) is a deterministic, human-readable, line-oriented plain-text language created specifically for StudyDrill to author, audit, share, and sync interactive study banks, both by hand and with any external LLM (ChatGPT, Claude, Gemini, or local models).

### Why Create a Dedicated Format Instead of Raw Notes, a Database, or JSON?

Every common alternative fails at least one core requirement of a modern local-first study workflow:

| Format | What It Gets Right | Where It Breaks Down for Study Banks |
|---|---|---|
| **Raw Unstructured Text** (`.txt` / plain notes) | Effortless to type and share | Cannot be reliably organized into Subjects/Chapters/Topics, parsed into interactive question types, validated for missing answers, or linked to per-question mastery progress. |
| **Raw Database** (SQLite `.db`) | Fast local queries, transactions, mastery tracking | Binary and opaque: cannot be opened in a text editor, skimmed by hand, diffed in Git, pasted into an AI prompt, or shared cleanly as a lightweight chapter file with classmates. |
| **Verbose JSON** (`.json`) | Machine-parseable structure | Wastes **~55–65% more LLM tokens** on repeated keys, quotes, and braces; breaks constantly on trailing commas, unescaped quotes (especially in mixed Arabic/English or code snippets), or truncated arrays; painful for humans to read or hand-edit. |
| **`SDTF v1`** (`.sdtf`) | **Best of all worlds** | Clean, natural plain text that humans and LLMs write reliably; compiles line-by-line with IDE-grade diagnostics (`Line:Col`, token span, fix hint); shares as a single portable `.sdtf` file (double-click to open directly in StudyDrill); syncs bidirectionally with SQLite via `[@id: ...]` tags with 100% progress preserved. |

### Core Engineering Guarantees

1. **~55–65% Lower Token Cost than JSON:** No repeated keys, braces, or escaped newlines, so an entire chapter of 30+ rich questions fits comfortably in one LLM response without truncation.
2. **Zero Bracket/Escape Fragility:** Parses line-by-line with exact 1-based line and column diagnostics, catching broken headers, star spacing (`* B:`), wrong delimiters (`A)` / `1.`), orphan feedback, and empty directives before anything touches the database.
3. **Portable Desktop Document (`.sdtf`):** Windows registers `.sdtf` as **StudyDrill Text Format (.sdtf)** with a dedicated icon so double-clicking any `.sdtf` file opens it straight in StudyDrill's Visual Direct Editor (2 MB hard cap, manual save with `mtime` conflict guard, unsaved-changes exit prompt, and one-click **Add to Library**). Plain `.txt` and `.md` files can also be inspected via Windows **Open with** in strict read-only mode.
4. **Dual-Engine Parity:** Both the Python backend ([`backend/parser/sdtf_parser.py`](../backend/parser/sdtf_parser.py)) and the TypeScript frontend live engine ([`frontend/src/engine/sdtf/`](../frontend/src/engine/sdtf/)) implement the exact same grammar, IDE diagnostics (`column`, `endColumn`, `offendingText`, `category`), SHA-256 normalization rules, and answer-length bias thresholds, continuously verified against one shared golden fixture file ([`tests/fixtures/sdtf_golden.json`](../tests/fixtures/sdtf_golden.json)) by both `pytest` and `vitest`.

---

## 2. Lexical Rules & Preprocessing

Before line-by-line parsing begins, `SDTF v1` applies deterministic preprocessing:

1. **BOM & Line Endings:** Any leading UTF-8 BOM (`\ufeff`) is stripped; `\r\n` and `\r` are normalized to `\n`.
2. **Outer Markdown Fence Stripping:** If the entire input is wrapped in a single fenced code block (e.g. ```` ```text ... ``` ```` or ```` ```sdtf ... ``` ````), the outer opening and closing fence lines are stripped automatically while preserving **exact 1-based original line numbers** (`line_offset`) in all diagnostics.
3. **Block Separation:** Consecutive question blocks are separated by **one or more blank lines** or a horizontal rule (`---` or longer).
4. **Pipe Escaping:** Structural headers (`# Subject:`, `## Chapter:`, `### Topic:`), primer directives (`Point:`, `Compare:`, `Term:`), and short-answer synonym lists (`Ans:`) use the pipe character `|` as a field delimiter. To include a literal `|` inside any field value, escape it as `\|`.
5. **Prompt Escape Prefix (`Q:`):** If a question prompt begins with a reserved keyword (such as `Summary:`, `Term:`, `Explain:`, or `A:`), prefix the first line of the prompt with `Q: ` so the parser unambiguously enters question mode. Multi-line prompts are supported before any option/body/metadata line appears.

---

## 3. Document Hierarchy & Structural Headers

An `SDTF v1` document can target any scope: a brand-new subject, a new chapter inside an existing subject, or additional topics/questions inside an existing chapter.

```text
# Subject: Display Name | English Name | COURSE_CODE | subject-id
## Chapter: Display Name | English Chapter Name | chapter-id
### Topic: Topic Title | topic-slug
```

### Header Field Resolution Rules

| Header | Supported Forms | Auto-Slug Fallback |
|---|---|---|
| `# Subject:` | `Name` <br> `Name \| subject-id` *(if 2nd part is `[A-Za-z0-9][A-Za-z0-9_-]*`)* <br> `Name \| English Name` <br> `Name \| English Name \| CODE` <br> `Name \| English Name \| CODE \| subject-id` | Slugified from `English Name` or `Name` (fallback: `subject`) |
| `## Chapter:` | `Name` <br> `Name \| chapter-id` *(if 2nd part is a valid slug)* <br> `Name \| English Name` <br> `Name \| English Name \| chapter-id` | Slugified from `English Name` or `Name` (fallback: `chapter`) |
| `### Topic:` | `Topic Title` <br> `Topic Title \| topic-slug` | Slugified from `Topic Title` (fallback: `topic`) |

- Structural headers immediately flush any open question block above them.
- Setting a new `# Subject:` resets the active chapter and topic context; setting a new `## Chapter:` resets the active topic context.
- When importing into an existing chapter from the **Quick Editor** or **Organize Studio**, `# Subject:` and `## Chapter:` are optional: emit `### Topic:` with an existing `topic-slug` (to append to that topic) or a new unique `kebab-case` slug (to create a new topic).

---

## 4. Topic Primers & Chapter Glossary Directives

Place primer and glossary directives directly under a `### Topic:` header before that topic's questions.

| Directive | Syntax | Stored Target | Notes |
|---|---|---|---|
| `Summary:` | `Summary: One concise sentence capturing the topic's core takeaway.` | `topics.primer_json.summary` | Overwrites topic summary if repeated. |
| `Point:` | `Point: Term \| Localized Meaning \| Definition \| Optional Example` | `topics.primer_json.points[]` | Accepts 1, 2 (`Term \| Def`), 3 (`Term \| Localized \| Def`), or 4 fields. |
| `Compare:` | `Compare: Concept A vs Concept B \| Core difference` <br> or `Compare: Concept A \| Concept B \| Core difference` | `topics.primer_json.compare[]` | Splits `A vs B` or `A vs. B` automatically when 2 pipe segments are given. |
| `Term:` | `Term: Term \| Localized Meaning \| Definition \| Optional Example` | `glossary` table (chapter-level) | Attached to the active `topic_slug` if inside a topic; searchable globally via `Ctrl + K`. |

> **Warning (`ORPHAN_PRIMER_DIRECTIVE`):** If `Summary:`, `Point:`, or `Compare:` appears before any `### Topic:` header, the parser emits a non-fatal warning and skips attaching the primer.

---

## 5. The 6 Question Types: Complete Grammar & Examples

StudyDrill infers the question type (`mcq`, `multi`, `tf`, `short`, `order`, `flash`) deterministically from the block's body syntax (no explicit `Type:` line is needed). For **correct** options, state the reason directly without a redundant leading `"Correct;"` prefix; reserve `"Incorrect;"` prefixes for distractors only.

### 5.1 Multiple Choice (`mcq`)

- **Options:** 2 to 8 uppercase letters `A:` through `H:` (shuffled freshly every practice session).
- **Correct Answer:** Prefix **exactly one** option with `*` (e.g., `*B:`), OR provide `Ans: B` (both may be provided if they agree).
- **Per-Option Feedback:** Optional (strongly recommended) lowercase lines `a:` through `h:` directly beneath each corresponding uppercase option.

```text
Which daemon arbitrates cluster resources across competing applications in Hadoop 2.x?
A: NameNode
a: Incorrect; NameNode manages the HDFS namespace and block metadata, not CPU/RAM scheduling.
*B: ResourceManager
b: ResourceManager is the central YARN master that schedules cluster resources and allocates Containers.
C: Secondary NameNode
c: Incorrect; Secondary NameNode only checkpoints FsImage and EditLogs periodically.
D: JobTracker
d: Incorrect; JobTracker belonged to Hadoop 1.x and was retired in YARN.
Ref: Lecture 5 - Slide 14
Tags: ResourceManager, NameNode
```

### 5.2 Multi-Select (`multi`)

- **Options:** 2 to 8 uppercase letters `A:` through `H:` (shuffled freshly every practice session).
- **Correct Answers:** Prefix **two or more** options with `*` (e.g., `*A:`, `*B:`), OR provide `Ans: A, B` (comma, space, `&`, or Arabic comma `،` separators are all accepted).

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
Ref: Lecture 5 - Slide 16
Tags: DataNode, NodeManager, ResourceManager
```

### 5.3 True / False (`tf`)

Two equivalent forms are supported and normalized to `qtype = "tf"` (option order stays fixed):

**Form 1 (Recommended, supports per-option feedback `a:` / `b:`):**
Declare exactly 2 options whose text parses as opposite boolean tokens (`True`/`False`, `صح`/`غلط`, `صواب`/`خطأ`/`خطا`):

```text
HDFS is optimized for low-latency random record updates and OLTP workloads.
A: True
a: Incorrect; HDFS follows a Write-Once-Read-Many streaming model unsuitable for random writes.
*B: False
b: Random low-latency updates require an OLTP database or HBase rather than raw HDFS.
Ref: Lecture 4 - Slide 8
```

**Form 2 (Compact, no per-option feedback):**
```text
TCP is a connection-oriented transport protocol.
Ans: True
Explain: TCP establishes a reliable session using a three-way handshake before sending application data.
```

### 5.4 Short Answer / Fill-in-the-Blank (`short`)

- Do **not** include `A:/B:` options, numbered steps, or `-` bullets.
- Provide `Ans:` with one or more accepted answers separated by `|` (case-insensitive matching at drill time).
- If `Ans:` contains a single boolean token with no `|`, it is parsed as `tf` instead of `short`.

```text
The maximum acceptable amount of data loss measured in time is called _______.
Ans: RPO | Recovery Point Objective
Hint: Think about data-loss tolerance measured in time, not service restoration speed.
Explain: RPO measures the maximum acceptable data-loss window, whereas RTO measures service recovery time.
Ref: Lecture 2 - Slide 19
Tags: RPO, RTO
```

### 5.5 Ordering (`order`)

- List 2 or more steps in their **canonical correct order** using `1:`, `2:`, `3:`, ...
- StudyDrill automatically shuffles the items during practice and validates the student's final sequence against the canonical order.

```text
Order the execution phases of a MapReduce job from start to finish:
1: Input Splits
2: Map Phase
3: Shuffle and Sort
4: Reduce Phase
Explain: Input data is split first, transformed in Map, grouped and sorted by key during Shuffle, and aggregated in Reduce.
Ref: Lecture 6 - Slide 11
```

### 5.6 Flashcards & Comparisons (`flash`)

- List 1 or more structured takeaway bullets prefixed with `- ` (conventionally `- Heading: explanation`).

```text
Compare Authentication and Authorization with concrete examples:
- Authentication: Verifies identity ("who are you?"), e.g., password login, MFA, or biometrics.
- Authorization: Enforces permissions ("what can you do?"), e.g., allowing file read while denying delete.
- Dependency: Authorization cannot run reliably until Authentication succeeds first.
Ref: Lecture 1 - Slide 9
Tags: Authentication, Authorization
```

---

## 6. Question Metadata Directives

Metadata lines are recognized **after at least one prompt line** has been parsed (so a prompt starting with `"Explain: ..."` parses cleanly as the prompt itself).

| Directive | Required? | Description | Example |
|---|---|---|---|
| `[@id: ...]` | Auto-managed | Persistent question ID fingerprint placed on the line **immediately before** the prompt during export/round-trip editing. **Never rename or delete during AI audits.** | `[@id: bd5-12]` |
| `Ans:` / `Answer:` | Conditional | Answer key for `short`, compact `tf`, or alternative/redundant verification for `mcq`/`multi`. | `Ans: RPO \| Recovery Point Objective` |
| `Explain:` | Optional | General post-answer explanation. Supports multi-line continuation on immediately following plain lines. | `Explain: ...` |
| `Hint:` | Optional | Pre-answer hint revealed on demand (`H` key in Drill). | `Hint: Focus on Layer 3.` |
| `Ref:` | Optional | Exact lecture, slide, or textbook reference. Displayed inline in the feedback banner. | `Ref: Lecture 3 - Slide 12` |
| `Tags:` | Optional | Comma-separated (` , ` or Arabic `،`) concepts; feeds the **Confused Terms Radar** whenever the question is missed. | `Tags: TCP, UDP` |
| `Source:` | Optional | Attribution or exam year tag (e.g., `Midterm 2025`, `Lab 4`). | `Source: Midterm 2025` |

---

## 7. Persistent Identity (`[@id: ...]`) & Smart Sync Semantics

When you open a chapter inside **Organize Content (Main Studio)** (`Edit in Studio`), [`backend/parser/sdtf_serializer.py`](../backend/parser/sdtf_serializer.py) exports every active question prefixed with its database primary key:

```text
[@id: is303-ch1-q04]
Which layer of the OSI model handles logical addressing and packet routing?
A: Data Link Layer
...
```

When you paste the edited or AI-audited document back and run **Smart Sync**, [`backend/services/sync_service.py`](../backend/services/sync_service.py) performs a **Dry-Run Diff** first and classifies every question using two SHA-256 hashes:

1. **`content_hash`** = `SHA-256(qtype + "\0" + normalized_prompt)`
2. **`answer_hash`** = `SHA-256(canonical_correct_answer_payload)`

### Sync Resolution Matrix

| Condition | Action | Mastery Progress (`user_progress`) |
|---|---|---|
| `[@id: X]` matches an existing question AND `answer_hash` is **unchanged** | **Update in place** (prompt wording, feedback, hint, ref, tags, distractor polish) | **100% Preserved** |
| `[@id: X]` matches an existing question AND `answer_hash` **changed** (e.g., fixed a wrong answer key) | **Update in place + Reset progress** (optional flag) | **Reset to `New`** (stale mastery invalidated) |
| No `[@id: ...]` tag, but `content_hash` matches an existing question | Matched by normalized prompt hash (flagged as duplicate warning in linter) | Preserved if updated in place |
| New question (no matching ID or hash) | **Insert** as new question | Starts as `New` (`attempts = 0`) |
| Existing question omitted from the synced document | **Soft-deleted to Trash** (recoverable; auto-snapshot created before apply) | Preserved in Trash until restored or purged |

---

## 8. Live Linter & IDE Diagnostics Reference

Every diagnostic emitted by [`parse_sdtf()`](../backend/parser/sdtf_parser.py) and [`frontend/src/engine/sdtf/parser.ts`](../frontend/src/engine/sdtf/parser.ts) carries `{ severity, code, category, line, column, endColumn, offendingText, message, hintKey }`. The SDTF Code IDE highlights exact broken token spans with wavy red/amber underlines and provides localized fix hints. **Errors block saving; warnings allow saving while alerting the author.**

### Fatal Errors (`severity: "error"`)

| Code | Category | Trigger Condition | How to Fix |
|---|---|---|---|
| `MALFORMED_HEADER` | `structure` | Broken `# Subject`, `## Chapter`, or `### Topic` header (wrong `#` level, missing `#` prefix, missing `:`, or empty title). | Use `# Subject: Name`, `## Chapter: Name`, or `### Topic: Title`. |
| `UNKNOWN_HEADER_SYNTAX` | `structure` | Unrecognized `# Heading` line that is not `Subject`, `Chapter`, or `Topic`. | Replace with `# Subject:`, `## Chapter:`, or `### Topic:`. |
| `INVALID_ID_TAG` | `syntax` | Empty `[@id:]` tag with no identifier. | Remove the tag or supply a valid question ID. |
| `MALFORMED_ID_TAG` | `syntax` | Unclosed or malformed `[@id` tag (missing `:` or closing `]`). | Format as `[@id: question-id]`. |
| `EMPTY_DIRECTIVE_VALUE` | `directive` | Any directive (`Summary:`, `Point:`, `Compare:`, `Term:`, `Ans:`, `Explain:`, `Hint:`, `Ref:`, `Tags:`, `Source:`) has no value after `:`. | Provide text after the colon or remove the empty directive line. |
| `MALFORMED_DIRECTIVE` | `directive` | Known directive is missing `:` or uses `=` / `-` instead (e.g., `Ref Slide 4`, `Ans B`, `Summary = ...`). | Add a colon directly after the keyword (`Ref: Slide 4`, `Ans: B`). |
| `ORPHAN_QUESTION_DIRECTIVE` | `directive` | Question metadata directive (`Ref:`, `Hint:`, `Tags:`, `Source:`, `Ans:`) appeared without a question prompt above it. | Write the question prompt and body first, then place the directive beneath it. |
| `MISSING_PROMPT` | `structure` | Options, `Ans:`, steps, or bullets appeared with no prompt text above them. | Add a prompt line before the body (use `Q: ` if it starts with a reserved prefix). |
| `TOO_FEW_OPTIONS` | `structure` | Choice question declares fewer than 2 options. | Provide at least `A:` and `B:`. |
| `MALFORMED_OPTION_STAR` | `syntax` | Space or extra stars before option letter (e.g., `* B:` or `**B:`). | Write `*B:` with a single `*` directly touching the letter. |
| `MALFORMED_OPTION_DELIMITER` | `syntax` | Option uses `)`, `.`, or `-` instead of `:` (e.g., `A) Text`, `*B. Text`). | Replace punctuation with a colon (`A: Text`, `*B: Text`). |
| `OPTION_LETTER_OUT_OF_RANGE` | `syntax` | Option letter outside `A:`–`H:` (e.g., `I:`). | Keep choice letters within `A:` through `H:` (max 8 options). |
| `EMPTY_OPTION_TEXT` | `syntax` | Declared option (`A:`, `*B:`) has no text after `:`. | Add option text after the colon or remove the line. |
| `INVALID_ANSWER_LETTER` | `answer` | `Ans:` references a letter outside `A–H` or an option letter not declared in the block. | Match `Ans:` to declared uppercase option letters. |
| `ANSWER_CONFLICT` | `answer` | Starred option(s) (`*A:`) disagree with `Ans: B`, or a True/False question marks both options correct. | Keep `*` and `Ans:` identical, or use only `*`. |
| `MISSING_ANSWER` | `answer` | Choice question has neither `*` nor `Ans:`, or `short` question has an empty `Ans:`. | Prefix the correct choice(s) with `*` or fill in `Ans:`. |
| `MIXED_QUESTION_SYNTAX` | `syntax` | A single block mixes incompatible body types (e.g., `A:` options with `1:` ordering steps or `-` bullets). | Separate distinct questions with a blank line. |
| `DUPLICATE_OPTION_LETTER` | `syntax` | The same uppercase option letter (e.g., two `B:` lines) appears twice in one question. | Use unique sequential letters `A:`, `B:`, `C:`, `D:`. |
| `DUPLICATE_OPTION` | `syntax` | Two options in the same question have identical normalized text. | Replace the duplicate with a distinct distractor. |
| `ORPHAN_OPTION_FEEDBACK` | `syntax` | Lowercase feedback (e.g., `e:`) has no matching uppercase option (`E:`) declared above it. | Align lowercase feedback letters with declared options. |
| `EMPTY_FEEDBACK_TEXT` | `syntax` | Lowercase per-option feedback (`a:`–`h:`) has no explanation text after `:`. | Write explanation text after the colon or remove the empty line. |
| `MALFORMED_ORDER_DELIMITER` | `syntax` | Ordering steps use `.` or `)` instead of `:` (e.g., `1. Step`, `2) Step`). | Use colon syntax (`1: Step`, `2: Step`). |
| `TOO_FEW_ORDER_ITEMS` | `structure` | Ordering question has fewer than 2 numbered steps (`1:`, `2:`). | Add at least 2 steps. |
| `EMPTY_BULLET_TEXT` | `syntax` | Flashcard bullet `-` has no text after the dash. | Provide bullet content (`- Heading: note`) or remove the line. |
| `UNRECOGNIZED_QUESTION_BLOCK` | `structure` | Incomplete text block with no options, `Ans:`, ordering steps, or flashcard bullets. | Add a valid question body or remove stray text. |
| `UNEXPECTED_LINE` | `syntax` | Unrecognized plain text appeared after options/body started (outside an `Explain:` continuation). | Prefix with a valid directive or add a blank line to start a new question. |

### Non-Fatal Warnings (`severity: "warning"`)

| Code | Trigger Condition | Rationale |
|---|---|---|
| `MALFORMED_COMPARE_DIRECTIVE` | `Compare:` line has no `|` separator between the compared terms and difference. | Ensures comparison entries render cleanly in topic primers. |
| `ANSWER_LENGTH_BIAS` | On an `mcq`, the correct option is $\ge 40$ characters, $\ge 1.6\times$ the average distractor length, AND $> 1.25\times$ the longest distractor. | Prevents students from guessing the right answer purely by picking the longest option. |
| `DUPLICATE_QUESTION` | Normalized `(qtype, prompt)` SHA-256 hash matches an earlier question in the same document or an existing database question (exempts self-edits with matching `[@id: ...]`). | Prevents accidentally importing duplicate questions. |
| `NON_CONTIGUOUS_OPTION_LETTERS` | Option letters skip a letter or do not start at `A` (e.g., `A, C, D`). | Keeps option display clean and predictable. |
| `NON_SEQUENTIAL_ORDER_NUMBERS` | Ordering step numbers are not `1, 2, ..., N`. | Ensures clear canonical ordering. |
| `DUPLICATE_OPTION_FEEDBACK` | Two lowercase feedback lines target the same option letter; the parser keeps the latest. | Prevents unintentional feedback overwrites. |
| `ORPHAN_PRIMER_DIRECTIVE` | `Summary:`, `Point:`, or `Compare:` appeared before any `### Topic:` header. | Directives must belong to a topic to be stored. |

---

## 9. AI Prompting Contract & Mandatory Source Gate

StudyDrill's built-in prompt generator ([`backend/services/prompt_builder.py`](../backend/services/prompt_builder.py) + [`backend/prompts/sdtf_guide.md`](../backend/prompts/sdtf_guide.md)) enforces five strict guardrails when generating prompts for external LLMs:

1. **Mandatory Source Material Gate (Zero Hallucination):** If the user pastes the prompt into an AI without attaching a lecture PDF, slides, or notes, the AI is instructed to **STOP immediately** and ask for the course material rather than inventing generic questions or fake `Ref:` slide numbers.
2. **Organic Topic Grouping & Configurable Question Distribution:** Topics are grouped naturally around major conceptual units (never fragmented into 1–2 question micro-topics). Authors can choose **Auto Full Coverage**, a fixed **Total Count**, **Per-Type Counts**, or **Percentage (`%`) Shares** in the **Customize AI Prompt** dialog.
3. **Independent `Q:` and `Exp:` Languages:** Default Question Language and Explanation Language live in **Settings -> General -> AI Prompt Defaults** (e.g., `English` questions with `Arabic` explanations) and can be overridden per prompt.
4. **Direct Correct-Option Feedback:** Correct option explanations (`a:`–`h:`) state the reason directly without a redundant leading `"Correct;"` prefix; `"Incorrect;"` is reserved for distractors only.
5. **Zero-JSON Single Code Block Output:** The AI outputs one clean `SDTF v1` block ready for one-click copy-paste into the **Quick Editor** or **Organize Studio**.

---

> **Continue Reading:** [Previous: Architecture](./ARCHITECTURE.md) · [Next: User Guide](./USER_GUIDE.md) · [Back to README](../README.md)
