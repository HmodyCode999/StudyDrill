"""Comprehensive tests for StructureOpsService (ch1 split, merge, archive/trash/purge) and BridgeAPI."""

from __future__ import annotations

from backend.bridge_api import BridgeAPI
from backend.config import AppConfig
from backend.db.connection import DatabaseManager
from backend.repositories import (
    BackupRepository,
    CatalogRepository,
    GlossaryRepository,
    ProgressRepository,
    QuestionRepository,
)
from backend.services.structure_ops import StructureOpsService


def test_split_ch1_preserves_all_300_questions_primers_and_progress(
    seeded_db: DatabaseManager,
    app_config: AppConfig,
) -> None:
    """Splitting ch1 (300 questions) preserves 100% of question_progress, primers, and creates a snapshot."""
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)
    prepo = ProgressRepository(seeded_db)
    backup = BackupRepository(seeded_db, backups_dir=app_config.backups_dir)
    ops = StructureOpsService(seeded_db, backup_repo=backup)

    ch1_topics = catalog.list_topics(chapter_id="ch1", status="active")
    assert len(ch1_topics) >= 4
    move_topics = [ch1_topics[1]["id"], ch1_topics[2]["id"]]
    stay_topic = ch1_topics[0]["id"]

    # Record rich progress across both moving topics AND staying topic
    moving_qs = qrepo.list_questions(topic_id=move_topics[0], status="active")
    staying_qs = qrepo.list_questions(topic_id=stay_topic, status="active")
    assert len(moving_qs) >= 5 and len(staying_qs) >= 5

    tracked_moving = moving_qs[:3]
    tracked_staying = staying_qs[:2]
    for idx, q in enumerate(tracked_moving):
        prepo.record_attempt(q["id"], is_correct=True)
        if idx % 2 == 0:
            prepo.record_attempt(q["id"], is_correct=True)
        else:
            prepo.record_attempt(q["id"], is_correct=False)
    for q in tracked_staying:
        prepo.record_attempt(q["id"], is_correct=True)
        prepo.record_attempt(q["id"], is_correct=True)

    before_progress = prepo.get_progress_map(
        [q["id"] for q in [*tracked_moving, *tracked_staying]]
    )
    before_primer_summary = grepo.get_primer(move_topics[0])["summary"]

    total_ch1_before = qrepo.count_questions(chapter_id="ch1", status="active")
    # Execute split of ch1 into ch1-part2
    result = ops.split_chapter(
        "ch1",
        new_chapter_name="Chapter 1 (Part 2): CIA & Models",
        new_chapter_id="ch1-part2",
        new_chapter_name_en="Chapter 1 (Part 2): CIA & Models",
        topic_ids=move_topics,
    )

    assert result["new_chapter"]["id"] == "ch1-part2"
    assert result["snapshot_id"] is not None
    assert result["moved_topic_ids"] == move_topics
    assert result["moved_question_count"] + result["remaining_question_count"] == total_ch1_before

    # Verify primers moved cleanly with their topics
    assert grepo.get_primer(move_topics[0])["summary"] == before_primer_summary
    assert catalog.get_topic(move_topics[0])["chapter_id"] == "ch1-part2"

    # Verify 100% of question_progress rows are preserved identically
    after_progress = prepo.get_progress_map(
        [q["id"] for q in [*tracked_moving, *tracked_staying]]
    )
    assert after_progress == before_progress

    # Verify moved questions now belong to ch1-part2 while staying questions remain in ch1
    for q in tracked_moving:
        moved_row = qrepo.get_question(q["id"])
        assert moved_row is not None and moved_row["chapter_id"] == "ch1-part2"
    for q in tracked_staying:
        stay_row = qrepo.get_question(q["id"])
        assert stay_row is not None and stay_row["chapter_id"] == "ch1"

    # Also test splitting explicit individual question_ids out of ch1-part2
    split_by_q = ops.split_chapter(
        "ch1-part2",
        new_chapter_name="Focused Questions",
        new_chapter_id="ch1-focus",
        question_ids=[tracked_moving[0]["id"], tracked_moving[1]["id"]],
    )
    assert split_by_q["moved_question_count"] == 2
    assert len(split_by_q["cloned_topic_ids"]) == 1
    assert qrepo.get_question(tracked_moving[0]["id"])["chapter_id"] == "ch1-focus"
    assert prepo.get_progress(tracked_moving[0]["id"]) == before_progress[tracked_moving[0]["id"]]


