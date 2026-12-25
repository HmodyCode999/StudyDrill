"""Tests for upgraded SDTF IDE diagnostics (line/col/span/category) and AI prompt feedback rule."""

from __future__ import annotations

from backend.db.connection import DatabaseManager
from backend.parser.sdtf_parser import parse_sdtf
from backend.parser.sdtf_serializer import import_sdtf_bundle
from backend.repositories import CatalogRepository, ProgressRepository, QuestionRepository
from backend.services.prompt_builder import PromptBuilder
from backend.services.structure_ops import StructureOpsService


def test_sdtf_parser_reports_specific_ide_diagnostics_with_columns_and_categories() -> None:
    doc = "\n".join(
        [
            "## Topic: Wrong Header Level",
            "",
            "[@id: unclosed-id",
            "Question with broken star?",
            "A: First",
            "* B: Space after star",
            "",
            "Question with parenthesis delimiter?",
            "A) Wrong delimiter",
            "*B: Good option",
            "",
            "Question with empty option?",
            "A:",
            "*B: Non empty",
            "",
            "Order with dots:",
            "1. Step one",
            "2. Step two",
            "",
            "Summary:",
            "",
            "### Topic: Valid Topic",
            "Compare: TCP vs UDP without pipe separator",
            "",
            "Choice with out-of-range letter?",
            "*A: Alpha",
            "B: Beta",
            "I: Too far",
            "",
            "Short answer missing value?",
            "Ans:",
        ]
    )

    res = parse_sdtf(doc)
    assert res["valid"] is False

    err_by_code = {e["code"]: e for e in res["errors"]}
    warn_by_code = {w["code"]: w for w in res["warnings"]}

    assert err_by_code["MALFORMED_HEADER"]["line"] == 1
    assert err_by_code["MALFORMED_HEADER"]["category"] == "structure"
    assert err_by_code["MALFORMED_HEADER"]["column"] == 1

    assert err_by_code["MALFORMED_ID_TAG"]["line"] == 3
    assert err_by_code["MALFORMED_ID_TAG"]["category"] == "syntax"

    assert err_by_code["MALFORMED_OPTION_STAR"]["line"] == 6
    assert err_by_code["MALFORMED_OPTION_STAR"]["offending_text"] == "* B:"

    assert err_by_code["MALFORMED_OPTION_DELIMITER"]["line"] == 9
    assert err_by_code["MALFORMED_OPTION_DELIMITER"]["offending_text"] == "A)"

    assert err_by_code["EMPTY_OPTION_TEXT"]["line"] == 13
    assert err_by_code["EMPTY_OPTION_TEXT"]["offending_text"] == "A:"

    assert err_by_code["MALFORMED_ORDER_DELIMITER"]["line"] == 17
    assert err_by_code["MALFORMED_ORDER_DELIMITER"]["offending_text"] == "1."

    assert err_by_code["OPTION_LETTER_OUT_OF_RANGE"]["line"] == 28
    assert err_by_code["OPTION_LETTER_OUT_OF_RANGE"]["offending_text"] == "I:"

    assert "EMPTY_DIRECTIVE_VALUE" in err_by_code
    assert warn_by_code["MALFORMED_COMPARE_DIRECTIVE"]["line"] == 23
    assert warn_by_code["MALFORMED_COMPARE_DIRECTIVE"]["category"] == "directive"


def test_ai_prompt_instructs_direct_correct_feedback_without_redundant_prefix(
    seeded_db: DatabaseManager,
) -> None:
    builder = PromptBuilder(seeded_db)
    guide = builder.load_ai_guide()
    assert "Direct Correct-Option Feedback" in guide
    assert "\nb: Correct;" not in guide
    assert "\na: Correct;" not in guide

    built = builder.build_prompt(mode="new_chapter", subject_id="bigdata")
    assert "NO leading \"Correct\"" in built["prompt_text"]
    assert "Direct Correct-Option Feedback" in built["prompt_text"]


def test_sdtf_parser_catches_empty_metadata_directives_feedback_and_malformed_constructs() -> None:
    doc = "\n".join(
        [
            "Topic: Missing Hash Header",
            "# Random Markdown Heading",
            "Ref: Orphan ref before any question",
            "",
            "Question with empty ref and feedback?",
            "*A: Right",
            "a:",
            "B: Wrong",
            "Ref:",
            "",
            "Question with missing colon on directive?",
            "*A: Alpha",
            "B: Beta",
            "Ref Slide 4",
            "",
            "Question with empty hint?",
            "Ans: 42",
            "Hint:",
        ]
    )

    res = parse_sdtf(doc)
    assert res["valid"] is False
    codes = [e["code"] for e in res["errors"]]

    assert "MALFORMED_HEADER" in codes
    assert "UNKNOWN_HEADER_SYNTAX" in codes
    assert "ORPHAN_QUESTION_DIRECTIVE" in codes
    assert "EMPTY_FEEDBACK_TEXT" in codes
    assert "EMPTY_DIRECTIVE_VALUE" in codes
    assert "MALFORMED_DIRECTIVE" in codes

    empty_directives = [e["offending_text"] for e in res["errors"] if e["code"] == "EMPTY_DIRECTIVE_VALUE"]
    assert "Ref:" in empty_directives
    assert "Hint:" in empty_directives


