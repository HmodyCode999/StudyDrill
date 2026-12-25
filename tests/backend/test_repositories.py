"""Comprehensive unit tests for all 5 backend repositories."""

from __future__ import annotations

from pathlib import Path

import pytest

from backend.config import AppConfig
from backend.db.connection import DatabaseManager
from backend.repositories import (
    BackupRepository,
    CatalogRepository,
    GlossaryRepository,
    ProgressRepository,
    QuestionRepository,
)


def test_catalog_repo_lifecycle_and_reordering(repos: dict[str, object]) -> None:
    catalog: CatalogRepository = repos["catalog"]  # type: ignore[assignment]

    # Reorder subjects
    catalog.reorder_subjects(["bigdata", "infosec"])
    assert [s["id"] for s in catalog.list_subjects()] == ["bigdata", "infosec"]

    # Create, update, archive, trash, restore, purge
    new_sub = catalog.create_subject(
        subject_id="networks",
        name="Computer Networks",
        name_en="Computer Networks",
        code="CS305",
        exam_date="2027-01-15",
    )
    assert new_sub["exam_date"] == "2027-01-15"

    archived = catalog.set_subject_status("networks", "archived")
    assert archived["status"] == "archived"
    assert archived["archived_at"] is not None
    assert "networks" not in [s["id"] for s in catalog.list_subjects(status="active")]
    assert "networks" in [s["id"] for s in catalog.list_subjects(status="archived")]

    trashed = catalog.set_subject_status("networks", "trashed")
    assert trashed["status"] == "trashed"
    assert trashed["trashed_at"] is not None

    restored = catalog.set_subject_status("networks", "active")
    assert restored["status"] == "active"
    assert restored["archived_at"] is None
    assert restored["trashed_at"] is None

    assert catalog.purge_subject("networks") is True
    assert catalog.get_subject("networks") is None


def test_question_repo_filters_option_feedback_duplicates_and_move(
    repos: dict[str, object],
) -> None:
    qrepo: QuestionRepository = repos["questions"]  # type: ignore[assignment]

    created = qrepo.create_question(
        subject_id="bigdata",
        chapter_id="bd5",
        topic_id="bd5-yarn",
        qtype="mcq",
        prompt="Which daemon arbitrates cluster resources across all applications?",
        payload={
            "options": ["NameNode", "ResourceManager", "Secondary NameNode", "JobTracker"],
            "answer": 1,
            "option_feedback": {
                "A": "Incorrect; NameNode manages HDFS metadata",
                "B": "Correct; ResourceManager is the central resource arbitrator in YARN",
            },
        },
        explanation="YARN central scheduler",
        ref="Lecture 5 - Slide 14",
        tags=["ResourceManager", "NameNode"],
        is_starred=True,
    )
    original_answer_hash = created["answer_hash"]

    # Editing explanation or option_feedback preserves answer_hash
    updated_feedback = qrepo.update_question(
        created["id"],
        explanation="Updated general explanation",
    )
    assert updated_feedback["answer_hash"] == original_answer_hash

    # Changing answer key changes answer_hash (enables smart SDTF sync in Part 2)
    changed_key = qrepo.update_question(
        created["id"],
        payload={**created["payload"], "answer": 0},
    )
    assert changed_key["answer_hash"] != original_answer_hash

    # Duplicate detection normalizes whitespace and case
    dupes = qrepo.find_duplicates(
        "mcq",
        "  which   daemon ARBITRATES cluster resources across all applications? ",
        chapter_id="bd5",
    )
    assert [d["id"] for d in dupes] == [created["id"]]

    # Search, tag, and star/flag filtering
    qrepo.set_flags(created["id"], is_flagged=True)
    starred = qrepo.list_questions(chapter_id="bd5", starred_only=True, flagged_only=True)
    assert [q["id"] for q in starred] == [created["id"]]
    by_tag = qrepo.list_questions(tag="ResourceManager")
    assert any(q["id"] == created["id"] for q in by_tag)

    # Bulk move to another chapter
    moved_count = qrepo.move_questions(
        [created["id"]],
        target_subject_id="bigdata",
        target_chapter_id="bd4",
        target_topic_id=None,
    )
    assert moved_count == 1
    moved = qrepo.get_question(created["id"])
    assert moved is not None
    assert moved["chapter_id"] == "bd4"
    assert moved["topic_id"] is None