def test_split_topic_merge_chapters_merge_topics_and_reorder(
    seeded_db: DatabaseManager,
    app_config: AppConfig,
) -> None:
    """Split topic, merge topics, merge chapters (with colliding slugs/terms), bulk move, and reorder."""
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)
    prepo = ProgressRepository(seeded_db)
    backup = BackupRepository(seeded_db, backups_dir=app_config.backups_dir)
    ops = StructureOpsService(seeded_db, backup_repo=backup)

    # 1. Reorder subjects & chapters
    ops.reorder_entities("subject", ["bigdata", "infosec"])
    assert [s["id"] for s in catalog.list_subjects()] == ["bigdata", "infosec"]

    bd_chapters = [c["id"] for c in catalog.list_chapters(subject_id="bigdata")]
    reversed_bd = list(reversed(bd_chapters))
    ops.reorder_entities("chapter", reversed_bd, parent_id="bigdata")
    assert [c["id"] for c in catalog.list_chapters(subject_id="bigdata")] == reversed_bd

    # 2. Split topic bd5-mr into a sibling topic while preserving progress
    mr_qs = qrepo.list_questions(topic_id="bd5-mr", status="active")
    subset_ids = [mr_qs[0]["id"], mr_qs[1]["id"]]
    prepo.record_attempt(subset_ids[0], is_correct=True)
    prepo.record_attempt(subset_ids[0], is_correct=True)

    st_res = ops.split_topic(
        "bd5-mr",
        new_topic_title="Advanced MapReduce Questions",
        new_topic_slug="bd5-mr-adv",
        question_ids=subset_ids,
    )
    new_tid = st_res["new_topic"]["id"]
    assert st_res["moved_question_count"] == 2
    assert qrepo.get_question(subset_ids[0])["topic_id"] == new_tid
    assert prepo.get_progress(subset_ids[0])["streak"] == 2

    # 3. Merge that new topic back into bd5-mr
    mt_res = ops.merge_topics([new_tid], "bd5-mr")
    assert mt_res["moved_questions_count"] == 2
    assert catalog.get_topic(new_tid)["status"] == "trashed"
    assert qrepo.get_question(subset_ids[0])["topic_id"] == "bd5-mr"
    assert prepo.get_progress(subset_ids[0])["streak"] == 2

    # 4. Merge chapters bd4 into bd5 (test duplicate glossary term handling too)
    grepo.upsert_term(
        subject_id="bigdata",
        chapter_id="bd4",
        term="SharedTerm",
        definition="Def in bd4",
    )
    grepo.upsert_term(
        subject_id="bigdata",
        chapter_id="bd5",
        term="SharedTerm",
        definition="Def in bd5",
    )
    bd4_count = qrepo.count_questions(chapter_id="bd4", status="active")
    bd5_count = qrepo.count_questions(chapter_id="bd5", status="active")
    bd4_first = qrepo.list_questions(chapter_id="bd4", status="active")[0]
    prepo.record_attempt(bd4_first["id"], is_correct=True)

    mc_res = ops.merge_chapters(["bd4"], "bd5", archive_sources=True)
    assert mc_res["moved_questions_count"] == bd4_count
    assert mc_res["source_final_status"] == "archived"
    assert catalog.get_chapter("bd4")["status"] == "archived"
    assert qrepo.count_questions(chapter_id="bd5", status="active") == bd4_count + bd5_count
    assert prepo.get_progress(bd4_first["id"])["correct"] == 1

    # 5. Bulk move questions
    mv_res = ops.bulk_move_questions([bd4_first["id"]], target_chapter_id="bd1", target_topic_id="bd1-basics")
    assert mv_res["moved_count"] == 1
    assert qrepo.get_question(bd4_first["id"])["chapter_id"] == "bd1"
    assert prepo.get_progress(bd4_first["id"])["correct"] == 1


