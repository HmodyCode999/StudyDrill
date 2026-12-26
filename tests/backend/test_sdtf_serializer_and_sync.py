"""Bidirectional DB -> SDTF -> Edit -> DB round-trip and progress-preserving smart sync tests."""

from __future__ import annotations

from backend.db.connection import DatabaseManager
from backend.parser import (
    import_sdtf_bundle,
    parse_import,
    serialize_chapter,
    serialize_subject,
    serialize_topic,
    sync_sdtf_to_scope,
)
from backend.repositories import (
    BackupRepository,
    CatalogRepository,
    GlossaryRepository,
    ProgressRepository,
    QuestionRepository,
)


def test_full_seeded_questions_lossless_round_trip(seeded_db: DatabaseManager) -> None:
    """All seeded questions across subjects serialize and re-parse with 0 errors."""
    qrepo = QuestionRepository(seeded_db)
    expected_total = qrepo.count_questions(status="active")
    assert expected_total > 0

    total_parsed = 0
    for subject_id in ("infosec", "bigdata"):
        expected_count = qrepo.count_questions(subject_id=subject_id, status="active")
        sdtf_text = serialize_subject(seeded_db, subject_id, include_ids=True)
        parsed = parse_import(sdtf_text)
        assert parsed["valid"] is True, f"Errors in {subject_id}: {parsed['errors']}"
        assert len(parsed["questions"]) == expected_count
        total_parsed += len(parsed["questions"])

        # Spot-verify exact payload & answer_hash preservation for every single question
        db_map = {q["id"]: q for q in qrepo.list_questions(subject_id=subject_id, status="active")}
        for pq in parsed["questions"]:
            qid = pq["id"]
            assert qid in db_map
            orig = db_map[qid]
            assert pq["qtype"] == orig["qtype"]
            assert pq["prompt"] == orig["prompt"]
            assert pq["payload"] == orig["payload"]
            assert pq["answer_hash"] == orig["answer_hash"]
            assert pq["ref"] == orig["ref"]
            assert pq["tags"] == orig["tags"]

    assert total_parsed == expected_total