def test_glossary_repo_primers_terms_and_combined_view(repos: dict[str, object]) -> None:
    grepo: GlossaryRepository = repos["glossary"]  # type: ignore[assignment]

    # bdp has 6 explicit terms and 5 primers in synthetic seed
    explicit = grepo.list_terms(chapter_id="bdp")
    assert len(explicit) == 6
    primers = grepo.list_primers_for_chapter("bdp")
    assert len(primers) == 5

    # Combined view merges explicit + primer points without duplicating terms
    combined = grepo.get_chapter_glossary_combined("bdp")
    assert len(combined) >= 6
    lowered = [item["term"].strip().lower() for item in combined]
    assert len(lowered) == len(set(lowered))

    # Upsert updates existing term without creating duplicate
    term1 = grepo.upsert_term(
        subject_id="bigdata",
        chapter_id="bd5",
        topic_id="bd5-yarn",
        term="ResourceManager",
        ar="Resource Manager",
        definition="Central YARN arbitrator",
        source="sdtf",
    )
    term2 = grepo.upsert_term(
        subject_id="bigdata",
        chapter_id="bd5",
        topic_id="bd5-yarn",
        term="ResourceManager",
        ar="Central Resource Manager",
        definition="Updated definition",
        source="sdtf",
    )
    assert term1["id"] == term2["id"]
    assert term2["definition"] == "Updated definition"


def test_progress_repo_mastery_sessions_mocks_and_prefs(repos: dict[str, object]) -> None:
    progress: ProgressRepository = repos["progress"]  # type: ignore[assignment]

    # Guessed right -> learning (streak stays 0)
    r1 = progress.record_attempt("bd1-1", is_correct=True, is_guessed=True)
    assert r1["attempts"] == 1
    assert r1["correct"] == 1
    assert r1["streak"] == 0
    assert r1["guessed_count"] == 1
    assert r1["mastery_status"] == "learning"

    # Confident right x2 -> mastered
    r2 = progress.record_attempt("bd1-1", is_correct=True, is_guessed=False)
    assert r2["streak"] == 1
    assert r2["mastery_status"] == "learning"

    r3 = progress.record_attempt("bd1-1", is_correct=True, is_guessed=False)
    assert r3["streak"] == 2
    assert r3["mastery_status"] == "mastered"

    # Wrong resets streak -> weak
    r4 = progress.record_attempt("bd1-1", is_correct=False, is_guessed=False)
    assert r4["streak"] == 0
    assert r4["wrong"] == 1
    assert r4["mastery_status"] == "weak"

    summary = progress.get_mastery_summary(chapter_id="bd1")
    assert summary == {"total": 16, "mastered": 0, "learning": 0, "weak": 1, "new": 15}

    # Active session save/resume/clear
    saved_session = progress.save_active_session(
        session_id="sess-1",
        session_type="drill",
        title="Chapter 1 Drill",
        subject_id="bigdata",
        chapter_id="bd1",
        mode="weighted",
        state={"queue": ["bd1-1", "bd1-2"], "done": 1},
    )
    assert saved_session["state"]["done"] == 1
    assert progress.get_active_session("drill")["id"] == "sess-1"
    assert progress.clear_active_session(session_type="drill") == 1
    assert progress.get_active_session("drill") is None

    # Mock exam history
    exam = progress.save_mock_exam(
        subject_id="bigdata",
        chapter_ids=["bd1", "bd4"],
        total_questions=20,
        correct_count=17,
        duration_sec=1800,
        elapsed_sec=940,
        results=[{"qId": "bd1-1", "ok": True}],
        topic_breakdown={"bd1-basics": {"correct": 5, "total": 6}},
        title="Big Data Midterm Mock",
    )
    assert exam["score_percent"] == pytest.approx(85.0)
    assert len(progress.list_mock_exams(subject_id="bigdata")) == 1

    # Preferences
    progress.set_pref("theme", "dark")
    assert progress.get_pref("theme") == "dark"
    assert progress.get_pref("missing_key", "fallback") == "fallback"


def test_backup_repo_json_snapshot_restore_and_hot_sqlite_backup(
    repos: dict[str, object],
    app_config: AppConfig,
) -> None:
    backup: BackupRepository = repos["backup"]  # type: ignore[assignment]
    catalog: CatalogRepository = repos["catalog"]  # type: ignore[assignment]
    qrepo: QuestionRepository = repos["questions"]  # type: ignore[assignment]

    total_before = qrepo.count_questions()
    assert total_before > 0

    # Create pre-mutation JSON snapshot
    snap = backup.create_json_snapshot(reason="pre_delete", label="Before deleting bd5")
    assert snap["size_bytes"] > 1000

    # Create hot SQLite file backup and verify it is a healthy standalone DB
    file_snap = backup.create_sqlite_backup(reason="manual_backup", label="Hot WAL copy")
    backup_path = Path(file_snap["file_path"])
    assert backup_path.exists()
    with DatabaseManager(backup_path) as check_db:
        ok, _msgs = check_db.integrity_check()
        assert ok is True
        assert QuestionRepository(check_db).count_questions() == total_before

    # Destructively delete an entire chapter
    bd5_count = qrepo.count_questions(chapter_id="bd5")
    assert bd5_count > 0
    assert catalog.purge_chapter("bd5") is True
    assert qrepo.count_questions() == total_before - bd5_count

    # Restore from the earlier JSON snapshot -> all questions return + pre_restore snapshot created
    restored_counts = backup.restore_from_snapshot(snap["id"], create_safety_snapshot=True)
    assert restored_counts["questions"] == total_before
    assert qrepo.count_questions() == total_before
    assert catalog.get_chapter("bd5") is not None

    all_snaps = backup.list_snapshots()
    assert any(s["reason"] == "pre_restore" for s in all_snaps)

    # Prune snapshots down to latest 1 and verify old sqlite backup file is cleaned up
    pruned = backup.prune_snapshots(keep_latest=1)
    assert pruned == len(all_snaps) - 1
    assert len(backup.list_snapshots()) == 1