def test_archive_trash_restore_purge_auto_snapshot_and_empty_trash(
    seeded_db: DatabaseManager,
    app_config: AppConfig,
) -> None:
    """Archive/trash/restore lifecycle works across entities; purge and empty_trash auto-snapshot first."""
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    prepo = ProgressRepository(seeded_db)
    backup = BackupRepository(seeded_db, backups_dir=app_config.backups_dir)
    ops = StructureOpsService(seeded_db, backup_repo=backup)

    # Archive & restore a chapter
    ops.archive_entity("chapter", "bd1")
    archived = ops.list_lifecycle_items(status="archived")
    assert any(c["id"] == "bd1" for c in archived["chapters"])
    ops.restore_entity("chapter", "bd1")
    assert catalog.get_chapter("bd1")["status"] == "active"

    # Trash a question with progress, purge it -> snapshot created -> restore snapshot recovers it!
    target_q = qrepo.list_questions(chapter_id="bd1", status="active")[0]
    prepo.record_attempt(target_q["id"], is_correct=True)
    prepo.record_attempt(target_q["id"], is_correct=True)

    ops.trash_entity("question", target_q["id"])
    trashed = ops.list_lifecycle_items(status="trashed")
    assert any(q["id"] == target_q["id"] for q in trashed["questions"])

    purge_res = ops.purge_entity("question", target_q["id"], create_snapshot=True)
    assert purge_res["purged"] is True
    assert purge_res["snapshot_id"] is not None
    assert qrepo.get_question(target_q["id"]) is None

    # Restore from the automatic pre-purge snapshot -> recovers question + mastery progress!
    backup.restore_from_snapshot(purge_res["snapshot_id"])
    recovered_q = qrepo.get_question(target_q["id"])
    assert recovered_q is not None
    assert prepo.get_progress(target_q["id"])["streak"] == 2

    # Empty trash deletes all trashed items and takes automatic pre_empty_trash snapshot
    ops.trash_entity("chapter", "bd4")
    empty_res = ops.empty_trash(create_snapshot=True)
    assert empty_res["total_purged"] >= 2
    assert empty_res["snapshot_id"] is not None
    assert catalog.get_chapter("bd4") is None
    assert ops.empty_trash()["total_purged"] == 0