def test_db_sdtf_edit_db_smart_sync_preserves_progress_and_detects_answer_change(
    seeded_db: DatabaseManager,
) -> None:
    """DB -> SDTF -> Edit -> DB preserves question_progress on text/feedback edits and detects key flips."""
    qrepo = QuestionRepository(seeded_db)
    prepo = ProgressRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)
    catalog = CatalogRepository(seeded_db)
    backup = BackupRepository(seeded_db)

    # 1. Establish mastery progress on two real questions in chapter bd5
    bd5_qs = qrepo.list_questions(chapter_id="bd5", status="active")
    mcq_q = next(q for q in bd5_qs if q["qtype"] == "mcq")
    tf_q = next(q for q in bd5_qs if q["qtype"] == "tf")

    prepo.record_attempt(mcq_q["id"], is_correct=True)
    prepo.record_attempt(mcq_q["id"], is_correct=True)
    assert prepo.get_progress(mcq_q["id"])["mastery_status"] == "mastered"

    prepo.record_attempt(tf_q["id"], is_correct=True)
    prepo.record_attempt(tf_q["id"], is_correct=True)
    assert prepo.get_progress(tf_q["id"])["mastery_status"] == "mastered"

    # 2. Export topic to SDTF v1 with [@id: ...]
    topic_id = mcq_q["topic_id"]
    assert topic_id is not None
    exported = serialize_topic(seeded_db, topic_id, include_ids=True)
    assert f"[@id: {mcq_q['id']}]" in exported

    # 3. Edit MCQ prompt + add per-option feedback a:/b:/c:/d: WITHOUT changing correct answer
    edited_block = f"""### Topic: MapReduce Fundamentals | {catalog.get_topic(topic_id)['slug']}
Summary: Updated summary for MapReduce topic
Term: Combiner | Local Aggregator | Reduces data transferred during Shuffle | Mini-Reducer

[@id: {mcq_q['id']}]
{mcq_q['prompt']} (Updated wording)
*A: {mcq_q['payload']['options'][0]}
a: Correct; this is the core principle of moving computation to data
B: {mcq_q['payload']['options'][1]}
b: Incorrect; NameNode does not store the data blocks themselves
C: {mcq_q['payload']['options'][2]}
c: Incorrect; aggregating on a single server contradicts the cluster model
D: {mcq_q['payload']['options'][3]}
d: Incorrect; transferring all blocks to the client saturates the network
Ref: Lecture 5 - Updated
Tags: MapReduce, HDFS

What is a mini-reducer that runs locally on mapper output called?
Ans: Combiner | MapReduce Combiner
Explain: The Combiner reduces intermediate data size before Shuffle.
"""
    sync_res = sync_sdtf_to_scope(
        seeded_db,
        edited_block,
        chapter_id="bd5",
        topic_id=topic_id,
        delete_missing=False,
        backup_repo=backup,
    )
    assert sync_res["ok"] is True
    assert mcq_q["id"] in sync_res["updated_ids"]
    assert len(sync_res["created_ids"]) == 1
    assert sync_res["answer_key_changed_ids"] == []

    # Verify DB updated in place & progress 100% preserved!
    updated_mcq = qrepo.get_question(mcq_q["id"])
    assert updated_mcq is not None
    assert updated_mcq["prompt"].endswith("(Updated wording)")
    assert updated_mcq["payload"]["option_feedback"]["A"].startswith("Correct;")
    assert updated_mcq["payload"]["option_feedback"]["B"].startswith("Incorrect;")
    assert updated_mcq["tags"] == ["MapReduce", "HDFS"]
    assert grepo.get_primer(topic_id)["summary"] == "Updated summary for MapReduce topic"
    assert any(t["term"] == "Combiner" for t in grepo.list_terms(chapter_id="bd5"))

    prog_after_text_edit = prepo.get_progress(mcq_q["id"])
    assert prog_after_text_edit is not None
    assert prog_after_text_edit["streak"] == 2
    assert prog_after_text_edit["mastery_status"] == "mastered"

    # 4. Flip answer key on tf_q: dry_run detects answer_key_changed_ids without mutating DB
    flipped_answer = not bool(tf_q["payload"]["answer"])
    flipped_tf_sdtf = f"""[@id: {tf_q['id']}]
{tf_q['prompt']}
{"*A: True" if flipped_answer else "A: True"}
a: Explanation for True option
{"B: False" if flipped_answer else "*B: False"}
b: Explanation for False option
"""
    preview = sync_sdtf_to_scope(
        seeded_db,
        flipped_tf_sdtf,
        chapter_id="bd5",
        topic_id=tf_q["topic_id"],
        dry_run=True,
        backup_repo=backup,
    )
    assert preview["ok"] is True
    assert preview["dry_run"] is True
    assert preview["answer_key_changed_ids"] == [tf_q["id"]]
    # Still unchanged in DB after dry_run
    assert qrepo.get_question(tf_q["id"])["payload"]["answer"] == tf_q["payload"]["answer"]

    # 5. Apply sync keeping progress by default, then apply with explicit reset_question_ids
    applied_keep = sync_sdtf_to_scope(
        seeded_db,
        flipped_tf_sdtf,
        chapter_id="bd5",
        topic_id=tf_q["topic_id"],
        reset_progress_on_answer_change=False,
        backup_repo=backup,
    )
    assert applied_keep["ok"] is True
    assert applied_keep["answer_key_changed_ids"] == [tf_q["id"]]
    assert applied_keep["progress_reset_ids"] == []
    assert applied_keep["snapshot_id"] is not None
    assert prepo.get_progress(tf_q["id"])["streak"] == 2

    # Flip back with reset_progress_on_answer_change=True -> resets ONLY tf_q progress
    unflipped_tf_sdtf = f"""[@id: {tf_q['id']}]
{tf_q['prompt']}
{"*A: True" if not flipped_answer else "A: True"}
{"B: False" if not flipped_answer else "*B: False"}
"""
    applied_reset = sync_sdtf_to_scope(
        seeded_db,
        unflipped_tf_sdtf,
        chapter_id="bd5",
        topic_id=tf_q["topic_id"],
        reset_progress_on_answer_change=True,
        backup_repo=backup,
    )
    assert applied_reset["ok"] is True
    assert applied_reset["progress_reset_ids"] == [tf_q["id"]]
    assert prepo.get_progress(tf_q["id"]) is None
    # Unrelated question progress remains untouched
    assert prepo.get_progress(mcq_q["id"])["streak"] == 2


