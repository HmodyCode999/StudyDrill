"""Deterministic SDTF v1 (StudyDrill Plain-Text Format) parser and validator."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from backend.db.seeder import (
    compute_answer_hash,
    compute_content_hash,
)

OPTION_LETTERS = "ABCDEFGH"

_SUBJECT_HEADER_RE = re.compile(r"^\s*#\s*Subject\s*:\s*(.+?)\s*$", re.IGNORECASE)
_CHAPTER_HEADER_RE = re.compile(r"^\s*##\s*Chapter\s*:\s*(.+?)\s*$", re.IGNORECASE)
_TOPIC_HEADER_RE = re.compile(r"^\s*###\s*Topic\s*:\s*(.+?)\s*$", re.IGNORECASE)
_MALFORMED_HEADER_RE = re.compile(
    r"^\s*(#{1,6})\s*(Subject|Chapter|Topic)(?:\s*:\s*(.*)|\s+(.*)|\s*)$",
    re.IGNORECASE,
)
_MISSING_HASH_HEADER_RE = re.compile(
    r"^\s*(Subject|Chapter|Topic)\s*:\s*(.*)$",
    re.IGNORECASE,
)
_UNKNOWN_HASH_HEADER_RE = re.compile(r"^\s*(#{1,6})\s+(.+?)\s*$")

_SUMMARY_RE = re.compile(r"^\s*Summary\s*:\s*(.+?)\s*$", re.IGNORECASE)
_POINT_RE = re.compile(r"^\s*Point\s*:\s*(.+?)\s*$", re.IGNORECASE)
_COMPARE_RE = re.compile(r"^\s*Compare\s*:\s*(.+?)\s*$", re.IGNORECASE)
_TERM_RE = re.compile(r"^\s*Term\s*:\s*(.+?)\s*$", re.IGNORECASE)
_ICON_RE = re.compile(r"^\s*Icon\s*:\s*(.+?)\s*$", re.IGNORECASE)
_COLOR_RE = re.compile(r"^\s*Color\s*:\s*(.+?)\s*$", re.IGNORECASE)
_DESC_RE = re.compile(r"^\s*Desc\s*:\s*(.+?)\s*$", re.IGNORECASE)
_GUIDE_START_RE = re.compile(r"^\s*<<<Guide\s*:\s*(.+?)\s*$", re.IGNORECASE)
_GUIDE_END_RE = re.compile(r"^\s*>>>\s*$")
_EMPTY_PRIMER_DIRECTIVE_RE = re.compile(
    r"^\s*(Summary|Point|Compare|Term)\s*:\s*$",
    re.IGNORECASE,
)
_MALFORMED_PRIMER_DIRECTIVE_RE = re.compile(
    r"^\s*(Summary|Point|Compare|Term)\s*([=\-\u2013])\s*(.*)$",
    re.IGNORECASE,
)

_ID_TAG_RE = re.compile(r"^\s*\[@id\s*:\s*(.*?)\s*\]\s*$", re.IGNORECASE)
_MALFORMED_ID_TAG_RE = re.compile(r"^\s*\[@id\b.*$", re.IGNORECASE)
_Q_PREFIX_RE = re.compile(r"^\s*Q\s*:\s*(.+)$")
_OPTION_RE = re.compile(r"^\s*(\*)?([A-H]):\s*(.*)$")
_MALFORMED_OPTION_STAR_RE = re.compile(r"^\s*(\*\s+|\*{2,}\s*)([A-H]):\s*(.*)$")
_MALFORMED_OPTION_DELIM_RE = re.compile(r"^\s*(\*)?([A-H])\s*([).\-\u2013])\s+(.+)$")
_OPTION_OUT_OF_RANGE_RE = re.compile(r"^\s*(\*)?([I-PR-Z]):\s*(.*)$")
_FEEDBACK_RE = re.compile(r"^\s*([a-h]):\s*(.*)$")
_ORDER_RE = re.compile(r"^\s*(\d+): ?(.+)$")
_MALFORMED_ORDER_DELIM_RE = re.compile(r"^\s*(\d+)\s*([).\-\u2013])\s+(.+)$")
_NEXT_ORDER_LOOKAHEAD_RE = re.compile(r"^\s*\d+\s*[:).\-\u2013]\s+.+$")
_BULLET_RE = re.compile(r"^\s*-\s+(.+)$")
_EMPTY_BULLET_RE = re.compile(r"^\s*-\s*$")

_ANS_RE = re.compile(r"^\s*(?:Ans|Answer)\s*:\s*(.+?)\s*$", re.IGNORECASE)
_EMPTY_ANS_RE = re.compile(r"^\s*(Ans|Answer)\s*:\s*$", re.IGNORECASE)
_EMPTY_META_DIRECTIVE_RE = re.compile(
    r"^\s*(Ans|Answer|Explain|Hint|Ref|Tags|Source)\s*:\s*$",
    re.IGNORECASE,
)
_ORPHAN_META_DIRECTIVE_RE = re.compile(
    r"^\s*(Ans|Answer|Hint|Ref|Tags|Source)\s*:\s*(.+?)\s*$",
    re.IGNORECASE,
)
_MALFORMED_META_DIRECTIVE_RE = re.compile(
    r"^\s*(Ans|Answer|Explain|Hint|Ref|Tags|Source)(?:\s*([=\-\u2013])\s*(.*)|\s+(.+))$",
    re.IGNORECASE,
)
_EXPLAIN_RE = re.compile(r"^\s*Explain\s*:\s*(.*)$", re.IGNORECASE)
_HINT_RE = re.compile(r"^\s*Hint\s*:\s*(.*)$", re.IGNORECASE)
_REF_RE = re.compile(r"^\s*Ref\s*:\s*(.*)$", re.IGNORECASE)
_TAGS_RE = re.compile(r"^\s*Tags\s*:\s*(.*)$", re.IGNORECASE)
_SOURCE_RE = re.compile(r"^\s*Source\s*:\s*(.*)$", re.IGNORECASE)

_SEPARATOR_RE = re.compile(r"^\s*-{3,}\s*$")
_FENCE_OPEN_RE = re.compile(r"^\s*```[A-Za-z0-9_-]*\s*$")
_FENCE_CLOSE_RE = re.compile(r"^\s*```\s*$")
_SLUG_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
_SLUG_CLEAN_RE = re.compile(r"[^a-z0-9_-]+")
_WS_RE = re.compile(r"\s+")
_UNESCAPED_PIPE_RE = re.compile(r"(?<!\\)\|")
_VS_SPLIT_RE = re.compile(r"\s+vs\.?\s+", re.IGNORECASE)

_TRUE_TOKENS = frozenset({"true", "صح", "صواب"})
_FALSE_TOKENS = frozenset({"false", "غلط", "خطأ", "خطا"})
_VALID_QTYPES = frozenset({"mcq", "multi", "tf", "short", "order", "flash"})

# Thresholds for deterministic answer-length bias detection (mirrored in frontend sdtfEngine.ts)
BIAS_MIN_CORRECT_LEN = 40
BIAS_AVG_RATIO = 1.6
BIAS_MAX_RATIO = 1.25


def compute_norm_hash(qtype: str, prompt: str) -> str:
    """Compute the canonical duplicate-detection SHA-256 hash shared with SQLite storage."""
    return compute_content_hash(qtype, prompt)


def build_existing_hash_map(rows: Sequence[Mapping[str, Any]]) -> dict[str, set[str]]:
    """Convert question records into ``{content_hash: {question_id, ...}}`` for duplicate checks."""
    mapping: dict[str, set[str]] = {}
    for row in rows:
        digest = str(row.get("content_hash") or "").strip()
        qid = str(row.get("id") or "").strip()
        if not digest and row.get("qtype") and row.get("prompt"):
            digest = compute_norm_hash(str(row["qtype"]), str(row["prompt"]))
        if digest:
            mapping.setdefault(digest, set()).add(qid)
    return mapping


def _normalize_existing_hashes(
    existing_hashes: Mapping[str, set[str] | str] | set[str] | None,
) -> dict[str, set[str]]:
    if existing_hashes is None:
        return {}
    if isinstance(existing_hashes, set):
        return {h: {"__existing__"} for h in existing_hashes if h}
    normalized: dict[str, set[str]] = {}
    for digest, owner in existing_hashes.items():
        if not digest:
            continue
        if isinstance(owner, (set, list, tuple)):
            normalized[digest] = {str(x) for x in owner}
        else:
            normalized[digest] = {str(owner)}
    return normalized


def _split_pipes(text: str) -> list[str]:
    parts = _UNESCAPED_PIPE_RE.split(text)
    return [p.replace(r"\|", "|").strip() for p in parts]


def _slugify(raw: str, fallback: str = "topic") -> str:
    slug = _SLUG_CLEAN_RE.sub("-", raw.strip().lower()).strip("-_")
    return slug or fallback


def _normalize_option_text(text: str) -> str:
    return _WS_RE.sub(" ", text.strip()).lower()


def _parse_bool_token(token: str) -> bool | None:
    cleaned = token.strip().lower()
    if cleaned in _TRUE_TOKENS:
        return True
    if cleaned in _FALSE_TOKENS:
        return False
    return None


def _strip_outer_fence(raw_text: str) -> tuple[str, int]:
    """Strip UTF-8 BOM, normalize newlines, and strip an outer markdown code fence.

    Returns ``(clean_text, line_offset)`` where ``line_offset`` is added to
    1-based line numbers so diagnostics point to the exact line in the user's input.
    """
    text = raw_text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")

    first_idx: int | None = None
    last_idx: int | None = None
    for idx, line in enumerate(lines):
        if line.strip():
            first_idx = idx
            break
    for idx in range(len(lines) - 1, -1, -1):
        if lines[idx].strip():
            last_idx = idx
            break

    if (
        first_idx is not None
        and last_idx is not None
        and last_idx > first_idx
        and _FENCE_OPEN_RE.match(lines[first_idx])
        and _FENCE_CLOSE_RE.match(lines[last_idx])
    ):
        inner = "\n".join(lines[first_idx + 1 : last_idx])
        return inner, first_idx + 1

    return text, 0


_DIAG_CATEGORY_BY_CODE: dict[str, str] = {
    "MISSING_PROMPT": "structure",
    "TOO_FEW_OPTIONS": "structure",
    "TOO_FEW_ORDER_ITEMS": "structure",
    "UNRECOGNIZED_QUESTION_BLOCK": "structure",
    "MALFORMED_HEADER": "structure",
    "UNKNOWN_HEADER_SYNTAX": "structure",
    "ANSWER_CONFLICT": "answer",
    "MISSING_ANSWER": "answer",
    "INVALID_ANSWER_LETTER": "answer",
    "ANSWER_LENGTH_BIAS": "style",
    "NON_CONTIGUOUS_OPTION_LETTERS": "style",
    "NON_SEQUENTIAL_ORDER_NUMBERS": "style",
    "DUPLICATE_QUESTION": "style",
    "DUPLICATE_OPTION_FEEDBACK": "style",
    "ORPHAN_PRIMER_DIRECTIVE": "directive",
    "ORPHAN_QUESTION_DIRECTIVE": "directive",
    "EMPTY_DIRECTIVE_VALUE": "directive",
    "MALFORMED_DIRECTIVE": "directive",
    "MALFORMED_COMPARE_DIRECTIVE": "directive",
    "INVALID_ID_TAG": "syntax",
    "MALFORMED_ID_TAG": "syntax",
    "MIXED_QUESTION_SYNTAX": "syntax",
    "DUPLICATE_OPTION_LETTER": "syntax",
    "DUPLICATE_OPTION": "syntax",
    "ORPHAN_OPTION_FEEDBACK": "syntax",
    "EMPTY_FEEDBACK_TEXT": "syntax",
    "MALFORMED_OPTION_STAR": "syntax",
    "MALFORMED_OPTION_DELIMITER": "syntax",
    "OPTION_LETTER_OUT_OF_RANGE": "syntax",
    "EMPTY_OPTION_TEXT": "syntax",
    "MALFORMED_ORDER_DELIMITER": "syntax",
    "EMPTY_BULLET_TEXT": "syntax",
    "UNEXPECTED_LINE": "syntax",
}


def _line_span(raw_line: str, token: str | None = None) -> tuple[int, int, str]:
    """Return 1-based `(column, end_column, offending_text)` for a line or token."""
    stripped = raw_line.strip()
    if token:
        idx = raw_line.find(token)
        if idx >= 0:
            return idx + 1, idx + 1 + len(token), token
    leading = len(raw_line) - len(raw_line.lstrip())
    if not stripped:
        return 1, max(2, len(raw_line) + 1), raw_line
    return leading + 1, leading + 1 + len(stripped), stripped


def _make_diagnostic(
    severity: str,
    code: str,
    line: int,
    message: str,
    *,
    column: int | None = None,
    end_column: int | None = None,
    offending_text: str | None = None,
    category: str | None = None,
) -> dict[str, Any]:
    diag: dict[str, Any] = {
        "severity": severity,
        "code": code,
        "line": int(line),
        "message": message,
        "category": category or _DIAG_CATEGORY_BY_CODE.get(code, "syntax"),
    }
    if column is not None:
        diag["column"] = int(column)
    if end_column is not None:
        diag["end_column"] = int(end_column)
    if offending_text is not None:
        diag["offending_text"] = offending_text
    return diag


def _check_answer_length_bias(
    options: list[str],
    answer_idx: int,
    option_lines: list[int],
) -> dict[str, Any] | None:
    if len(options) < 2 or not (0 <= answer_idx < len(options)):
        return None
    correct_len = len(options[answer_idx].strip())
    if correct_len < BIAS_MIN_CORRECT_LEN:
        return None
    distractor_lens = [len(opt.strip()) for idx, opt in enumerate(options) if idx != answer_idx]
    if not distractor_lens:
        return None
    avg_distractor = sum(distractor_lens) / len(distractor_lens)
    max_distractor = max(distractor_lens)
    if avg_distractor <= 0:
        return None
    if correct_len >= avg_distractor * BIAS_AVG_RATIO and correct_len > max_distractor * BIAS_MAX_RATIO:
        line_no = option_lines[answer_idx] if answer_idx < len(option_lines) else option_lines[0]
        return _make_diagnostic(
            "warning",
            "ANSWER_LENGTH_BIAS",
            line_no,
            (
                f"Correct option ({correct_len} chars) is disproportionately longer than "
                f"distractors (avg {avg_distractor:.0f} chars); consider balancing option lengths."
            ),
        )
    return None


@dataclass(slots=True)
class _OptionEntry:
    letter: str
    text: str
    starred: bool
    line: int


@dataclass(slots=True)
class _QuestionBlock:
    start_line: int
    end_line: int
    explicit_id: str | None = None
    subject_id: str | None = None
    chapter_id: str | None = None
    topic_slug: str | None = None
    prompt_lines: list[str] = field(default_factory=list)
    body_kind: str | None = None  # "choice" | "order" | "flash"
    options: list[_OptionEntry] = field(default_factory=list)
    options_by_letter: dict[str, int] = field(default_factory=dict)
    option_norm_texts: dict[str, int] = field(default_factory=dict)
    option_feedback: dict[str, str] = field(default_factory=dict)
    order_items: list[tuple[int, str, int]] = field(default_factory=list)
    flash_bullets: list[tuple[str, int]] = field(default_factory=list)
    ans_value: str | None = None
    ans_line: int | None = None
    explanation_lines: list[str] = field(default_factory=list)
    hint: str = ""
    ref: str = ""
    source: str = ""
    tags: list[str] = field(default_factory=list)
    has_fatal_error: bool = False

    @property
    def has_body_or_meta(self) -> bool:
        return bool(
            self.body_kind
            or self.options
            or self.order_items
            or self.flash_bullets
            or self.ans_value is not None
            or self.explanation_lines
            or self.hint
            or self.ref
            or self.tags
            or self.source
        )


def _parse_choice_answer_letters(
    ans_raw: str,
    options_by_letter: dict[str, int],
    line_no: int,
    errors: list[dict[str, Any]],
) -> list[str] | None:
    """Parse ``Ans: B`` or ``Ans: A, C`` into uppercase option letters."""
    tokens = [tok.strip().upper() for tok in re.split(r"[\s,&،]+", ans_raw) if tok.strip()]
    if not tokens:
        errors.append(
            _make_diagnostic("error", "INVALID_ANSWER_LETTER", line_no, "Empty Ans: specification.")
        )
        return None
    letters: list[str] = []
    for tok in tokens:
        if len(tok) != 1 or tok not in OPTION_LETTERS:
            errors.append(
                _make_diagnostic(
                    "error",
                    "INVALID_ANSWER_LETTER",
                    line_no,
                    f"Invalid answer letter {tok!r} in 'Ans: {ans_raw}'.",
                )
            )
            return None
        if tok not in options_by_letter:
            errors.append(
                _make_diagnostic(
                    "error",
                    "INVALID_ANSWER_LETTER",
                    line_no,
                    f"Answer letter {tok!r} does not match any declared option.",
                )
            )
            return None
        if tok not in letters:
            letters.append(tok)
    return letters


def _finalize_block(
    block: _QuestionBlock,
    errors: list[dict[str, Any]],
    warnings: list[dict[str, Any]],
) -> dict[str, Any] | None:
    """Validate and convert a parsed question block into a canonical question dict."""
    prompt = "\n".join(block.prompt_lines).strip()
    if not prompt:
        if not block.has_fatal_error:
            errors.append(
                _make_diagnostic(
                    "error",
                    "MISSING_PROMPT",
                    block.start_line,
                    "Question block is missing a prompt before its answer/options.",
                )
            )
        return None

    if block.has_fatal_error:
        return None

    explanation = "\n".join(block.explanation_lines).strip()

    # 1. Choice-based questions (mcq, multi, tf with A:/B:)
    if block.body_kind == "choice":
        if len(block.options) < 2:
            errors.append(
                _make_diagnostic(
                    "error",
                    "TOO_FEW_OPTIONS",
                    block.start_line,
                    "Choice question must declare at least 2 options.",
                )
            )
            return None

        starred_letters = [opt.letter for opt in block.options if opt.starred]
        ans_letters: list[str] | None = None
        if block.ans_value is not None:
            ans_letters = _parse_choice_answer_letters(
                block.ans_value,
                block.options_by_letter,
                block.ans_line or block.end_line,
                errors,
            )
            if ans_letters is None:
                return None

        if starred_letters and ans_letters is not None:
            if set(starred_letters) != set(ans_letters):
                errors.append(
                    _make_diagnostic(
                        "error",
                        "ANSWER_CONFLICT",
                        block.ans_line or block.end_line,
                        (
                            f"Answer conflict: starred option(s) {starred_letters} disagree with "
                            f"'Ans: {block.ans_value}' ({ans_letters})."
                        ),
                    )
                )
                return None
            correct_letters = starred_letters
        elif starred_letters:
            correct_letters = starred_letters
        elif ans_letters is not None:
            correct_letters = ans_letters
        else:
            errors.append(
                _make_diagnostic(
                    "error",
                    "MISSING_ANSWER",
                    block.start_line,
                    "Missing correct answer: mark option(s) with '*' or provide an 'Ans:' line.",
                )
            )
            return None

        # Detect contiguous option letter warning
        expected_letters = list(OPTION_LETTERS[: len(block.options)])
        actual_letters = [opt.letter for opt in block.options]
        if actual_letters != expected_letters:
            warnings.append(
                _make_diagnostic(
                    "warning",
                    "NON_CONTIGUOUS_OPTION_LETTERS",
                    block.options[0].line,
                    f"Option letters {actual_letters} are not contiguous starting at A.",
                )
            )

        # Check True/False normalization when exactly 2 boolean options exist
        if len(block.options) == 2:
            b0 = _parse_bool_token(block.options[0].text)
            b1 = _parse_bool_token(block.options[1].text)
            if b0 is not None and b1 is not None and b0 != b1:
                if len(correct_letters) != 1:
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "ANSWER_CONFLICT",
                            block.start_line,
                            "True/False question cannot have multiple correct answers.",
                        )
                    )
                    return None
                chosen_idx = block.options_by_letter[correct_letters[0]]
                tf_answer = bool(b0 if chosen_idx == 0 else b1)
                true_letter = block.options[0].letter if b0 else block.options[1].letter
                false_letter = block.options[1].letter if b0 else block.options[0].letter
                tf_feedback: dict[str, str] = {}
                if true_letter in block.option_feedback:
                    tf_feedback["A"] = block.option_feedback[true_letter]
                if false_letter in block.option_feedback:
                    tf_feedback["B"] = block.option_feedback[false_letter]
                payload: dict[str, Any] = {
                    "answer": tf_answer,
                    "option_feedback": tf_feedback,
                }
                return _build_question_dto(block, "tf", prompt, payload, explanation)

        # Remap option_feedback keys cleanly to canonical A..H indices matching options list
        canonical_feedback: dict[str, str] = {}
        for idx, opt in enumerate(block.options):
            if opt.letter in block.option_feedback:
                canonical_feedback[OPTION_LETTERS[idx]] = block.option_feedback[opt.letter]

        options_list = [opt.text for opt in block.options]
        option_lines = [opt.line for opt in block.options]
        answer_indices = sorted(block.options_by_letter[letter] for letter in correct_letters)

        if len(answer_indices) == 1:
            ans_idx = answer_indices[0]
            bias_warning = _check_answer_length_bias(options_list, ans_idx, option_lines)
            if bias_warning is not None:
                warnings.append(bias_warning)
            payload = {
                "options": options_list,
                "answer": ans_idx,
                "option_feedback": canonical_feedback,
            }
            return _build_question_dto(block, "mcq", prompt, payload, explanation)

        payload = {
            "options": options_list,
            "answers": answer_indices,
            "option_feedback": canonical_feedback,
        }
        return _build_question_dto(block, "multi", prompt, payload, explanation)

    # 2. Ordering questions
    if block.body_kind == "order":
        if len(block.order_items) < 2:
            errors.append(
                _make_diagnostic(
                    "error",
                    "TOO_FEW_ORDER_ITEMS",
                    block.start_line,
                    "Ordering question requires at least 2 numbered items (1:, 2:, ...).",
                )
            )
            return None
        nums = [num for num, _, _ in block.order_items]
        if nums != list(range(1, len(nums) + 1)):
            warnings.append(
                _make_diagnostic(
                    "warning",
                    "NON_SEQUENTIAL_ORDER_NUMBERS",
                    block.order_items[0][2],
                    f"Ordering step numbers {nums} are not sequential starting from 1.",
                )
            )
        payload = {"items": [text for _, text, _ in block.order_items]}
        return _build_question_dto(block, "order", prompt, payload, explanation)

    # 3. Flashcard questions
    if block.body_kind == "flash":
        payload = {"bullets": [text for text, _ in block.flash_bullets]}
        return _build_question_dto(block, "flash", prompt, payload, explanation)

    # 4. Ans:-only questions -> Short-form TF or Fill-in-the-blank/Short Answer
    if block.ans_value is not None:
        raw_ans = block.ans_value.strip()
        if "|" not in raw_ans:
            bool_val = _parse_bool_token(raw_ans)
            if bool_val is not None:
                payload = {"answer": bool_val, "option_feedback": {}}
                return _build_question_dto(block, "tf", prompt, payload, explanation)
        accepted = [item for item in _split_pipes(raw_ans) if item]
        if not accepted:
            errors.append(
                _make_diagnostic(
                    "error",
                    "MISSING_ANSWER",
                    block.ans_line or block.start_line,
                    "Short-answer 'Ans:' line must contain at least one accepted answer.",
                )
            )
            return None
        payload = {"accepted": accepted}
        return _build_question_dto(block, "short", prompt, payload, explanation)

    snippet = prompt[:60]
    errors.append(
        _make_diagnostic(
            "error",
            "UNRECOGNIZED_QUESTION_BLOCK",
            block.start_line,
            "Incomplete text block: expected options (A:/B:), an answer line (Ans:), ordering steps (1:/2:), or flashcard bullets (- ).",
            offending_text=snippet,
        )
    )
    return None


def _build_question_dto(
    block: _QuestionBlock,
    qtype: str,
    prompt: str,
    payload: dict[str, Any],
    explanation: str,
) -> dict[str, Any]:
    return {
        "id": block.explicit_id,
        "qtype": qtype,
        "prompt": prompt,
        "payload": payload,
        "explanation": explanation,
        "hint": block.hint.strip(),
        "ref": block.ref.strip(),
        "source": block.source.strip(),
        "tags": list(block.tags),
        "topic_slug": block.topic_slug,
        "chapter_id": block.chapter_id,
        "subject_id": block.subject_id,
        "norm_hash": compute_norm_hash(qtype, prompt),
        "answer_hash": compute_answer_hash(qtype, payload),
        "start_line": block.start_line,
        "end_line": block.end_line,
    }


def _parse_point_or_term_fields(raw_value: str) -> tuple[str, str, str, str]:
    parts = _split_pipes(raw_value)
    if len(parts) == 1:
        return parts[0], "", "", ""
    if len(parts) == 2:
        return parts[0], "", parts[1], ""
    if len(parts) == 3:
        return parts[0], parts[1], parts[2], ""
    return parts[0], parts[1], parts[2], " | ".join(parts[3:])


def _parse_compare_fields(raw_value: str) -> tuple[str, str, str] | None:
    parts = _split_pipes(raw_value)
    if len(parts) >= 3:
        return parts[0], parts[1], " | ".join(parts[2:])
    if len(parts) == 2:
        left_parts = _VS_SPLIT_RE.split(parts[0], maxsplit=1)
        if len(left_parts) == 2:
            return left_parts[0].strip(), left_parts[1].strip(), parts[1]
        return parts[0], "", parts[1]
    return None


def _apply_duplicate_checks(
    questions: list[dict[str, Any]],
    warnings: list[dict[str, Any]],
    existing_map: dict[str, set[str]],
) -> None:
    seen_in_doc: dict[str, int] = {}
    for q in questions:
        digest = q["norm_hash"]
        qid = q.get("id")
        line_no = int(q.get("start_line") or 1)

        if digest in seen_in_doc:
            first_line = seen_in_doc[digest]
            warnings.append(
                _make_diagnostic(
                    "warning",
                    "DUPLICATE_QUESTION",
                    line_no,
                    f"Duplicate question detected (matches question at line {first_line}).",
                )
            )
            continue

        seen_in_doc[digest] = line_no

        owners = existing_map.get(digest)
        if owners:
            # Exempt the same question when editing it in place via [@id: ...]
            other_owners = {owner for owner in owners if owner and owner != qid}
            if other_owners or (qid is None):
                ref_label = ", ".join(sorted(other_owners)) if other_owners else "existing bank"
                warnings.append(
                    _make_diagnostic(
                        "warning",
                        "DUPLICATE_QUESTION",
                        line_no,
                        f"Question already exists in database ({ref_label}).",
                    )
                )


def _build_parse_result(
    *,
    source_format: str,
    subjects: list[dict[str, Any]],
    chapters: list[dict[str, Any]],
    topics: list[dict[str, Any]],
    glossary: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    errors: list[dict[str, Any]],
    warnings: list[dict[str, Any]],
) -> dict[str, Any]:
    by_type = {qt: 0 for qt in ("mcq", "multi", "tf", "short", "order", "flash")}
    for q in questions:
        qt = q["qtype"]
        if qt in by_type:
            by_type[qt] += 1

    primers_count = sum(1 for t in topics if t.get("primer") is not None)
    return {
        "source_format": source_format,
        "valid": len(errors) == 0,
        "subjects": subjects,
        "chapters": chapters,
        "topics": topics,
        "glossary": glossary,
        "questions": questions,
        "errors": errors,
        "warnings": warnings,
        "stats": {
            "total_questions": len(questions),
            "by_type": by_type,
            "topics": len(topics),
            "primers": primers_count,
            "glossary": len(glossary),
            "error_count": len(errors),
            "warning_count": len(warnings),
        },
    }


def parse_sdtf(
    raw_text: str,
    *,
    existing_hashes: Mapping[str, set[str] | str] | set[str] | None = None,
) -> dict[str, Any]:
    """Parse and validate an ``SDTF v1`` plain-text document with exact 1-based line diagnostics."""
    clean_text, line_offset = _strip_outer_fence(raw_text or "")
    if not clean_text.strip():
        return _build_parse_result(
            source_format="sdtf",
            subjects=[],
            chapters=[],
            topics=[],
            glossary=[],
            questions=[],
            errors=[],
            warnings=[],
        )

    subjects: list[dict[str, Any]] = []
    chapters: list[dict[str, Any]] = []
    topics: list[dict[str, Any]] = []
    glossary: list[dict[str, Any]] = []
    questions: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    current_subject_id: str | None = None
    current_subject: dict[str, Any] | None = None
    current_chapter_id: str | None = None
    current_chapter: dict[str, Any] | None = None
    current_topic: dict[str, Any] | None = None
    active_guide: dict[str, Any] | None = None
    block: _QuestionBlock | None = None

    def flush_guide() -> None:
        nonlocal active_guide
        if active_guide is None:
            return
        guide_content = "\n".join(active_guide["lines"]).strip()
        if guide_content and current_chapter is not None:
            current_chapter["guides"].append(
                {
                    "id": active_guide["id"],
                    "title": active_guide["title"],
                    "content": guide_content,
                    "line": active_guide["line"],
                }
            )
        active_guide = None

    def flush_block() -> None:
        nonlocal block
        if block is None:
            return
        parsed_q = _finalize_block(block, errors, warnings)
        if parsed_q is not None:
            questions.append(parsed_q)
        block = None

    def ensure_primer(topic_obj: dict[str, Any]) -> dict[str, Any]:
        if topic_obj["primer"] is None:
            topic_obj["primer"] = {"summary": "", "points": [], "compare": []}
        return topic_obj["primer"]

    def ensure_block(line_no: int) -> _QuestionBlock:
        nonlocal block
        if block is None:
            block = _QuestionBlock(
                start_line=line_no,
                end_line=line_no,
                subject_id=current_subject_id,
                chapter_id=current_chapter_id,
                topic_slug=current_topic["slug"] if current_topic is not None else None,
            )
        else:
            block.end_line = line_no
        return block

    lines = clean_text.split("\n")
    for idx, raw_line in enumerate(lines):
        line_no = idx + 1 + line_offset
        stripped = raw_line.strip()

        # Verbatim multi-line Study Guide block: <<<Guide: Title ... >>>
        if active_guide is not None:
            if _GUIDE_END_RE.match(raw_line):
                flush_guide()
            else:
                unescaped = (
                    raw_line.replace(r"\>>>", ">>>", 1)
                    if raw_line.lstrip().startswith(r"\>>>")
                    else raw_line
                )
                active_guide["lines"].append(unescaped)
            continue

        # Blank line or horizontal separator closes active question block
        if not stripped or _SEPARATOR_RE.match(raw_line):
            flush_block()
            continue

        # Structural context headers
        m = _SUBJECT_HEADER_RE.match(raw_line)
        if m:
            flush_block()
            parts = _split_pipes(m.group(1))
            name = parts[0]
            name_en = ""
            code = ""
            sub_id: str | None = None
            if len(parts) == 2:
                if _SLUG_ID_RE.match(parts[1]):
                    sub_id = parts[1].lower()
                else:
                    name_en = parts[1]
            elif len(parts) == 3:
                name_en = parts[1]
                code = parts[2]
            elif len(parts) >= 4:
                name_en = parts[1]
                code = parts[2]
                sub_id = _slugify(parts[3], "subject")
            resolved_id = sub_id or _slugify(name_en or name, "subject")
            current_subject_id = resolved_id
            current_chapter_id = None
            current_chapter = None
            current_topic = None
            sub_obj: dict[str, Any] = {
                "id": resolved_id,
                "name": name,
                "name_en": name_en,
                "code": code,
                "icon": "",
                "color": "",
                "description": "",
                "line": line_no,
            }
            subjects.append(sub_obj)
            current_subject = sub_obj
            continue

        m = _CHAPTER_HEADER_RE.match(raw_line)
        if m:
            flush_block()
            parts = _split_pipes(m.group(1))
            name = parts[0]
            name_en = ""
            ch_id: str | None = None
            if len(parts) == 2:
                if _SLUG_ID_RE.match(parts[1]):
                    ch_id = parts[1].lower()
                else:
                    name_en = parts[1]
            elif len(parts) >= 3:
                name_en = parts[1]
                ch_id = _slugify(parts[2], "chapter")
            resolved_cid = ch_id or _slugify(name_en or name, "chapter")
            current_chapter_id = resolved_cid
            current_topic = None
            ch_obj: dict[str, Any] = {
                "id": resolved_cid,
                "name": name,
                "name_en": name_en,
                "description": "",
                "guides": [],
                "subject_id": current_subject_id,
                "line": line_no,
            }
            chapters.append(ch_obj)
            current_chapter = ch_obj
            continue

        m = _TOPIC_HEADER_RE.match(raw_line)
        if m:
            flush_block()
            parts = _split_pipes(m.group(1))
            title = parts[0]
            slug = _slugify(parts[1], "topic") if len(parts) >= 2 and parts[1] else _slugify(title, "topic")
            topic_obj: dict[str, Any] = {
                "title": title,
                "slug": slug,
                "chapter_id": current_chapter_id,
                "subject_id": current_subject_id,
                "line": line_no,
                "primer": None,
            }
            topics.append(topic_obj)
            current_topic = topic_obj
            continue

        # Malformed Subject / Chapter / Topic header (wrong # count, missing :, or empty title)
        m_bad_hdr = _MALFORMED_HEADER_RE.match(raw_line)
        if m_bad_hdr:
            flush_block()
            kind_lower = m_bad_hdr.group(2).lower()
            expected_prefix = (
                "# Subject:"
                if kind_lower == "subject"
                else "## Chapter:"
                if kind_lower == "chapter"
                else "### Topic:"
            )
            col, end_col, snippet = _line_span(raw_line)
            errors.append(
                _make_diagnostic(
                    "error",
                    "MALFORMED_HEADER",
                    line_no,
                    f"Malformed header {snippet!r}; expected '{expected_prefix} <title>'.",
                    column=col,
                    end_column=end_col,
                    offending_text=snippet,
                )
            )
            continue

        # Header missing '#' prefix (e.g. `Subject: Math`, `Chapter: Intro`, `Topic: Basics`)
        if block is None or (not block.prompt_lines and not block.has_body_or_meta):
            m_no_hash = _MISSING_HASH_HEADER_RE.match(raw_line)
            if m_no_hash:
                flush_block()
                kind_lower = m_no_hash.group(1).lower()
                expected_prefix = (
                    "# Subject:"
                    if kind_lower == "subject"
                    else "## Chapter:"
                    if kind_lower == "chapter"
                    else "### Topic:"
                )
                col, end_col, snippet = _line_span(raw_line)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MALFORMED_HEADER",
                        line_no,
                        f"Header {snippet!r} is missing its '#' prefix; expected '{expected_prefix} <title>'.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                continue

            m_unknown_hdr = _UNKNOWN_HASH_HEADER_RE.match(raw_line)
            if m_unknown_hdr:
                flush_block()
                col, end_col, snippet = _line_span(raw_line)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "UNKNOWN_HEADER_SYNTAX",
                        line_no,
                        f"Unrecognized header {snippet!r}; use '# Subject:', '## Chapter:', or '### Topic:'.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                continue

        # Round-trip question ID fingerprint [@id: ...]
        m = _ID_TAG_RE.match(raw_line)
        if m:
            flush_block()
            raw_id = m.group(1).strip()
            if not raw_id:
                col, end_col, snippet = _line_span(raw_line)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "INVALID_ID_TAG",
                        line_no,
                        "Empty [@id:] tag.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                continue
            block = _QuestionBlock(
                start_line=line_no,
                end_line=line_no,
                explicit_id=raw_id,
                subject_id=current_subject_id,
                chapter_id=current_chapter_id,
                topic_slug=current_topic["slug"] if current_topic is not None else None,
            )
            continue

        m_bad_id = _MALFORMED_ID_TAG_RE.match(raw_line)
        if m_bad_id:
            flush_block()
            col, end_col, snippet = _line_span(raw_line)
            errors.append(
                _make_diagnostic(
                    "error",
                    "MALFORMED_ID_TAG",
                    line_no,
                    f"Malformed [@id] tag {snippet!r}; expected '[@id: question-id]'.",
                    column=col,
                    end_column=end_col,
                    offending_text=snippet,
                )
            )
            continue

        # Topic primer & glossary directives (only outside an unfinished question prompt)
        in_fresh_question = block is not None and not block.has_body_or_meta
        if not in_fresh_question:
            m_empty_dir = _EMPTY_PRIMER_DIRECTIVE_RE.match(raw_line)
            if m_empty_dir:
                flush_block()
                directive_name = f"{m_empty_dir.group(1)}:"
                col, end_col, snippet = _line_span(raw_line, directive_name)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "EMPTY_DIRECTIVE_VALUE",
                        line_no,
                        f"Directive '{directive_name}' is missing its value.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                continue
            m_bad_pdir = _MALFORMED_PRIMER_DIRECTIVE_RE.match(raw_line)
            if m_bad_pdir:
                flush_block()
                kw = m_bad_pdir.group(1)
                bad_delim = m_bad_pdir.group(2)
                bad_tok = f"{kw} {bad_delim}" if f"{kw} {bad_delim}" in raw_line else f"{kw}{bad_delim}"
                col, end_col, snippet = _line_span(raw_line, bad_tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MALFORMED_DIRECTIVE",
                        line_no,
                        f"Use colon ':' after directive ('{kw}: ...') instead of '{bad_delim}'.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                continue
            m_sum = _SUMMARY_RE.match(raw_line)
            if m_sum:
                flush_block()
                if current_topic is None:
                    warnings.append(
                        _make_diagnostic(
                            "warning",
                            "ORPHAN_PRIMER_DIRECTIVE",
                            line_no,
                            "'Summary:' appeared before any '### Topic:' header.",
                        )
                    )
                else:
                    ensure_primer(current_topic)["summary"] = m_sum.group(1).strip()
                continue

            m_pt = _POINT_RE.match(raw_line)
            if m_pt:
                flush_block()
                if current_topic is None:
                    warnings.append(
                        _make_diagnostic(
                            "warning",
                            "ORPHAN_PRIMER_DIRECTIVE",
                            line_no,
                            "'Point:' appeared before any '### Topic:' header.",
                        )
                    )
                else:
                    term, ar, definition, example = _parse_point_or_term_fields(m_pt.group(1))
                    if term:
                        ensure_primer(current_topic)["points"].append(
                            {"term": term, "ar": ar, "def": definition, "example": example}
                        )
                continue

            m_cmp = _COMPARE_RE.match(raw_line)
            if m_cmp:
                flush_block()
                if current_topic is None:
                    warnings.append(
                        _make_diagnostic(
                            "warning",
                            "ORPHAN_PRIMER_DIRECTIVE",
                            line_no,
                            "'Compare:' appeared before any '### Topic:' header.",
                        )
                    )
                else:
                    parsed_cmp = _parse_compare_fields(m_cmp.group(1))
                    if parsed_cmp is not None:
                        a_val, b_val, diff_val = parsed_cmp
                        ensure_primer(current_topic)["compare"].append(
                            {"a": a_val, "b": b_val, "diff": diff_val}
                        )
                    else:
                        col, end_col, snippet = _line_span(raw_line)
                        warnings.append(
                            _make_diagnostic(
                                "warning",
                                "MALFORMED_COMPARE_DIRECTIVE",
                                line_no,
                                "Compare: directive is missing '|' separator (expected 'Compare: A vs B | difference').",
                                column=col,
                                end_column=end_col,
                                offending_text=snippet,
                            )
                        )
                continue

            m_term = _TERM_RE.match(raw_line)
            if m_term:
                flush_block()
                term, ar, definition, example = _parse_point_or_term_fields(m_term.group(1))
                if term:
                    glossary.append(
                        {
                            "term": term,
                            "ar": ar,
                            "definition": definition,
                            "example": example,
                            "topic_slug": current_topic["slug"] if current_topic is not None else None,
                            "chapter_id": current_chapter_id,
                            "line": line_no,
                        }
                    )
                continue

            # Optional Subject/Chapter Package Metadata (Icon, Color, Desc, <<<Guide: ... >>>)
            m_guide = _GUIDE_START_RE.match(raw_line)
            if m_guide:
                flush_block()
                g_parts = _split_pipes(m_guide.group(1))
                g_title = g_parts[0] if g_parts else "Guide"
                g_id = (
                    _slugify(g_parts[1], "guide")
                    if len(g_parts) >= 2 and g_parts[1]
                    else _slugify(g_title, "guide")
                )
                active_guide = {
                    "id": g_id,
                    "title": g_title,
                    "line": line_no,
                    "lines": [],
                }
                continue

            if current_subject is not None and current_chapter is None and current_topic is None:
                m_icon = _ICON_RE.match(raw_line)
                if m_icon:
                    flush_block()
                    current_subject["icon"] = m_icon.group(1).strip()
                    continue
                m_color = _COLOR_RE.match(raw_line)
                if m_color:
                    flush_block()
                    current_subject["color"] = m_color.group(1).strip()
                    continue

            m_desc = _DESC_RE.match(raw_line)
            if m_desc:
                desc_val = m_desc.group(1).strip()
                if current_chapter is not None and current_topic is None:
                    flush_block()
                    current_chapter["description"] = desc_val
                    continue
                if current_subject is not None and current_chapter is None and current_topic is None:
                    flush_block()
                    current_subject["description"] = desc_val
                    continue

        # Inside a question block
        qb = ensure_block(line_no)

        # Explicit Q: prompt escape prefix (used when a prompt begins with a reserved prefix)
        if not qb.prompt_lines and not qb.has_body_or_meta:
            m_q = _Q_PREFIX_RE.match(raw_line)
            if m_q:
                qb.prompt_lines.append(m_q.group(1).strip())
                continue

        # Malformed star prefix before option: `* B: ...` or `**B: ...`
        m_bad_star = _MALFORMED_OPTION_STAR_RE.match(raw_line)
        if m_bad_star:
            bad_tok = f"{m_bad_star.group(1)}{m_bad_star.group(2)}:"
            col, end_col, snippet = _line_span(raw_line, bad_tok)
            errors.append(
                _make_diagnostic(
                    "error",
                    "MALFORMED_OPTION_STAR",
                    line_no,
                    f"Malformed correct-answer marker {bad_tok!r}; write '*{m_bad_star.group(2)}:' without spaces or extra stars.",
                    column=col,
                    end_column=end_col,
                    offending_text=snippet,
                )
            )
            qb.has_fatal_error = True
            continue

        # Uppercase option line: A: ... or *B: ...
        m_opt = _OPTION_RE.match(raw_line)
        if m_opt:
            starred = bool(m_opt.group(1))
            letter = m_opt.group(2)
            opt_text = m_opt.group(3).strip()
            marker = f"*{letter}:" if starred else f"{letter}:"
            if not opt_text:
                col, end_col, snippet = _line_span(raw_line, marker)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "EMPTY_OPTION_TEXT",
                        line_no,
                        f"Option '{marker}' has no text after the colon.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            if qb.body_kind not in (None, "choice"):
                col, end_col, snippet = _line_span(raw_line, marker)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MIXED_QUESTION_SYNTAX",
                        line_no,
                        f"Cannot mix option '{letter}:' with '{qb.body_kind}' syntax.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            qb.body_kind = "choice"
            if letter in qb.options_by_letter:
                col, end_col, snippet = _line_span(raw_line, marker)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "DUPLICATE_OPTION_LETTER",
                        line_no,
                        f"Duplicate option letter '{letter}:' in the same question.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            norm_opt = _normalize_option_text(opt_text)
            if norm_opt in qb.option_norm_texts:
                first_opt_line = qb.option_norm_texts[norm_opt]
                col, end_col, snippet = _line_span(raw_line, opt_text)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "DUPLICATE_OPTION",
                        line_no,
                        f"Duplicate option text {opt_text!r} (already declared at line {first_opt_line}).",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            qb.options_by_letter[letter] = len(qb.options)
            qb.option_norm_texts[norm_opt] = line_no
            qb.options.append(_OptionEntry(letter=letter, text=opt_text, starred=starred, line=line_no))
            continue

        # Option letter outside A-H inside a choice block
        if qb.body_kind == "choice":
            m_oor = _OPTION_OUT_OF_RANGE_RE.match(raw_line)
            if m_oor:
                bad_letter = m_oor.group(2)
                bad_tok = f"{'*' if m_oor.group(1) else ''}{bad_letter}:"
                col, end_col, snippet = _line_span(raw_line, bad_tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "OPTION_LETTER_OUT_OF_RANGE",
                        line_no,
                        f"Option letter '{bad_letter}:' is out of range (supported options: A: to H:).",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue

        # Wrong option delimiter like `A) text`, `B. text`, `*C - text`
        if qb.prompt_lines or qb.body_kind == "choice":
            m_bad_delim = _MALFORMED_OPTION_DELIM_RE.match(raw_line)
            if m_bad_delim:
                star = "*" if m_bad_delim.group(1) else ""
                letter = m_bad_delim.group(2)
                delim = m_bad_delim.group(3)
                bad_tok = f"{star}{letter}{delim}"
                col, end_col, snippet = _line_span(raw_line, bad_tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MALFORMED_OPTION_DELIMITER",
                        line_no,
                        f"Use colon ':' after option letter ('{star}{letter}:') instead of '{delim}'.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue

        # Lowercase per-option feedback line: a: ..., b: ..., etc.
        m_fb = _FEEDBACK_RE.match(raw_line)
        if m_fb and qb.prompt_lines:
            fb_letter = m_fb.group(1).upper()
            fb_text = m_fb.group(2).strip()
            raw_fb_tok = f"{m_fb.group(1)}:"
            if fb_letter not in qb.options_by_letter:
                col, end_col, snippet = _line_span(raw_line, raw_fb_tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "ORPHAN_OPTION_FEEDBACK",
                        line_no,
                        f"Feedback '{m_fb.group(1)}:' has no matching uppercase option '{fb_letter}:'.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            if not fb_text:
                col, end_col, snippet = _line_span(raw_line, raw_fb_tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "EMPTY_FEEDBACK_TEXT",
                        line_no,
                        f"Feedback '{m_fb.group(1)}:' has no explanation text after the colon.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            if fb_letter in qb.option_feedback:
                col, end_col, snippet = _line_span(raw_line, raw_fb_tok)
                warnings.append(
                    _make_diagnostic(
                        "warning",
                        "DUPLICATE_OPTION_FEEDBACK",
                        line_no,
                        f"Duplicate feedback for option '{fb_letter}:'; keeping latest.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
            qb.option_feedback[fb_letter] = fb_text
            continue

        # Ordering step: 1: ..., 2: ...
        m_ord = _ORDER_RE.match(raw_line)
        if m_ord:
            if qb.body_kind not in (None, "order"):
                tok = f"{m_ord.group(1)}:"
                col, end_col, snippet = _line_span(raw_line, tok)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MIXED_QUESTION_SYNTAX",
                        line_no,
                        f"Cannot mix ordering step '{m_ord.group(1)}:' with '{qb.body_kind}' syntax.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            qb.body_kind = "order"
            qb.order_items.append((int(m_ord.group(1)), m_ord.group(2).rstrip(), line_no))
            continue

        # Wrong ordering delimiter like `1. Step` or `2) Step`
        if qb.prompt_lines:
            m_bad_ord = _MALFORMED_ORDER_DELIM_RE.match(raw_line)
            if m_bad_ord:
                next_line = lines[idx + 1] if idx + 1 < len(lines) else ""
                if qb.body_kind == "order" or _NEXT_ORDER_LOOKAHEAD_RE.match(next_line):
                    num_str = m_bad_ord.group(1)
                    delim = m_bad_ord.group(2)
                    bad_tok = f"{num_str}{delim}"
                    col, end_col, snippet = _line_span(raw_line, bad_tok)
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "MALFORMED_ORDER_DELIMITER",
                            line_no,
                            f"Use colon ':' for ordering steps ('{num_str}: ...') instead of '{delim}'.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue

        # Flashcard bullet: - ...
        m_bul = _BULLET_RE.match(raw_line)
        if m_bul:
            if qb.body_kind not in (None, "flash"):
                col, end_col, snippet = _line_span(raw_line, "-")
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MIXED_QUESTION_SYNTAX",
                        line_no,
                        f"Cannot mix flashcard bullet '-' with '{qb.body_kind}' syntax.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            qb.body_kind = "flash"
            qb.flash_bullets.append((m_bul.group(1).strip(), line_no))
            continue

        if (qb.prompt_lines or qb.body_kind == "flash") and _EMPTY_BULLET_RE.match(raw_line):
            col, end_col, snippet = _line_span(raw_line, "-")
            errors.append(
                _make_diagnostic(
                    "error",
                    "EMPTY_BULLET_TEXT",
                    line_no,
                    "Flashcard bullet '-' has no text.",
                    column=col,
                    end_column=end_col,
                    offending_text=snippet,
                )
            )
            qb.has_fatal_error = True
            continue

        # Empty or orphan question metadata directives appearing before any prompt
        if not qb.prompt_lines:
            m_empty_meta = _EMPTY_META_DIRECTIVE_RE.match(raw_line)
            if m_empty_meta:
                directive_name = f"{m_empty_meta.group(1)}:"
                col, end_col, snippet = _line_span(raw_line, directive_name)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "EMPTY_DIRECTIVE_VALUE",
                        line_no,
                        f"Directive '{directive_name}' is missing its value.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue
            m_orphan_meta = _ORPHAN_META_DIRECTIVE_RE.match(raw_line)
            if m_orphan_meta:
                directive_name = f"{m_orphan_meta.group(1)}:"
                col, end_col, snippet = _line_span(raw_line, directive_name)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "ORPHAN_QUESTION_DIRECTIVE",
                        line_no,
                        f"Directive '{directive_name}' appeared without a question prompt above it.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue

        # Question metadata lines (ONLY recognized after at least one prompt line exists,
        # so real prompts starting with 'Explain: ...' like bdp-61 parse cleanly as prompts!)
        if qb.prompt_lines:
            m_empty_ans = _EMPTY_ANS_RE.match(raw_line)
            if m_empty_ans:
                directive_name = f"{m_empty_ans.group(1)}:"
                col, end_col, snippet = _line_span(raw_line, directive_name)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "EMPTY_DIRECTIVE_VALUE",
                        line_no,
                        f"Directive '{directive_name}' is missing its answer value.",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue

            m_ans = _ANS_RE.match(raw_line)
            if m_ans:
                qb.ans_value = m_ans.group(1).strip()
                qb.ans_line = line_no
                continue

            m_exp = _EXPLAIN_RE.match(raw_line)
            if m_exp:
                exp_val = m_exp.group(1).strip()
                if not exp_val:
                    col, end_col, snippet = _line_span(raw_line, "Explain:")
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "EMPTY_DIRECTIVE_VALUE",
                            line_no,
                            "Directive 'Explain:' is missing its value.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue
                qb.explanation_lines.append(exp_val)
                continue

            m_hint = _HINT_RE.match(raw_line)
            if m_hint:
                hint_val = m_hint.group(1).strip()
                if not hint_val:
                    col, end_col, snippet = _line_span(raw_line, "Hint:")
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "EMPTY_DIRECTIVE_VALUE",
                            line_no,
                            "Directive 'Hint:' is missing its value.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue
                qb.hint = hint_val
                continue

            m_ref = _REF_RE.match(raw_line)
            if m_ref:
                ref_val = m_ref.group(1).strip()
                if not ref_val:
                    col, end_col, snippet = _line_span(raw_line, "Ref:")
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "EMPTY_DIRECTIVE_VALUE",
                            line_no,
                            "Directive 'Ref:' is missing its value.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue
                qb.ref = ref_val
                continue

            m_tags = _TAGS_RE.match(raw_line)
            if m_tags:
                raw_tags = re.split(r"[,،]", m_tags.group(1))
                parsed_tags = [t.strip() for t in raw_tags if t.strip()]
                if not parsed_tags:
                    col, end_col, snippet = _line_span(raw_line, "Tags:")
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "EMPTY_DIRECTIVE_VALUE",
                            line_no,
                            "Directive 'Tags:' is missing its value.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue
                qb.tags = parsed_tags
                continue

            m_src = _SOURCE_RE.match(raw_line)
            if m_src:
                src_val = m_src.group(1).strip()
                if not src_val:
                    col, end_col, snippet = _line_span(raw_line, "Source:")
                    errors.append(
                        _make_diagnostic(
                            "error",
                            "EMPTY_DIRECTIVE_VALUE",
                            line_no,
                            "Directive 'Source:' is missing its value.",
                            column=col,
                            end_column=end_col,
                            offending_text=snippet,
                        )
                    )
                    qb.has_fatal_error = True
                    continue
                qb.source = src_val
                continue

            # Malformed question directive missing ':' (e.g. `Ref = Slide 2`, `Ans B`, `Hint check`)
            m_bad_meta = _MALFORMED_META_DIRECTIVE_RE.match(raw_line)
            if m_bad_meta and (
                m_bad_meta.group(2) is not None
                or (qb.has_body_or_meta and not qb.explanation_lines)
            ):
                kw = m_bad_meta.group(1)
                col, end_col, snippet = _line_span(raw_line)
                errors.append(
                    _make_diagnostic(
                        "error",
                        "MALFORMED_DIRECTIVE",
                        line_no,
                        f"Directive '{kw}' is missing a colon ':' (expected '{kw}: <value>').",
                        column=col,
                        end_column=end_col,
                        offending_text=snippet,
                    )
                )
                qb.has_fatal_error = True
                continue

        # Prompt text line (or multi-line prompt continuation before body starts)
        if not qb.has_body_or_meta:
            qb.prompt_lines.append(stripped)
        elif qb.explanation_lines:
            qb.explanation_lines.append(stripped)
        else:
            col, end_col, snippet = _line_span(raw_line)
            errors.append(
                _make_diagnostic(
                    "error",
                    "UNEXPECTED_LINE",
                    line_no,
                    f"Unexpected line inside question block: {stripped!r}",
                    column=col,
                    end_column=end_col,
                    offending_text=snippet,
                )
            )
            qb.has_fatal_error = True

    flush_guide()
    flush_block()

    existing_map = _normalize_existing_hashes(existing_hashes)
    _apply_duplicate_checks(questions, warnings, existing_map)

    return _build_parse_result(
        source_format="sdtf",
        subjects=subjects,
        chapters=chapters,
        topics=topics,
        glossary=glossary,
        questions=questions,
        errors=errors,
        warnings=warnings,
    )


def parse_import(
    raw_text: str,
    *,
    existing_hashes: Mapping[str, set[str] | str] | set[str] | None = None,
) -> dict[str, Any]:
    """Parse ``SDTF v1`` plain text and return the canonical parsed DTO."""
    return parse_sdtf(raw_text, existing_hashes=existing_hashes)