def test_bridge_api_full_contract_and_error_envelopes(
    seeded_db: DatabaseManager,
    app_config: AppConfig,
) -> None:
    """Verify every BridgeAPI endpoint group returns uniform DTO envelopes and hides internals."""
    api = BridgeAPI(seeded_db, config=app_config)

    # PyWebView safety: no internal handles exposed as public attributes
    public_attrs = [name for name in dir(api) if not name.startswith("_")]
    for attr in public_attrs:
        assert callable(getattr(api, attr)), f"Non-callable public attribute leaked on BridgeAPI: {attr}"

    # 1. Ping & Preferences
    ping = api.ping()
    assert ping["ok"] is True
    assert ping["data"]["counts"]["questions"] == 46

    assert api.set_preference("theme", "obsidian")["ok"] is True
    assert api.get_preferences()["data"]["theme"] == "obsidian"
    assert api.delete_preference("theme")["data"]["deleted"] is True

    # 2. Catalog CRUD + Stats
    subs = api.list_subjects()
    assert subs["ok"] is True and len(subs["data"]) == 2
    assert subs["data"][0]["question_count"] > 0

    sub_detail = api.get_subject("bigdata")
    assert sub_detail["ok"] is True and len(sub_detail["data"]["chapters"]) == 4

    ch_detail = api.get_chapter("bdp")
    assert ch_detail["ok"] is True and ch_detail["data"]["glossary_count"] == 6

    created_sub = api.create_subject({"id": "os", "name": "Operating Systems", "code": "CS302"})
    assert created_sub["ok"] is True
    assert api.update_subject("os", {"color": "#10b981"})["data"]["color"] == "#10b981"

    created_ch = api.create_chapter({"subject_id": "os", "id": "os-1", "name": "Processes"})
    assert created_ch["ok"] is True
    assert api.update_chapter("os-1", {"description": "Processes & Threads"})["ok"] is True

    created_topic = api.create_topic({"chapter_id": "os-1", "title": "Scheduling", "slug": "sched"})
    assert created_topic["ok"] is True
    tid = created_topic["data"]["id"]
    assert api.upsert_topic_primer(tid, {"summary": "CPU Scheduling"})["data"]["summary"] == "CPU Scheduling"
    assert api.get_topic_primer(tid)["data"]["summary"] == "CPU Scheduling"

    # 3. Questions, Flags, Duplicates, Glossary
    created_q = api.create_question(
        {
            "chapter_id": "os-1",
            "topic_id": tid,
            "qtype": "mcq",
            "prompt": "Which scheduler selects a process from the ready queue?",
            "payload": {
                "options": ["Short-term scheduler", "Long-term scheduler"],
                "answer": 0,
                "option_feedback": {"A": "Correct", "B": "Wrong"},
            },
            "tags": ["Short-term", "Long-term"],
        }
    )
    assert created_q["ok"] is True
    qid = created_q["data"]["id"]

    assert api.set_question_flags(qid, is_starred=True, is_flagged=True)["data"]["is_starred"] is True
    listed = api.list_questions({"chapter_id": "os-1", "starred_only": True})
    assert len(listed["data"]) == 1
    assert api.get_question(qid)["data"]["id"] == qid
    assert len(api.find_duplicate_questions("mcq", "which scheduler selects a process from the ready queue?")["data"]) == 1

    gloss = api.upsert_glossary_term(
        {"chapter_id": "os-1", "topic_id": tid, "term": "PCB", "ar": "Process Control Block", "definition": "Process Control Block"}
    )
    assert gloss["ok"] is True
    assert len(api.list_glossary(chapter_id="os-1", combined=True)["data"]) >= 1
    assert api.delete_glossary_term(gloss["data"]["id"])["data"]["deleted"] is True

    # 4. Progress, Chapter Stats (Confused Terms), Active Sessions & Mock Exams
    assert api.record_attempt(qid, is_correct=False)["data"]["wrong"] == 1
    stats = api.get_chapter_stats("os-1")
    assert stats["ok"] is True
    assert stats["data"]["confused_terms"][0]["wrong"] == 1
    assert api.get_mastery_summary(chapter_id="os-1")["data"]["weak"] == 1
    assert api.reset_progress([qid])["data"]["reset_count"] == 1

    sess = api.save_active_session({"id": "s1", "session_type": "drill", "state": {"idx": 2}})
    assert sess["ok"] is True
    assert api.get_active_session("drill")["data"]["state"]["idx"] == 2
    assert api.clear_active_session(session_type="drill")["data"]["cleared_count"] == 1

    mock = api.save_mock_exam(
        {
            "subject_id": "os",
            "chapter_ids": ["os-1"],
            "total_questions": 1,
            "correct_count": 1,
            "duration_sec": 60,
            "elapsed_sec": 20,
            "results": [{"id": qid, "ok": True}],
            "topic_breakdown": {tid: {"ok": 1, "total": 1}},
        }
    )
    assert mock["ok"] is True
    assert api.get_mock_exam(mock["data"]["id"])["data"]["score_percent"] == 100.0
    assert len(api.list_mock_exams(subject_id="os")["data"]) == 1
    assert api.delete_mock_exam(mock["data"]["id"])["data"]["deleted"] is True

    # 5. SDTF Bridge Endpoints + AI Guide & Prompt Builder
    parsed = api.parse_sdtf("Test Q?\n*A: Yes\nB: No", chapter_id="os-1")
    assert parsed["ok"] is True and parsed["data"]["valid"] is True

    exported = api.export_sdtf("chapter", "os-1")
    assert exported["ok"] is True and f"[@id: {qid}]" in exported["data"]["text"]

    prev = api.preview_sdtf_sync(exported["data"]["text"], chapter_id="os-1")
    assert prev["ok"] is True and prev["data"]["dry_run"] is True

    applied = api.apply_sdtf_sync(exported["data"]["text"], chapter_id="os-1")
    assert applied["ok"] is True and applied["data"]["dry_run"] is False

    guide = api.get_ai_guide()
    assert guide["ok"] is True and "SDTF v1" in guide["data"]["content"]

    prompt = api.build_ai_prompt(mode="add_content", chapter_id="os-1", options={"target_question_count": 5})
    assert prompt["ok"] is True and "os-1" in prompt["data"]["prompt_text"]

    # 6. Structural Ops & Snapshots via BridgeAPI
    snap = api.create_snapshot(reason="manual_test", label="Bridge test", fmt="json")
    assert snap["ok"] is True
    sql_snap = api.create_snapshot(reason="sqlite_test", fmt="sqlite_file")
    assert sql_snap["ok"] is True
    assert len(api.list_snapshots()["data"]) >= 2

    full_backup = api.export_full_backup()
    assert full_backup["ok"] is True
    assert api.restore_full_backup(full_backup["data"])["ok"] is True

    assert api.archive_entity("subject", "os")["ok"] is True
    assert api.trash_entity("subject", "os")["ok"] is True
    assert api.restore_entity("subject", "os")["ok"] is True
    assert api.purge_entity("subject", "os", create_snapshot=True)["data"]["purged"] is True

    # 7. Controlled Error Envelopes (never raise raw unhandled exceptions)
    not_found = api.get_subject("does-not-exist")
    assert not_found["ok"] is False and not_found["error"]["code"] == "NOT_FOUND"

    bad_val = api.create_subject({"name": "   "})
    assert bad_val["ok"] is False and bad_val["error"]["code"] == "VALIDATION_ERROR"

    conflict = api.create_subject({"id": "bigdata", "name": "Duplicate ID"})
    assert conflict["ok"] is False and conflict["error"]["code"] == "CONFLICT"