def test_sync_delete_missing_and_invalid_abort(seeded_db: DatabaseManager) -> None:
    """Full-scope sync soft-trashes omitted questions with snapshot; invalid syntax aborts cleanly."""
    qrepo = QuestionRepository(seeded_db)
    backup = BackupRepository(seeded_db)

    # Invalid syntax must abort with zero mutations
    before_count = qrepo.count_questions(chapter_id="bd5", status="active")
    bad_sync = sync_sdtf_to_scope(
        seeded_db,
        "Broken question with no answer?\nA: One\nB: Two",
        chapter_id="bd5",
        delete_missing=True,
        backup_repo=backup,
    )
    assert bad_sync["ok"] is False
    assert bad_sync["errors"][0]["code"] == "MISSING_ANSWER"
    assert qrepo.count_questions(chapter_id="bd5", status="active") == before_count

    # delete_missing=True on a single topic soft-trashes omitted questions and snapshots first
    topic_qs = qrepo.list_questions(topic_id="bd5-yarn", status="active")
    assert len(topic_qs) >= 2
    keep_q = topic_qs[0]
    partial_sdtf = serialize_chapter(seeded_db, "bd5", include_ids=True)
    assert "### Topic:" in partial_sdtf

    single_keep = f"[@id: {keep_q['id']}]\n{keep_q['prompt']}\n*A: Keep\nB: Other\n"
    res = sync_sdtf_to_scope(
        seeded_db,
        single_keep,
        chapter_id="bd5",
        topic_id="bd5-yarn",
        delete_missing=True,
        backup_repo=backup,
    )
    assert res["ok"] is True
    assert len(res["trashed_ids"]) == len(topic_qs) - 1
    assert res["snapshot_id"] is not None
    assert qrepo.count_questions(topic_id="bd5-yarn", status="active") == 1
    assert qrepo.count_questions(topic_id="bd5-yarn", status="trashed") == len(topic_qs) - 1


def test_import_sdtf_bundle_creates_new_subject_chapter_topics_and_questions(
    seeded_db: DatabaseManager,
) -> None:
    """Context-aware bundle import creates entire subject hierarchy from SDTF v1 headers."""
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)

    bundle = """
# Subject: Computer Networks | Computer Networks | CS301 | networks
## Chapter: Chapter 1: Transport Layer | Transport Layer | net-ch1
### Topic: TCP Protocol | net-tcp
Summary: Reliable connection-oriented transport with flow and congestion control
Point: Three-Way Handshake | Three-Way Handshake | SYN then SYN-ACK then ACK | Establishes a TCP connection
Compare: TCP vs UDP | TCP is reliable and ordered, whereas UDP is fast and connectionless
Term: Congestion Window | Congestion Window | Limit of unacknowledged data allowed in flight | cwnd

Which flag initiates a TCP connection?
*A: SYN
a: Correct; initiates the three-way handshake
B: FIN
b: Incorrect; used to terminate the connection
C: RST
c: Incorrect; immediately resets the connection
D: URG
d: Incorrect; indicates urgent data
Tags: SYN, FIN
"""
    res = import_sdtf_bundle(seeded_db, bundle)
    assert res["ok"] is True
    assert res["created_subjects"] == ["networks"]
    assert res["created_chapters"] == ["net-ch1"]
    assert len(res["created_topics"]) == 1
    assert len(res["created_questions"]) == 1
    assert res["primers_upserted"] == 1
    assert res["glossary_upserted"] == 1

    sub = catalog.get_subject("networks")
    assert sub is not None and sub["code"] == "CS301"
    qs = qrepo.list_questions(chapter_id="net-ch1")
    assert len(qs) == 1
    assert qs[0]["payload"]["option_feedback"]["A"].startswith("Correct;")
    assert len(grepo.list_terms(chapter_id="net-ch1")) == 1


