# StudyDrill Text Format (`SDTF v1`) — Formal Specification

> **Navigation:** [Back to README](../README.md) · [Architecture](./ARCHITECTURE.md) · **SDTF v1 Specification** · [User Guide](./USER_GUIDE.md) · [Build & Release](./BUILD_AND_RELEASE.md)

---

## 1. Design Philosophy & Motivation

**SDTF v1** (*StudyDrill Text Format, Version 1*) is a deterministic, human-readable, line-oriented plain-text markup language designed specifically for authoring, auditing, and syncing interactive study banks—both by hand and with any external LLM (ChatGPT, Claude, Gemini, local models).

### Why Plain Text Instead of JSON?

1. **~55–65% Lower Token Cost:** No repeated JSON keys, quotes, braces, or escaped newlines—an entire chapter of 30 rich questions fits comfortably in a single LLM response without truncation.
2. **Zero Bracket/Escape Fragility:** LLMs frequently produce trailing commas, unescaped double quotes inside Arabic/code snippets, or truncated JSON arrays. `SDTF v1` parses line-by-line with exact 1-based line diagnostics.
3. **Human-Editable & Diff-Friendly:** Every question is a clean visual block separated by a single blank line. Diffing a chapter in Git or inspecting it in the **SDTF Source** tab is effortless.
4. **Dual-Engine Parity:** Both the Python backend ([`backend/parser/sdtf_parser.py`](../backend/parser/sdtf_parser.py)) and the TypeScript frontend live linter ([`frontend/src/utils/sdtfEngine.ts`](../frontend/src/utils/sdtfEngine.ts)) implement the exact same grammar, SHA-256 normalization rules, and answer-length bias thresholds.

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
- When importing into an existing chapter from **Content Studio**, `# Subject:` and `## Chapter:` are optional—emit `### Topic:` with an existing `topic-slug` (to append to that topic) or a new unique `kebab-case` slug (to create a new topic).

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

## 5. The 6 Question Types — Complete Grammar & Examples

StudyDrill infers the question type (`mcq`, `multi`, `tf`, `short`, `order`, `flash`) deterministically from the block's body syntax—no explicit `Type:` line is needed.

### 5.1 Multiple Choice (`mcq`)

- **Options:** 2 to 8 uppercase letters `A:` through `H:`.
- **Correct Answer:** Prefix **exactly one** option with `*` (e.g., `*B:`), OR provide `Ans: B` (both may be provided if they agree).
- **Per-Option Feedback:** Optional (strongly recommended) lowercase lines `a:` through `h:` directly beneath each corresponding uppercase option.

```text
Which daemon arbitrates cluster resources across competing applications in Hadoop 2.x?
A: NameNode
a: Incorrect; NameNode manages the HDFS namespace and block metadata, not CPU/RAM scheduling.
*B: ResourceManager
b: Correct; ResourceManager is the central YARN master that schedules cluster resources and allocates Containers.
C: Secondary NameNode
c: Incorrect; Secondary NameNode only checkpoints FsImage and EditLogs periodically.
D: JobTracker
d: Incorrect; JobTracker belonged to Hadoop 1.x and was retired in YARN.
Ref: Lecture 5 - Slide 14
Tags: ResourceManager, NameNode
```

### 5.2 Multi-Select (`multi`)

- **Options:** 2 to 8 uppercase letters `A:` through `H:`.
- **Correct Answers:** Prefix **two or more** options with `*` (e.g., `*A:`, `*B:`), OR provide `Ans: A, B` (comma, space, `&`, or Arabic comma `،` separators are all accepted).

```text
Select ALL daemons that run on Worker Nodes in a standard Hadoop 2.x cluster:
*A: DataNode
a: Correct; DataNode stores and serves actual HDFS data blocks on each worker node.
*B: NodeManager
b: Correct; NodeManager launches and monitors YARN Containers on each worker node.
C: ResourceManager
c: Incorrect; ResourceManager runs on the Master Node, not on Worker Nodes.
D: NameNode
d: Incorrect; NameNode manages HDFS metadata from the Master Node.
Ref: Lecture 5 - Slide 16
Tags: DataNode, NodeManager, ResourceManager
```

### 5.3 True / False (`tf`)

Two equivalent forms are supported and normalized to `qtype = "tf"`:

**Form 1 (Recommended — supports per-option feedback `a:` / `b:`):**
Declare exactly 2 options whose text parses as opposite boolean tokens (`True`/`False`, `صح`/`غلط`, `صواب`/`خطأ`/`خطا`):

```text
HDFS is optimized for low-latency random record updates and OLTP workloads.
A: True
a: Incorrect; HDFS follows a Write-Once-Read-Many streaming model unsuitable for random writes.
*B: False
b: Correct; random low-latency updates require an OLTP database or HBase rather than raw HDFS.
Ref: Lecture 4 - Slide 8
```

**Form 2 (Compact — no per-option feedback):**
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

When you open a chapter's **SDTF Source** tab, [`backend/parser/sdtf_serializer.py`](../backend/parser/sdtf_serializer.py) exports every active question prefixed with its database primary key:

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

## 8. Live Linter Diagnostics Reference

Every diagnostic emitted by [`parse_sdtf()`](../backend/parser/sdtf_parser.py) and [`frontend/src/utils/sdtfEngine.ts`](../frontend/src/utils/sdtfEngine.ts) carries `{ severity, code, line, message }`. **Errors block saving; warnings allow saving while alerting the author.**

