"""Golden fixture and edge-case tests for the pure SDTF v1 parser."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from backend.parser.sdtf_parser import (
    compute_norm_hash,
    parse_import,
    parse_sdtf,
)

GOLDEN_PATH = Path(__file__).resolve().parents[1] / "fixtures" / "sdtf_golden.json"
GOLDEN_DATA = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def _build_existing_hashes(case: dict[str, Any]) -> dict[str, set[str]] | None:
    raw = case.get("existing_hashes")
    if not isinstance(raw, dict):
        return None
    mapping: dict[str, set[str]] = {}
    for qid, spec in raw.items():
        digest = compute_norm_hash(spec["qtype"], spec["prompt"])
        mapping.setdefault(digest, set()).add(qid)
    return mapping


@pytest.mark.parametrize("case", GOLDEN_DATA["cases"], ids=[c["id"] for c in GOLDEN_DATA["cases"]])
def test_sdtf_golden_fixture_cases(case: dict[str, Any]) -> None:
    """Every case in tests/fixtures/sdtf_golden.json must match parser output exactly."""
    existing = _build_existing_hashes(case)
    result = parse_import(case["input"], existing_hashes=existing)
    expected = case["expected"]

    assert result["source_format"] == expected["source_format"]
    assert result["valid"] is expected["valid"]

    if "subjects" in expected:
        assert len(result["subjects"]) == len(expected["subjects"])
        for got, want in zip(result["subjects"], expected["subjects"], strict=True):
            for key, val in want.items():
                assert got[key] == val

    if "chapters" in expected:
        assert len(result["chapters"]) == len(expected["chapters"])
        for got, want in zip(result["chapters"], expected["chapters"], strict=True):
            for key, val in want.items():
                assert got[key] == val

    if "topics" in expected:
        assert len(result["topics"]) == len(expected["topics"])
        for got, want in zip(result["topics"], expected["topics"], strict=True):
            for key, val in want.items():
                assert got[key] == val

    if "glossary" in expected:
        assert len(result["glossary"]) == len(expected["glossary"])
        for got, want in zip(result["glossary"], expected["glossary"], strict=True):
            for key, val in want.items():
                assert got[key] == val

    if "questions" in expected:
        assert len(result["questions"]) == len(expected["questions"])
        for got, want in zip(result["questions"], expected["questions"], strict=True):
            for key, val in want.items():
                assert got[key] == val

    if "questions_count" in expected:
        assert len(result["questions"]) == expected["questions_count"]

    if "error_codes" in expected:
        assert [e["code"] for e in result["errors"]] == expected["error_codes"]

    if "errors" in expected:
        assert len(result["errors"]) == len(expected["errors"])
        for got_e, want_e in zip(result["errors"], expected["errors"], strict=True):
            assert got_e["code"] == want_e["code"]
            assert got_e["line"] == want_e["line"]
            if "column" in want_e:
                assert got_e.get("column") == want_e["column"]
            if "end_column" in want_e:
                assert got_e.get("end_column") == want_e["end_column"]
            if "category" in want_e:
                assert got_e.get("category") == want_e["category"]
            if "offending_text" in want_e:
                assert got_e.get("offending_text") == want_e["offending_text"]

    if "warning_codes" in expected:
        assert [w["code"] for w in result["warnings"]] == expected["warning_codes"]

    if "warnings" in expected:
        assert len(result["warnings"]) == len(expected["warnings"])
        for got_w, want_w in zip(result["warnings"], expected["warnings"], strict=True):
            assert got_w["code"] == want_w["code"]
            assert got_w["line"] == want_w["line"]
            if "column" in want_w:
                assert got_w.get("column") == want_w["column"]
            if "end_column" in want_w:
                assert got_w.get("end_column") == want_w["end_column"]
            if "category" in want_w:
                assert got_w.get("category") == want_w["category"]
            if "offending_text" in want_w:
                assert got_w.get("offending_text") == want_w["offending_text"]
            assert got_w["line"] == want_w["line"]


def test_sdtf_parser_edge_cases_and_escaping() -> None:
    """Escaped pipes, multi-line code prompts, empty input, and fine-grained diagnostics."""
    empty = parse_import("   \n\n  ")
    assert empty["valid"] is True
    assert empty["questions"] == []

    # Escaped pipes inside Point:, Compare:, Term:, and short Ans:
    escaped_doc = """
### Topic: Unix Pipes | unix-pipes
Summary: Using pipes in shell
Point: Pipe \\| Operator | Pipe Operator | Connects stdout \\| stdin | ls \\| grep py
Compare: \\| vs > | First chains commands \\| second redirects to file
Term: Filter \\| Stage | Filter Stage | Transforms stream | cat a \\| wc -l

Which symbol pipes stdout to stdin in POSIX shells?
Ans: \\| | pipe
Explain: The vertical bar character pipes streams.
"""
    res = parse_sdtf(escaped_doc)
    assert res["valid"] is True
    assert res["topics"][0]["primer"]["points"][0]["term"] == "Pipe | Operator"
    assert res["topics"][0]["primer"]["points"][0]["example"] == "ls | grep py"
    assert res["topics"][0]["primer"]["compare"][0]["a"] == "|"
    assert res["glossary"][0]["term"] == "Filter | Stage"
    assert res["questions"][0]["payload"]["accepted"] == ["|", "pipe"]

    # Multi-line code prompt
    code_prompt = """
What does this PySpark snippet return?
df.filter(df.age > 20).count()
*A: Number of rows with age > 20
a: Correct; count() is an Action returning row count.
B: A new lazy DataFrame
b: Wrong; count() triggers execution immediately.
"""
    code_res = parse_sdtf(code_prompt)
    assert code_res["valid"] is True
    assert "\ndf.filter(df.age > 20).count()" in code_res["questions"][0]["prompt"]

    # Diagnostic edge cases: empty [@id:], duplicate option letter, orphan primer, non-sequential order
    bad_doc = """Summary: Orphan summary before any topic

[@id:]
Broken id question?
*A: Yes
B: No

Duplicate letter test?
*A: One
A: Two

Order warning test:
1: First
3: Third
2: Second

Bare prompt without body
"""
    bad_res = parse_sdtf(bad_doc)
    assert bad_res["valid"] is False
    error_codes = {e["code"] for e in bad_res["errors"]}
    warning_codes = {w["code"] for w in bad_res["warnings"]}
    assert "INVALID_ID_TAG" in error_codes
    assert "DUPLICATE_OPTION_LETTER" in error_codes
    assert "UNRECOGNIZED_QUESTION_BLOCK" in error_codes
    assert "ORPHAN_PRIMER_DIRECTIVE" in warning_codes
    assert "NON_SEQUENTIAL_ORDER_NUMBERS" in warning_codes