def test_import_sdtf_bundle_never_dumps_into_trashed_chapter_and_supports_safe_restore(
    seeded_db: DatabaseManager,
) -> None:
    """Re-importing a chapter whose old copy is in Trash creates a fresh active chapter."""
    from backend.services.structure_ops import StructureOpsService

    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    ops = StructureOpsService(seeded_db)

    sub = catalog.create_subject(subject_id="bd_trash_test", name="بيانات ضخمه", name_en="Big Data")
    old_ch = catalog.create_chapter(
        subject_id=sub["id"],
        chapter_id="bd-ch1-repro",
        name="مقدمة في البيانات الضخمة",
        name_en="Intro to Big Data",
    )
    old_topic = catalog.create_topic(chapter_id=old_ch["id"], title="Hadoop Core", slug="hadoop-core")
    qrepo.create_question(
        subject_id=sub["id"],
        chapter_id=old_ch["id"],
        topic_id=old_topic["id"],
        qtype="tf",
        prompt="Legacy question kept in trashed chapter.",
        payload={"answer": True},
    )

    # Soft-delete (move to Trash) — old chapter still holds id='bd-ch1-repro'
    ops.trash_entity("chapter", old_ch["id"])
    assert catalog.list_chapters(sub["id"], status="active") == []

    # Re-import SDTF declaring the SAME chapter ID and topic slug into the same subject
    bundle = """
## Chapter: مقدمة في البيانات الضخمة | Intro to Big Data | bd-ch1-repro
### Topic: Hadoop Core | hadoop-core

In which programming language is Apache Hadoop developed?
*A: Java
B: Rust

What are the two core components of Apache Hadoop?
*A: HDFS and MapReduce
B: SQL and NoSQL
"""
    res = import_sdtf_bundle(seeded_db, bundle, target_subject_id=sub["id"])
    assert res["ok"] is True
    assert len(res["created_chapters"]) == 1
    new_cid = res["created_chapters"][0]
    assert new_cid != old_ch["id"]
    assert res["resolved_chapter_id"] == new_cid
    assert res["resolved_subject_id"] == sub["id"]
    assert len(res["created_topics"]) == 1
    assert len(res["created_questions"]) == 2

    # Active subject now cleanly shows the newly imported chapter and both questions
    active_chapters = catalog.list_chapters(sub["id"], status="active")
    assert [c["id"] for c in active_chapters] == [new_cid]
    assert len(qrepo.list_questions(subject_id=sub["id"], status="active")) == 2

    # Old trashed chapter remains untouched in Trash until user restores or empties Trash
    trashed_copy = catalog.get_chapter(old_ch["id"])
    assert trashed_copy is not None and trashed_copy["status"] == "trashed"

    # Restoring old chapter safely merges its unique legacy question into the active chapter
    restored = ops.restore_entity("chapter", old_ch["id"])
    assert restored["duplicate_skipped"] is True
    assert len(catalog.list_chapters(sub["id"], status="active")) == 1
    assert len(qrepo.list_questions(subject_id=sub["id"], status="active")) == 3