### Fatal Errors (`severity: "error"`)

| Code | Trigger Condition | How to Fix |
|---|---|---|
| `INVALID_ID_TAG` | Empty `[@id:]` tag with no identifier. | Remove the tag or supply a valid question ID. |
| `MISSING_PROMPT` | Options, `Ans:`, steps, or bullets appeared with no prompt text above them. | Add a prompt line before the body (use `Q: ` if it starts with a reserved prefix). |
| `TOO_FEW_OPTIONS` | Choice question declares fewer than 2 options. | Provide at least `A:` and `B:`. |
| `INVALID_ANSWER_LETTER` | `Ans:` references a letter outside `A–H` or an option letter not declared in the block. | Match `Ans:` to declared uppercase option letters. |
| `ANSWER_CONFLICT` | Starred option(s) (`*A:`) disagree with `Ans: B`, or a True/False question marks both options correct. | Keep `*` and `Ans:` identical, or use only `*`. |
| `MISSING_ANSWER` | Choice question has neither `*` nor `Ans:`, or `short` question has an empty `Ans:`. | Prefix the correct choice(s) with `*` or fill in `Ans:`. |
| `MIXED_QUESTION_SYNTAX` | A single block mixes incompatible body types (e.g., `A:` options with `1:` ordering steps or `-` bullets). | Separate distinct questions with a blank line. |
| `DUPLICATE_OPTION_LETTER` | The same uppercase option letter (e.g., two `B:` lines) appears twice in one question. | Use unique sequential letters `A:`, `B:`, `C:`, `D:`. |
| `DUPLICATE_OPTION` | Two options in the same question have identical normalized text. | Replace the duplicate with a distinct distractor. |
| `ORPHAN_OPTION_FEEDBACK` | Lowercase feedback (e.g., `e:`) has no matching uppercase option (`E:`) declared above it. | Align lowercase feedback letters with declared options. |
| `TOO_FEW_ORDER_ITEMS` | Ordering question has fewer than 2 numbered steps (`1:`, `2:`). | Add at least 2 steps. |
| `UNRECOGNIZED_QUESTION_BLOCK` | A prompt block ended with no options, `Ans:`, ordering steps, or flashcard bullets. | Add a valid question body or remove stray text. |
| `UNEXPECTED_LINE` | Unrecognized plain text appeared after options/body started (outside an `Explain:` continuation). | Prefix with a valid directive or add a blank line to start a new question. |

### Non-Fatal Warnings (`severity: "warning"`)

| Code | Trigger Condition | Rationale |
|---|---|---|
| `ANSWER_LENGTH_BIAS` | On an `mcq`, the correct option is $\ge 40$ characters, $\ge 1.6\times$ the average distractor length, AND $> 1.25\times$ the longest distractor. | Prevents students from guessing the right answer purely by picking the longest option. |
| `DUPLICATE_QUESTION` | Normalized `(qtype, prompt)` SHA-256 hash matches an earlier question in the same document or an existing database question (exempts self-edits with matching `[@id: ...]`). | Prevents accidentally importing duplicate questions. |
| `NON_CONTIGUOUS_OPTION_LETTERS` | Option letters skip a letter or do not start at `A` (e.g., `A, C, D`). | Keeps option display clean and predictable. |
| `NON_SEQUENTIAL_ORDER_NUMBERS` | Ordering step numbers are not `1, 2, ..., N`. | Ensures clear canonical ordering. |
| `DUPLICATE_OPTION_FEEDBACK` | Two lowercase feedback lines target the same option letter; the parser keeps the latest. | Prevents unintentional feedback overwrites. |
| `ORPHAN_PRIMER_DIRECTIVE` | `Summary:`, `Point:`, or `Compare:` appeared before any `### Topic:` header. | Directives must belong to a topic to be stored. |

---

## 9. AI Prompting Contract & Mandatory Source Gate

StudyDrill's built-in prompt generator ([`backend/services/prompt_builder.py`](../backend/services/prompt_builder.py) + [`backend/prompts/sdtf_guide.md`](../backend/prompts/sdtf_guide.md)) enforces four strict guardrails when generating prompts for external LLMs:

1. **Mandatory Source Material Gate (Zero Hallucination):** If the user pastes the prompt into an AI without attaching a lecture PDF, slides, or notes, the AI is instructed to **STOP immediately** and ask for the course material rather than inventing generic questions or fake `Ref:` slide numbers.
2. **Organic Topic Grouping & Multi-Angle Coverage:** Topics are grouped naturally around major conceptual units (never fragmented into 1–2 question micro-topics). When no explicit question count is set in the **AI Bridge Bar**, the AI generates as many high-value questions as needed to cover every definition, mechanism, comparison, practical scenario, and misconception in the source material.
3. **Independent `Q:` and `Exp:` Languages:** Prompts explicitly separate **Exam / Question Language** (e.g., `English` so exam terminology matches university slides) from **Explanation Language** (e.g., `Arabic` so per-option feedback and primers are effortless to understand).
4. **Zero-JSON Single Code Block Output:** The AI outputs one clean `SDTF v1` block ready for one-click copy-paste into **Content Studio**.

---

> **Continue Reading:** [Previous: Architecture](./ARCHITECTURE.md) · [Next: User Guide](./USER_GUIDE.md) · [Back to README](../README.md)