def test_ai_prompt_builder_supports_per_type_counts_and_percent_distribution(
    seeded_db: DatabaseManager,
) -> None:
    builder = PromptBuilder(seeded_db)

    per_type = builder.build_prompt(
        mode="new_chapter",
        subject_id="bigdata",
        question_types=["mcq", "tf", "order"],
        question_distribution={
            "mode": "per_type",
            "type_counts": {"mcq": 12, "tf": 5, "order": 3},
        },
    )
    assert "20 Total" in per_type["prompt_text"]
    assert "MCQ: 12, TF: 5, ORDER: 3" in per_type["prompt_text"]

    percent = builder.build_prompt(
        mode="new_chapter",
        subject_id="bigdata",
        target_question_count=30,
        question_types=["mcq", "short"],
        question_distribution={
            "mode": "percent",
            "type_percents": {"mcq": 70, "short": 30},
        },
    )
    assert "30 Total" in percent["prompt_text"]
    assert "MCQ: 70%, SHORT: 30%" in percent["prompt_text"]


def test_move_chapter_across_subjects_preserves_questions_glossary_and_progress(
    seeded_db: DatabaseManager,
) -> None:
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    progress = ProgressRepository(seeded_db)
    ops = StructureOpsService(seeded_db)

    subjects = catalog.list_subjects(status="active")
    assert len(subjects) >= 2
    src_sub = subjects[0]["id"]
    dst_sub = subjects[1]["id"]
    src_chapters = catalog.list_chapters(subject_id=src_sub, status="active")
    assert src_chapters
    ch_id = src_chapters[0]["id"]

    qs_before = qrepo.list_questions(chapter_id=ch_id, status="active")
    assert qs_before
    first_qid = qs_before[0]["id"]
    progress.record_attempt(first_qid, is_correct=True)

    result = ops.move_chapter(ch_id, dst_sub, create_snapshot=True)
    assert result["moved"] is True
    assert result["source_subject_id"] == src_sub
    assert result["target_subject_id"] == dst_sub
    assert result["snapshot_id"] is not None

    moved_ch = catalog.get_chapter(ch_id)
    assert moved_ch is not None and moved_ch["subject_id"] == dst_sub

    # Composite FK ON UPDATE CASCADE moved every question to dst_sub and preserved progress
    moved_q = qrepo.get_question(first_qid)
    assert moved_q is not None and moved_q["subject_id"] == dst_sub
    prog = progress.get_progress(first_qid)
    assert prog is not None and prog["correct"] == 1


def test_import_standalone_chapter_auto_creates_general_subject(
    seeded_db: DatabaseManager,
) -> None:
    catalog = CatalogRepository(seeded_db)
    sdtf_doc = "\n".join(
        [
            "## Chapter: Standalone Chapter | standalone-ch",
            "### Topic: Basics",
            "",
            "What is 2 + 2?",
            "A: 3",
            "*B: 4",
        ]
    )
    res = import_sdtf_bundle(seeded_db, sdtf_doc)
    assert res["ok"] is True
    assert "general" in res["created_subjects"]
    assert "standalone-ch" in res["created_chapters"]
    general_sub = catalog.get_subject("general")
    assert general_sub is not None
    assert general_sub["name"] == "الرئيسية"
    assert general_sub["icon"] == "inbox"
    assert general_sub["color"] == "#64748b"


def test_study_analytics_tracks_daily_streak_retention_and_survives_delete(tmp_path) -> None:
    """Persistent study_activity_log tracks 24h+ long-term retention & daily streak even after deletes."""
    from datetime import UTC, datetime, timedelta

    from backend.config import build_config
    from backend.db.connection import DatabaseManager
    from backend.db.migrator import apply_migrations
    from backend.repositories.catalog_repo import CatalogRepository
    from backend.repositories.progress_repo import ProgressRepository
    from backend.repositories.question_repo import QuestionRepository

    cfg = build_config(data_dir_override=tmp_path, ensure_dirs=True)
    db = DatabaseManager(cfg.db_path)
    apply_migrations(db, cfg.migrations_dir)
    catalog = CatalogRepository(db)
    questions = QuestionRepository(db)
    progress = ProgressRepository(db)

    try:
        sub = catalog.create_subject(name="Networks", name_en="Networks", code="NET101")
        ch = catalog.create_chapter(subject_id=sub["id"], name="Ch 1")
        q1 = questions.create_question(
            subject_id=sub["id"],
            chapter_id=ch["id"],
            qtype="mcq",
            prompt="What is TCP?",
            payload={"options": ["A", "B"], "answer": 0},
        )
        q2 = questions.create_question(
            subject_id=sub["id"],
            chapter_id=ch["id"],
            qtype="mcq",
            prompt="What is UDP?",
            payload={"options": ["A", "B"], "answer": 1},
        )

        now = datetime.now(UTC)
        # Anchor yesterday cleanly to (today - 1 day) while keeping >= 24h gap to today
        today_mid = now.replace(hour=14, minute=0, second=0, microsecond=0)
        yesterday_mid = today_mid - timedelta(days=1, hours=1)
        yesterday_ms = int(yesterday_mid.timestamp() * 1000)
        today_ms = int(today_mid.timestamp() * 1000)

        # 5 answers yesterday (meets daily goal=5)
        for offset in range(5):
            progress.record_attempt(
                q1["id"] if offset % 2 == 0 else q2["id"],
                is_correct=True,
                answered_at_ms=yesterday_ms + offset * 1000,
            )

        # 5 answers today (>24h later -> proves long-term retention!)
        for offset in range(5):
            progress.record_attempt(
                q1["id"] if offset % 2 == 0 else q2["id"],
                is_correct=True,
                answered_at_ms=today_ms + offset * 1000,
            )

        # Delete the entire subject -> activity log must preserve earned streaks & retention!
        catalog.purge_subject(sub["id"])

        analytics = progress.get_study_analytics(daily_goal=5)
        assert analytics["daily_streak"] == 2
        assert analytics["best_daily_streak"] == 2
        assert analytics["today_answered"] == 5
        assert analytics["total_answered_all_time"] == 10
        assert analytics["long_term_retained"] == 2
        assert analytics["retention_rate"] == 100
    finally:
        db.close()