def test_trashed_parent_excludes_child_counts_and_restore_skips_duplicates(seeded_db: DatabaseManager) -> None:
    """Trashing a chapter/topic drops its questions from active counts; restoring skips duplicates."""
    api = BridgeAPI(seeded_db)

    # 1. Baseline subject & chapter question counts
    sub_before = next(s for s in api.list_subjects()["data"] if s["id"] == "bigdata")
    bd1_detail_before = api.get_chapter("bd1")["data"]
    bd1_total = bd1_detail_before["mastery"]["total"]
    assert bd1_total > 0

    # Trash chapter bd1 -> subject's active question_count & active questions must drop immediately
    assert api.trash_entity("chapter", "bd1")["ok"] is True
    sub_after_trash = next(s for s in api.list_subjects()["data"] if s["id"] == "bigdata")
    assert sub_after_trash["question_count"] == sub_before["question_count"] - bd1_total
    assert sub_after_trash["mastery"]["total"] == sub_before["mastery"]["total"] - bd1_total
    active_bd1_qs = api.list_questions({"chapter_id": "bd1", "status": "active"})["data"]
    assert active_bd1_qs == []

    # Restore bd1 -> counts return
    assert api.restore_entity("chapter", "bd1")["ok"] is True
    sub_after_restore = next(s for s in api.list_subjects()["data"] if s["id"] == "bigdata")
    assert sub_after_restore["question_count"] == sub_before["question_count"]

    # 2. Trash a topic inside bd1 -> chapter's mastery.total drops immediately
    first_topic = bd1_detail_before["topics"][0]
    topic_total = first_topic["mastery"]["total"]
    assert topic_total > 0
    assert api.trash_entity("topic", first_topic["id"])["ok"] is True
    bd1_after_topic_trash = api.get_chapter("bd1")["data"]
    assert bd1_after_topic_trash["mastery"]["total"] == bd1_total - topic_total
    assert api.restore_entity("topic", first_topic["id"])["ok"] is True

    # 3. Duplicate-safe restore for a question: trash q1, re-create identical question, restore q1 -> kept unchanged
    q_list = api.list_questions({"chapter_id": "bd1", "status": "active"})["data"]
    orig_q = q_list[0]
    assert api.trash_entity("question", orig_q["id"])["ok"] is True

    dup_q = api.create_question(
        {
            "subject_id": "bigdata",
            "chapter_id": "bd1",
            "topic_id": orig_q["topic_id"],
            "qtype": orig_q["qtype"],
            "prompt": orig_q["prompt"],
            "payload": orig_q["payload"],
            "explanation": "Keep this existing explanation",
        }
    )["data"]

    res_q = api.restore_entity("question", orig_q["id"])["data"]
    assert res_q["duplicate_skipped"] is True
    assert res_q["entity"]["id"] == dup_q["id"]
    assert res_q["entity"]["explanation"] == "Keep this existing explanation"
    # No duplicate active questions and trashed copy was cleaned up
    assert len(api.list_lifecycle_items("trashed")["data"]["questions"]) == 0

    # 4. Duplicate-safe restore for a chapter: trash a chapter, recreate same-name chapter with 1 shared Q, restore
    ch_new = api.create_chapter({"subject_id": "bigdata", "name": "Temp Dup Chapter"})["data"]
    shared_q_payload = {"options": ["A", "B"], "answer": 0}
    q_shared_trashed = api.create_question(
        {
            "subject_id": "bigdata",
            "chapter_id": ch_new["id"],
            "qtype": "mcq",
            "prompt": "Shared duplicate question?",
            "payload": shared_q_payload,
        }
    )["data"]
    q_unique_trashed = api.create_question(
        {
            "subject_id": "bigdata",
            "chapter_id": ch_new["id"],
            "qtype": "mcq",
            "prompt": "Unique question from trash?",
            "payload": shared_q_payload,
        }
    )["data"]
    assert api.trash_entity("chapter", ch_new["id"])["ok"] is True

    ch_replacement = api.create_chapter({"subject_id": "bigdata", "name": "Temp Dup Chapter"})["data"]
    q_existing = api.create_question(
        {
            "subject_id": "bigdata",
            "chapter_id": ch_replacement["id"],
            "qtype": "mcq",
            "prompt": "Shared duplicate question?",
            "payload": shared_q_payload,
            "explanation": "Existing untouched explanation",
        }
    )["data"]

    res_ch = api.restore_entity("chapter", ch_new["id"])["data"]
    assert res_ch["duplicate_skipped"] is True
    assert res_ch["entity"]["id"] == ch_replacement["id"]

    final_qs = api.list_questions({"chapter_id": ch_replacement["id"], "status": "active"})["data"]
    assert len(final_qs) == 2
    by_id = {q["id"]: q for q in final_qs}
    assert q_existing["id"] in by_id
    assert by_id[q_existing["id"]]["explanation"] == "Existing untouched explanation"
    assert q_unique_trashed["id"] in by_id
    assert q_shared_trashed["id"] not in by_id