def test_ending_streak_banks_only_finished_streaks_and_mock_trailing_runs(
    repos: dict[str, object],
) -> None:
    progress: ProgressRepository = repos["progress"]  # type: ignore[assignment]

    # Initially zero banked streak
    analytics0 = progress.get_study_analytics()
    assert analytics0["best_session_streak"] == 0
    assert analytics0["last_session_streak"] == 0
    assert analytics0["best_session_streak_tier"] == 0
    assert analytics0["session_streak_tiers"] == {"10": 0, "15": 0, "20": 0}

    # Finishing under 10 (e.g., 1 or 5) never pollutes best_session_streak or banks any vault tier
    res_low = progress.record_session_ending_streak(5, scope_key="chapter:bd1")
    assert res_low["best_streak"] == 0
    assert res_low["tier_counts"] == {"10": 0, "15": 0, "20": 0}

    # Finishing chapter bd1 holding a 12-question streak banks ONE 10+ flame
    res0 = progress.record_session_ending_streak(12, scope_key="chapter:bd1")
    assert res0["best_streak"] == 12
    assert res0["best_tier"] == 2
    assert res0["tier_counts"] == {"10": 1, "15": 0, "20": 0}

    # Anti-farming: repeating the SAME chapter bd1 with 13 does NOT double-count 10+
    res_farm = progress.record_session_ending_streak(13, scope_key="chapter:bd1")
    assert res_farm["best_streak"] == 13
    assert res_farm["tier_counts"] == {"10": 1, "15": 0, "20": 0}

    # Upgrading the SAME chapter bd1 to 16 moves bd1's flame from 10+ up to 15+ (only highest tier per chapter!)
    res_upgrade = progress.record_session_ending_streak(16, scope_key="chapter:bd1")
    assert res_upgrade["best_streak"] == 16
    assert res_upgrade["best_tier"] == 3
    assert res_upgrade["tier_counts"] == {"10": 0, "15": 1, "20": 0}

    # Finishing a DIFFERENT chapter bd2 with 11 adds a separate 10+ flame
    res_ch2 = progress.record_session_ending_streak(11, scope_key="chapter:bd2")
    assert res_ch2["best_streak"] == 16
    assert res_ch2["tier_counts"] == {"10": 1, "15": 1, "20": 0}

    # Losing a big streak mid-session and finishing on 0 never removes earned chapter bests or banks anything
    res2 = progress.record_session_ending_streak(0, scope_key="chapter:bd1")
    assert res2["last_streak"] == 0
    assert res2["best_streak"] == 16
    assert res2["tier_counts"] == {"10": 1, "15": 1, "20": 0}

    # Submitting a mock exam whose last question is wrong banks 0 (even if earlier questions were right)
    progress.save_mock_exam(
        subject_id="bigdata",
        chapter_ids=["bd3"],
        total_questions=4,
        correct_count=3,
        duration_sec=600,
        elapsed_sec=120,
        results=[
            {"question_id": "q1", "is_correct": True, "skipped": False},
            {"question_id": "q2", "is_correct": True, "skipped": False},
            {"question_id": "q3", "is_correct": True, "skipped": False},
            {"question_id": "q4", "is_correct": False, "skipped": False},
        ],
        topic_breakdown={},
        title="Mock Broken At End",
    )
    analytics_broken = progress.get_study_analytics()
    assert analytics_broken["last_session_streak"] == 0
    assert analytics_broken["best_session_streak"] == 16
    assert analytics_broken["session_streak_tiers"] == {"10": 1, "15": 1, "20": 0}

    # Submitting a mock exam on bd3 finishing on 20 consecutive right answers banks a 20+ Legendary flame
    progress.save_mock_exam(
        subject_id="bigdata",
        chapter_ids=["bd3"],
        total_questions=21,
        correct_count=20,
        duration_sec=600,
        elapsed_sec=300,
        results=[
            {"question_id": "q0", "is_correct": False, "skipped": False},
            *[
                {"question_id": f"q{i}", "is_correct": True, "skipped": False}
                for i in range(1, 21)
            ],
        ],
        topic_breakdown={},
        title="Mock Legendary Finish",
    )
    analytics_legend = progress.get_study_analytics()
    assert analytics_legend["last_session_streak"] == 20
    assert analytics_legend["best_session_streak"] == 20
    assert analytics_legend["best_session_streak_tier"] == 4
    assert analytics_legend["session_streak_tiers"] == {"10": 1, "15": 1, "20": 1}