def test_import_sdtf_bundle_isolates_cross_subject_chapter_ids_and_trashed_topics(
    seeded_db: DatabaseManager,
) -> None:
    """Importer must never reuse a chapter ID from another subject or a trashed topic in an active chapter."""
    from backend.services.structure_ops import StructureOpsService

    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    ops = StructureOpsService(seeded_db)

    sub_a = catalog.create_subject(subject_id="sub_iso_a", name="Networks")
    sub_b = catalog.create_subject(subject_id="sub_iso_b", name="BigData")
    ch_a = catalog.create_chapter(subject_id=sub_a["id"], chapter_id="shared-ch1", name="Ch 1")

    # Importing shared-ch1 under sub_b must create a distinct chapter inside sub_b
    bundle = """
## Chapter: Big Data Ch 1 | Big Data Ch 1 | shared-ch1
### Topic: Intro | intro-slug

Q1?
*A: Yes
B: No
"""
    res_b = import_sdtf_bundle(seeded_db, bundle, target_subject_id=sub_b["id"])
    assert res_b["ok"] is True
    assert len(res_b["created_chapters"]) == 1
    ch_b_id = res_b["created_chapters"][0]
    assert ch_b_id != ch_a["id"]
    assert res_b["resolved_subject_id"] == sub_b["id"]
    assert len(qrepo.list_questions(chapter_id=ch_a["id"], status="active")) == 0
    assert len(qrepo.list_questions(chapter_id=ch_b_id, status="active")) == 1

    # Soft-trash the topic inside active chapter ch_b, then import another question under the same topic slug
    old_topic_id = res_b["created_topics"][0]
    ops.trash_entity("topic", old_topic_id)
    assert len(qrepo.list_questions(chapter_id=ch_b_id, status="active")) == 0

    bundle_more = """
### Topic: Intro | intro-slug

Q2 after topic trash?
*A: Active
B: Hidden
"""
    res_more = import_sdtf_bundle(
        seeded_db,
        bundle_more,
        target_subject_id=sub_b["id"],
        target_chapter_id=ch_b_id,
    )
    assert res_more["ok"] is True
    assert len(res_more["created_topics"]) == 1
    assert res_more["created_topics"][0] != old_topic_id
    assert res_more["resolved_chapter_id"] == ch_b_id
    active_qs = qrepo.list_questions(chapter_id=ch_b_id, status="active")
    assert len(active_qs) == 1
    assert active_qs[0]["prompt"] == "Q2 after topic trash?"


