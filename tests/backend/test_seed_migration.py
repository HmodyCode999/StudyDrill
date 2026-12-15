"""Lossless verification of v2 -> v3 JSON bundle seeding using synthetic test fixtures."""

from __future__ import annotations

import json
from pathlib import Path

from backend.db.connection import DatabaseManager
from backend.db.seeder import seed_academic_data
from backend.repositories import CatalogRepository, GlossaryRepository, QuestionRepository


def test_seed_exact_ground_truth_counts_and_idempotency(
    migrated_db: DatabaseManager,
    synthetic_seed_dir: Path,
) -> None:
    report1 = seed_academic_data(migrated_db, synthetic_seed_dir)
    assert report1.skipped is False
    assert report1.subjects == 2
    assert report1.chapters == 5
    assert report1.topics == 14
    assert report1.primers == 14
    assert report1.glossary_terms == 6
    assert report1.questions == 46

    catalog = CatalogRepository(migrated_db)
    counts = catalog.get_catalog_counts()
    assert counts == {
        "subjects": 2,
        "chapters": 5,
        "topics": 14,
        "primers": 14,
        "glossary_terms": 6,
        "questions": 46,
    }

    qrepo = QuestionRepository(migrated_db)
    assert qrepo.count_questions(chapter_id="ch1") == 20
    assert qrepo.count_questions(chapter_id="bd1") == 16
    assert qrepo.count_questions(chapter_id="bd4") == 1
    assert qrepo.count_questions(chapter_id="bd5") == 5
    assert qrepo.count_questions(chapter_id="bdp") == 4

    # Verify all 6 question types are seeded cleanly
    type_counts = {
        qt: len(qrepo.list_questions(qtype=qt))
        for qt in ("mcq", "flash", "tf", "multi", "short", "order")
    }
    assert all(count >= 1 for count in type_counts.values())
    assert sum(type_counts.values()) == 46

    # Seeded rows are normal editable rows; re-running seeder does NOT overwrite user edits
    edited = qrepo.update_question(
        "bd1-1",
        explanation="User-edited explanation in v3",
        payload={
            **qrepo.get_question("bd1-1")["payload"],
            "option_feedback": {"A": "Custom per-option explanation"},
        },
    )
    assert edited["explanation"] == "User-edited explanation in v3"
    assert edited["payload"]["option_feedback"] == {"A": "Custom per-option explanation"}

    report2 = seed_academic_data(migrated_db, synthetic_seed_dir)
    assert report2.skipped is True
    assert qrepo.get_question("bd1-1")["explanation"] == "User-edited explanation in v3"


def test_seed_zero_field_loss_across_every_entity(
    seeded_db: DatabaseManager,
    synthetic_seed_dir: Path,
) -> None:
    """Compare every synthetic subject, chapter, topic, primer, glossary term, and question
    against the raw JSON files to prove zero data loss."""
    seed_root: Path = synthetic_seed_dir
    catalog = CatalogRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    grepo = GlossaryRepository(seeded_db)

    subjects_index = json.loads((seed_root / "subjects.json").read_text(encoding="utf-8"))
    for entry in subjects_index:
        sub_id = entry["id"]
        raw_sub = json.loads((seed_root / entry["path"]).read_text(encoding="utf-8"))
        db_sub = catalog.get_subject(sub_id)
        assert db_sub is not None
        assert db_sub["name"] == raw_sub["name"]
        assert db_sub["name_en"] == raw_sub.get("nameEn", "")
        assert db_sub["code"] == raw_sub.get("code", "")
        assert db_sub["description"] == raw_sub.get("desc", "")
        assert db_sub["icon"] == raw_sub.get("icon", "book")

        for ch_id in raw_sub["chapters"]:
            ch_dir = seed_root / "subjects" / sub_id / "chapters" / ch_id
            raw_ch = json.loads((ch_dir / "chapter.json").read_text(encoding="utf-8"))
            db_ch = catalog.get_chapter(ch_id)
            assert db_ch is not None
            assert db_ch["subject_id"] == sub_id
            assert db_ch["num"] == raw_ch["num"]
            assert db_ch["name"] == raw_ch["name"]
            assert db_ch["name_en"] == raw_ch.get("nameEn", "")
            assert db_ch["description"] == raw_ch.get("desc", "")
            assert db_ch["meta"] == raw_ch.get("meta", {})

            for raw_topic in raw_ch.get("topics", []):
                tid = raw_topic["id"]
                db_topic = catalog.get_topic(tid)
                assert db_topic is not None
                assert db_topic["chapter_id"] == ch_id
                assert db_topic["slug"] == tid
                assert db_topic["title"] == raw_topic["ar"]

                if "primer" in raw_topic:
                    db_primer = grepo.get_primer(tid)
                    assert db_primer is not None
                    assert db_primer["summary"] == raw_topic["primer"].get("summary", "")
                    assert db_primer["points"] == raw_topic["primer"].get("points", [])
                    assert db_primer["compare"] == raw_topic["primer"].get("compare", [])

            raw_glossary = raw_ch.get("glossary", [])
            db_glossary = grepo.list_terms(chapter_id=ch_id)
            assert len(db_glossary) == len(raw_glossary)
            db_by_term = {g["term"]: g for g in db_glossary}
            for raw_g in raw_glossary:
                g = db_by_term[raw_g["term"]]
                assert g["ar"] == raw_g.get("ar", "")
                assert g["definition"] == raw_g.get("def", "")
                assert g["topic_id"] == raw_g.get("topic")

            raw_questions = json.loads((ch_dir / "questions.json").read_text(encoding="utf-8"))
            db_questions = {q["id"]: q for q in qrepo.list_questions(chapter_id=ch_id)}
            assert len(db_questions) == len(raw_questions)

            for raw_q in raw_questions:
                qid = raw_q["id"]
                db_q = db_questions[qid]
                assert db_q["subject_id"] == sub_id
                assert db_q["chapter_id"] == ch_id
                assert db_q["topic_id"] == raw_q.get("topic")
                assert db_q["qtype"] == raw_q["type"]
                assert db_q["prompt"] == raw_q["p"]
                assert db_q["explanation"] == raw_q.get("x", "")
                assert db_q["source"] == raw_q.get("src", "")
                assert db_q["ref"] == raw_q.get("ref", "")
                assert db_q["tags"] == raw_q.get("tests", [])

                payload = db_q["payload"]
                qt = raw_q["type"]
                if qt == "mcq":
                    assert payload["options"] == raw_q["o"]
                    assert payload["answer"] == raw_q["a"]
                    assert isinstance(payload["option_feedback"], dict)
                elif qt == "multi":
                    assert payload["options"] == raw_q["o"]
                    assert payload["answers"] == raw_q["a"]
                    assert isinstance(payload["option_feedback"], dict)
                elif qt == "tf":
                    assert payload["answer"] is raw_q["a"]
                    assert isinstance(payload["option_feedback"], dict)
                elif qt == "short":
                    assert payload["accepted"] == raw_q["acc"]
                elif qt == "order":
                    assert payload["items"] == raw_q["items"]
                elif qt == "flash":
                    assert payload["bullets"] == raw_q["bullets"]
