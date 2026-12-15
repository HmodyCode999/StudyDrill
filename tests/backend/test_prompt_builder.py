"""Tests for internal English SDTF prompt guide integrity and language-parameterized PromptBuilder."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from backend.bridge_api import BridgeAPI
from backend.db.connection import DatabaseManager
from backend.services.prompt_builder import DEFAULT_GUIDE_RELATIVE_PATH, PromptBuilder

_ARABIC_CHAR_RE = re.compile(r"[\u0600-\u06FF]")


def test_internal_sdtf_guide_exists_in_english_and_is_decoupled_from_root_ai_md(
    seeded_db: DatabaseManager,
    project_root: Path,
) -> None:
    """Internal SDTF guide must live under backend/prompts/sdtf_guide.md and document the full spec."""
    guide_path = (project_root / DEFAULT_GUIDE_RELATIVE_PATH).resolve()
    assert guide_path.exists()

    default_builder = PromptBuilder(seeded_db)
    assert default_builder.ai_md_path == guide_path
    assert default_builder.ai_md_path != (project_root / "AI.md").resolve()

    content = guide_path.read_text(encoding="utf-8")

    assert not _ARABIC_CHAR_RE.search(content), "SDTF guide specification must be written purely in English"

    required_tokens = [
        "SDTF v1",
        "# Subject:",
        "## Chapter:",
        "### Topic:",
        "Summary:",
        "Point:",
        "Compare:",
        "Term:",
        "[@id:",
        "Ans:",
        "Explain:",
        "Hint:",
        "Ref:",
        "Tags:",
        "*B:",
        "a:",
        "b:",
        "1:",
        "- Authentication:",
        "ANSWER_LENGTH_BIAS",
        "SECTION: CORE_SPEC",
        "END_SECTION: CORE_SPEC",
        "SECTION: AUDIT_PROMPT",
        "END_SECTION: AUDIT_PROMPT",
    ]
    for token in required_tokens:
        assert token in content, f"SDTF guide missing required specification token: {token!r}"


def test_prompt_builder_outputs_english_and_injects_context_for_all_four_modes(
    seeded_db: DatabaseManager,
) -> None:
    """PromptBuilder builds English prompts across all 4 modes with default English/Arabic languages."""
    builder = PromptBuilder(seeded_db)

    # 1. new_subject mode lists existing subjects and injects default language configuration
    p_sub = builder.build_prompt(
        mode="new_subject",
        user_notes="Focus on practical Midterm scenario questions",
        target_question_count=20,
        question_types=["mcq", "tf", "short"],
    )
    assert p_sub["mode"] == "new_subject"
    assert "Exam / Question Language: English" in p_sub["prompt_text"]
    assert "Explanation / Simplification Language: Arabic" in p_sub["prompt_text"]
    assert "clear Arabic or academic colloquial Arabic" in p_sub["prompt_text"]
    assert "infosec" in p_sub["prompt_text"]
    assert "bigdata" in p_sub["prompt_text"]
    assert "20 questions" in p_sub["prompt_text"]
    assert "Focus on practical Midterm scenario questions" in p_sub["prompt_text"]
    assert p_sub["context_summary"]["exam_language"] == "English"
    assert p_sub["context_summary"]["explanation_language"] == "Arabic"
    assert p_sub["context_summary"]["style_samples_count"] == 3
    assert p_sub["context_summary"]["estimated_tokens"] > 100

    # 2. new_chapter mode injects subject metadata + existing chapters + source-material gate & open coverage
    p_ch = builder.build_prompt(mode="new_chapter", subject_id="bigdata")
    assert "TST202" in p_ch["prompt_text"]
    assert "bd5" in p_ch["prompt_text"]
    assert "bdp" in p_ch["prompt_text"]
    assert "Existing Chapters in This Subject:" in p_ch["prompt_text"]
    assert "Mandatory Source Material Gate" in p_ch["prompt_text"]
    assert "STOP & ASK" in p_ch["prompt_text"]
    assert "No Fixed Question Limit" in p_ch["prompt_text"]
    assert "micro-topics" in p_ch["prompt_text"]
    assert "## Source Material (Required Before Generating)" in p_ch["prompt_text"]
    assert p_ch["context_summary"]["subject_id"] == "bigdata"

    # 3. add_content mode injects existing chapter topics (slugs + counts) + glossary + samples
    p_add = builder.build_prompt(mode="add_content", chapter_id="bdp", topic_id="bdp-df")
    assert "bdp-df" in p_add["prompt_text"]
    assert "bdp-intro" in p_add["prompt_text"]
    assert "Existing Glossary Terms" in p_add["prompt_text"]
    assert p_add["context_summary"]["existing_topics_count"] >= 5
    assert p_add["context_summary"]["style_samples_count"] == 3

    # 4. audit_upgrade mode injects English audit rules + serialized SDTF with [@id: ...] tags
    p_audit = builder.build_prompt(
        mode="audit_upgrade",
        chapter_id="bd5",
        topic_id="bd5-yarn",
        audit_limit=4,
    )
    assert "Quality Audit & Upgrade Prompt" in p_audit["prompt_text"]
    assert "[@id:" in p_audit["prompt_text"]
    assert "Never delete, rename, or reorder any `[@id: ...]` tag" in p_audit["prompt_text"]
    assert "## Source Material (Required Before Generating)" not in p_audit["prompt_text"]
    assert "Exam / Question Language: English" in p_audit["prompt_text"]
    assert "Explanation / Simplification Language: Arabic" in p_audit["prompt_text"]


def test_prompt_builder_and_bridge_support_custom_exam_and_explanation_languages(
    seeded_db: DatabaseManager,
) -> None:
    """Switching exam_language and explanation_language updates prompt directives and bridge output."""
    builder = PromptBuilder(seeded_db)

    p_custom = builder.build_prompt(
        mode="add_content",
        chapter_id="bd5",
        exam_language="French",
        explanation_language="English",
        include_full_spec=False,
        style_sample_count=0,
    )
    assert "Exam / Question Language: French" in p_custom["prompt_text"]
    assert "Explanation / Simplification Language: English" in p_custom["prompt_text"]
    assert "clearly and concisely in English" in p_custom["prompt_text"]
    assert "academic colloquial Arabic" not in p_custom["prompt_text"]
    assert p_custom["context_summary"]["exam_language"] == "French"
    assert p_custom["context_summary"]["explanation_language"] == "English"

    # Verify BridgeAPI forwards exam_language & explanation_language through options
    api = BridgeAPI(seeded_db)
    resp = api.build_ai_prompt(
        mode="new_chapter",
        subject_id="infosec",
        options={
            "exam_language": "German",
            "explanation_language": "Spanish",
            "include_full_spec": False,
            "style_sample_count": 0,
        },
    )
    assert resp["ok"] is True
    assert "Exam / Question Language: German" in resp["data"]["prompt_text"]
    assert "Explanation / Simplification Language: Spanish" in resp["data"]["prompt_text"]
    assert resp["data"]["context_summary"]["exam_language"] == "German"
    assert resp["data"]["context_summary"]["explanation_language"] == "Spanish"

    # Verify get_app_help_doc returns the root AI.md map in pure English with metadata
    help_doc = api.get_app_help_doc()
    assert help_doc["ok"] is True
    doc_text = help_doc["data"]["content"]
    assert not _ARABIC_CHAR_RE.search(doc_text), "Root AI.md app map should stay pure English"
    assert "StudyDrill" in doc_text
    assert "Hmody Code" in doc_text
    assert "https://github.com/HmodyCode999/StudyDrill" in doc_text
    assert "Frontend Screen & Tab Map" in doc_text
    assert "Onboarding & Support Assistant" in doc_text
    assert "one step at a time" in doc_text
    assert "3-Step Quick Onboarding" in doc_text


def test_prompt_builder_validation_errors(
    seeded_db: DatabaseManager,
    tmp_path: Path,
) -> None:
    builder = PromptBuilder(seeded_db)

    with pytest.raises(ValueError, match="Invalid prompt mode"):
        builder.build_prompt(mode="unknown_mode")

    with pytest.raises(ValueError, match="requires chapter_id or topic_id"):
        builder.build_prompt(mode="audit_upgrade")

    with pytest.raises(KeyError, match="Chapter not found"):
        builder.build_prompt(mode="add_content", chapter_id="nonexistent-ch")

    missing_builder = PromptBuilder(seeded_db, ai_md_path=tmp_path / "MISSING_AI.md")
    with pytest.raises(FileNotFoundError):
        missing_builder.load_ai_guide()