def test_full_subject_package_roundtrip_metadata_guides_glossary_duplicate_copy_and_selective_chapters(
    seeded_db: DatabaseManager,
) -> None:
    """Exporting a full subject preserves metadata, study guides, and per-chapter glossary on fresh & selective imports."""
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)

    sub = catalog.create_subject(
        subject_id="pkg_orig_sub",
        name="بيانات ضخمة",
        name_en="Big Data",
        code="IS303",
        description="Complete Big Data course package",
        icon="database",
        color="#10b981",
    )
    ch1 = catalog.create_chapter(
        subject_id=sub["id"],
        chapter_id="pkg-ch1",
        name="الفصل الأول: هادوب",
        name_en="Hadoop Basics",
        description="HDFS & MapReduce overview",
        meta={
            "study_guides": [
                {
                    "id": "g-hadoop-1",
                    "title": "شرح معمارية Hadoop",
                    "content": "# Hadoop Architecture\n\nDelimiter safety check:\n>>>\nEnd of guide.",
                    "stripImages": True,
                    "updatedAt": "2026-01-01T00:00:00Z",
                }
            ]
        },
    )
    ch2 = catalog.create_chapter(
        subject_id=sub["id"],
        chapter_id="pkg-ch2",
        name="الفصل الثاني: سبارك",
        name_en="Apache Spark",
        description="In-memory RDD processing",
    )
    t1 = catalog.create_topic(chapter_id=ch1["id"], title="HDFS", slug="hdfs")
    t2 = catalog.create_topic(chapter_id=ch2["id"], title="Spark Core", slug="spark-core")
    grepo.upsert_term(
        subject_id=sub["id"],
        chapter_id=ch1["id"],
        topic_id=t1["id"],
        term="NameNode",
        ar="العقدة الرئيسية",
        definition="Manages HDFS namespace metadata",
        source="sdtf",
    )
    grepo.upsert_term(
        subject_id=sub["id"],
        chapter_id=ch2["id"],
        topic_id=t2["id"],
        term="RDD",
        ar="مجموعة بيانات موزعة مرنة",
        definition="Immutable fault-tolerant distributed dataset",
        source="sdtf",
    )
    qrepo.create_question(
        subject_id=sub["id"],
        chapter_id=ch1["id"],
        topic_id=t1["id"],
        qtype="tf",
        prompt="HDFS stores files in replicated blocks.",
        payload={"answer": True},
    )
    qrepo.create_question(
        subject_id=sub["id"],
        chapter_id=ch2["id"],
        topic_id=t2["id"],
        qtype="tf",
        prompt="Spark caches intermediate RDDs in memory.",
        payload={"answer": True},
    )

    exported = serialize_subject(seeded_db, sub["id"])
    assert "Icon: database" in exported
    assert "Color: #10b981" in exported
    assert "Desc: Complete Big Data course package" in exported
    assert "Desc: HDFS & MapReduce overview" in exported
    assert "<<<Guide: شرح معمارية Hadoop" in exported
    assert r"\>>>" in exported

    parsed = parse_import(exported)
    assert parsed["valid"] is True
    assert parsed["subjects"][0]["icon"] == "database"
    assert parsed["subjects"][0]["color"] == "#10b981"
    assert parsed["subjects"][0]["description"] == "Complete Big Data course package"
    assert len(parsed["chapters"]) == 2
    assert len(parsed["chapters"][0]["guides"]) == 1
    assert ">>>" in parsed["chapters"][0]["guides"][0]["content"]
    assert {g["term"]: g["chapter_id"] for g in parsed["glossary"]} == {
        "NameNode": "pkg-ch1",
        "RDD": "pkg-ch2",
    }

    # Import as an independent new subject copy (simulating receiver or duplicate import)
    imported = import_sdtf_bundle(seeded_db, exported, force_new_subject=True)
    assert imported["ok"] is True
    assert len(imported["created_subjects"]) == 1
    new_sid = imported["created_subjects"][0]
    assert new_sid != sub["id"]
    assert len(imported["created_chapters"]) == 2
    assert imported["guides_upserted"] == 1
    assert imported["glossary_upserted"] == 2
    assert len(imported["created_questions"]) == 2

    new_sub = catalog.get_subject(new_sid)
    assert new_sub is not None
    assert new_sub["icon"] == "database"
    assert new_sub["color"] == "#10b981"
    assert new_sub["description"] == "Complete Big Data course package"

    new_ch1 = catalog.get_chapter(imported["created_chapters"][0])
    new_ch2 = catalog.get_chapter(imported["created_chapters"][1])
    assert new_ch1 is not None and new_ch2 is not None
    assert new_ch1["description"] == "HDFS & MapReduce overview"
    assert len(new_ch1["meta"].get("study_guides", [])) == 1
    assert ">>>" in new_ch1["meta"]["study_guides"][0]["content"]
    # Glossary terms landed strictly in their respective chapters (not all dumped in Ch1!)
    assert [t["term"] for t in grepo.list_terms(chapter_id=new_ch1["id"])] == ["NameNode"]
    assert [t["term"] for t in grepo.list_terms(chapter_id=new_ch2["id"])] == ["RDD"]

    # Selective chapter import into an existing subject (only Ch2)
    selective = import_sdtf_bundle(
        seeded_db,
        exported,
        target_subject_id=new_sid,
        force_new_chapters=True,
        selected_chapter_ids=["pkg-ch2"],
    )
    assert selective["ok"] is True
    assert selective["created_subjects"] == []
    assert len(selective["created_chapters"]) == 1
    assert len(selective["created_questions"]) == 1
    assert len(catalog.list_chapters(new_sid, status="active")) == 3
