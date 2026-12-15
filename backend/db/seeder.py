"""Idempotent, lossless ingestion of the v2 academic seed dataset into SQLite v3."""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from backend.db.connection import DatabaseManager
from backend.logging_setup import get_logger

logger = get_logger("db.seeder")

SEED_NAME = "v3_academic_seed"

DEFAULT_SUBJECT_COLORS: dict[str, str] = {
    "infosec": "#6366f1",
    "bigdata": "#0ea5e9",
}

_WHITESPACE_RE = re.compile(r"\s+")


class SeedError(RuntimeError):
    """Raised when seed data is missing, malformed, or fails validation."""


@dataclass(frozen=True, slots=True)
class SeedReport:
    """Counts and status emitted after running ``seed_academic_data``."""

    seed_name: str
    skipped: bool
    subjects: int
    chapters: int
    topics: int
    primers: int
    glossary_terms: int
    questions: int
    checksum: str


def compute_content_hash(qtype: str, prompt: str) -> str:
    """Compute a normalized SHA-256 fingerprint for duplicate detection."""
    normalized_prompt = _WHITESPACE_RE.sub(" ", prompt.strip()).lower()
    raw = f"{qtype.strip().lower()}::{normalized_prompt}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def compute_answer_hash(qtype: str, payload: dict[str, Any]) -> str:
    """Compute a deterministic SHA-256 hash of a question's answer key for smart sync."""
    qt = qtype.strip().lower()
    if qt == "mcq":
        key_material: Any = {"options": payload.get("options", []), "answer": payload.get("answer")}
    elif qt == "multi":
        answers = payload.get("answers", [])
        key_material = {
            "options": payload.get("options", []),
            "answers": sorted(int(i) for i in answers),
        }
    elif qt == "tf":
        key_material = {"answer": bool(payload.get("answer"))}
    elif qt == "short":
        accepted = sorted(str(a).strip().lower() for a in payload.get("accepted", []))
        key_material = {"accepted": accepted}
    elif qt == "order":
        key_material = {"items": payload.get("items", [])}
    elif qt == "flash":
        key_material = {"bullets": payload.get("bullets", [])}
    else:
        key_material = payload
    encoded = json.dumps(key_material, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def normalize_v2_question_payload(raw: dict[str, Any]) -> dict[str, Any]:
    """Convert a v2 seed question dict into the normalized v3 ``payload_json`` structure.

    Preserves every type-specific field and initializes ``option_feedback`` on
    choice-based types (``mcq``, ``multi``, ``tf``) so SDTF per-option explanations
    layer directly onto seeded questions without schema migration.
    """
    qtype = str(raw.get("type", "")).strip()
    if qtype == "mcq":
        options = raw.get("o")
        answer = raw.get("a")
        if not isinstance(options, list) or not isinstance(answer, int):
            raise SeedError(f"Invalid MCQ payload on question {raw.get('id')!r}")
        if answer < 0 or answer >= len(options):
            raise SeedError(
                f"MCQ answer index {answer} out of range for question {raw.get('id')!r}"
            )
        return {
            "options": [str(opt) for opt in options],
            "answer": answer,
            "option_feedback": dict(raw.get("option_feedback") or {}),
        }

    if qtype == "multi":
        options = raw.get("o")
        answers = raw.get("a")
        if not isinstance(options, list) or not isinstance(answers, list):
            raise SeedError(f"Invalid multi-select payload on question {raw.get('id')!r}")
        parsed_answers = [int(i) for i in answers]
        for idx in parsed_answers:
            if idx < 0 or idx >= len(options):
                raise SeedError(
                    f"Multi-select answer index {idx} out of range on question {raw.get('id')!r}"
                )
        return {
            "options": [str(opt) for opt in options],
            "answers": parsed_answers,
            "option_feedback": dict(raw.get("option_feedback") or {}),
        }

    if qtype == "tf":
        answer = raw.get("a")
        if not isinstance(answer, bool):
            raise SeedError(f"Invalid TF boolean answer on question {raw.get('id')!r}")
        return {
            "answer": answer,
            "option_feedback": dict(raw.get("option_feedback") or {}),
        }

    if qtype == "short":
        accepted = raw.get("acc")
        if not isinstance(accepted, list) or not accepted:
            raise SeedError(f"Invalid short-answer accepted list on question {raw.get('id')!r}")
        return {
            "accepted": [str(item) for item in accepted],
        }

    if qtype == "order":
        items = raw.get("items")
        if not isinstance(items, list) or len(items) < 2:
            raise SeedError(f"Invalid ordering items on question {raw.get('id')!r}")
        return {
            "items": [str(item) for item in items],
        }

    if qtype == "flash":
        bullets = raw.get("bullets")
        if not isinstance(bullets, list) or not bullets:
            raise SeedError(f"Invalid flashcard bullets on question {raw.get('id')!r}")
        return {
            "bullets": [str(item) for item in bullets],
        }

    raise SeedError(f"Unsupported question type {qtype!r} on question {raw.get('id')!r}")


def _compute_seed_checksum(seed_dir: Path) -> str:
    hasher = hashlib.sha256()
    for path in sorted(seed_dir.rglob("*.json")):
        rel = path.relative_to(seed_dir).as_posix()
        hasher.update(rel.encode("utf-8"))
        hasher.update(b"\0")
        hasher.update(path.read_bytes())
        hasher.update(b"\0")
    return hasher.hexdigest()


def _load_json(path: Path) -> Any:
    if not path.exists():
        raise SeedError(f"Required seed file missing: {path}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SeedError(f"Failed parsing seed JSON {path}: {exc}") from exc


def seed_academic_data(
    db: DatabaseManager,
    seed_dir: Path,
    *,
    seed_name: str = SEED_NAME,
) -> SeedReport:
    """Ingest all subjects, chapters, topics, primers, glossary terms, and questions atomically.

    Idempotent: if ``seed_name`` is already recorded in ``seed_history``, returns
    immediately with ``skipped=True`` and existing database counts without modifying
    user-edited rows.
    """
    root = Path(seed_dir)
    if not root.exists():
        raise SeedError(f"Seed directory not found: {root}")

    existing = db.fetchone(
        "SELECT checksum, counts_json FROM seed_history WHERE seed_name = ?;",
        (seed_name,),
    )
    if existing is not None:
        counts = json.loads(str(existing["counts_json"]))
        return SeedReport(
            seed_name=seed_name,
            skipped=True,
            subjects=int(counts.get("subjects", 0)),
            chapters=int(counts.get("chapters", 0)),
            topics=int(counts.get("topics", 0)),
            primers=int(counts.get("primers", 0)),
            glossary_terms=int(counts.get("glossary_terms", 0)),
            questions=int(counts.get("questions", 0)),
            checksum=str(existing["checksum"]),
        )

    checksum = _compute_seed_checksum(root)
    subjects_index = _load_json(root / "subjects.json")
    if not isinstance(subjects_index, list) or not subjects_index:
        raise SeedError("subjects.json must be a non-empty list")

    now_iso = datetime.now(UTC).isoformat()
    counts = {
        "subjects": 0,
        "chapters": 0,
        "topics": 0,
        "primers": 0,
        "glossary_terms": 0,
        "questions": 0,
    }

    with db.transaction() as conn:
        for sub_order, entry in enumerate(subjects_index):
            sub_id = str(entry["id"]).strip()
            sub_meta = _load_json(root / str(entry["path"]))
            color = str(sub_meta.get("color") or DEFAULT_SUBJECT_COLORS.get(sub_id, "#6366f1"))

            conn.execute(
                """
                INSERT INTO subjects (
                    id, name, name_en, code, description, icon, color, exam_date,
                    sort_order, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 'active', ?, ?);
                """,
                (
                    sub_id,
                    str(sub_meta.get("name", sub_id)),
                    str(sub_meta.get("nameEn", "")),
                    str(sub_meta.get("code", "")),
                    str(sub_meta.get("desc", "")),
                    str(sub_meta.get("icon", "book")),
                    color,
                    sub_order,
                    now_iso,
                    now_iso,
                ),
            )
            counts["subjects"] += 1

            raw_chapters = sub_meta.get("chapters", [])
            if not isinstance(raw_chapters, list):
                raise SeedError(f"Subject {sub_id!r} chapters must be a list")

            for ch_order, ch_entry in enumerate(raw_chapters):
                ch_id = str(ch_entry["id"] if isinstance(ch_entry, dict) else ch_entry).strip()
                ch_dir = root / "subjects" / sub_id / "chapters" / ch_id
                ch_meta = _load_json(ch_dir / "chapter.json")
                ch_questions = _load_json(ch_dir / "questions.json")

                meta_obj = ch_meta.get("meta")
                meta_json = json.dumps(meta_obj if isinstance(meta_obj, dict) else {}, ensure_ascii=False)

                conn.execute(
                    """
                    INSERT INTO chapters (
                        id, subject_id, num, name, name_en, description, meta_json,
                        sort_order, status, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);
                    """,
                    (
                        ch_id,
                        sub_id,
                        int(ch_meta.get("num", ch_order + 1)),
                        str(ch_meta.get("name", ch_id)),
                        str(ch_meta.get("nameEn", "")),
                        str(ch_meta.get("desc", "")),
                        meta_json,
                        ch_order,
                        now_iso,
                        now_iso,
                    ),
                )
                counts["chapters"] += 1

                valid_topic_ids: set[str] = set()
                for topic_order, raw_topic in enumerate(ch_meta.get("topics", [])):
                    topic_id = str(raw_topic["id"]).strip()
                    topic_title = str(raw_topic.get("ar") or raw_topic.get("title") or topic_id)
                    valid_topic_ids.add(topic_id)

                    conn.execute(
                        """
                        INSERT INTO topics (
                            id, chapter_id, slug, title, sort_order,
                            status, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, 'active', ?, ?);
                        """,
                        (
                            topic_id,
                            ch_id,
                            topic_id,
                            topic_title,
                            topic_order,
                            now_iso,
                            now_iso,
                        ),
                    )
                    counts["topics"] += 1

                    primer = raw_topic.get("primer")
                    if isinstance(primer, dict):
                        conn.execute(
                            """
                            INSERT INTO topic_primers (
                                topic_id, summary, points_json, compare_json, updated_at
                            )
                            VALUES (?, ?, ?, ?, ?);
                            """,
                            (
                                topic_id,
                                str(primer.get("summary", "")),
                                json.dumps(primer.get("points", []), ensure_ascii=False),
                                json.dumps(primer.get("compare", []), ensure_ascii=False),
                                now_iso,
                            ),
                        )
                        counts["primers"] += 1

                for gloss_order, raw_gloss in enumerate(ch_meta.get("glossary", [])):
                    gloss_topic = raw_gloss.get("topic")
                    resolved_topic = (
                        str(gloss_topic).strip()
                        if gloss_topic and str(gloss_topic).strip() in valid_topic_ids
                        else None
                    )
                    term_text = str(raw_gloss.get("term") or raw_gloss.get("en") or "").strip()
                    if not term_text:
                        raise SeedError(f"Empty glossary term in chapter {ch_id!r}")

                    conn.execute(
                        """
                        INSERT INTO glossary_terms (
                            id, subject_id, chapter_id, topic_id, term, ar, definition,
                            example, source, sort_order, status, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'explicit', ?, 'active', ?, ?);
                        """,
                        (
                            f"{ch_id}-gloss-{gloss_order + 1}",
                            sub_id,
                            ch_id,
                            resolved_topic,
                            term_text,
                            str(raw_gloss.get("ar", "")),
                            str(raw_gloss.get("def", "")),
                            str(raw_gloss.get("example", "")),
                            gloss_order,
                            now_iso,
                            now_iso,
                        ),
                    )
                    counts["glossary_terms"] += 1

                if not isinstance(ch_questions, list):
                    raise SeedError(f"Chapter {ch_id!r} questions.json must be a list")

                for q_order, raw_q in enumerate(ch_questions):
                    q_id = str(raw_q["id"]).strip()
                    qtype = str(raw_q["type"]).strip()
                    prompt = str(raw_q["p"])
                    q_topic_raw = raw_q.get("topic")
                    q_topic = str(q_topic_raw).strip() if q_topic_raw else None
                    if q_topic is not None and q_topic not in valid_topic_ids:
                        raise SeedError(
                            f"Question {q_id!r} references unknown topic {q_topic!r} in chapter {ch_id!r}"
                        )

                    payload = normalize_v2_question_payload(raw_q)
                    raw_tags = raw_q.get("tests") or raw_q.get("tags") or []
                    tags = [str(tag) for tag in raw_tags] if isinstance(raw_tags, list) else []

                    conn.execute(
                        """
                        INSERT INTO questions (
                            id, subject_id, chapter_id, topic_id, qtype, prompt,
                            payload_json, explanation, hint, source, ref, tags_json,
                            content_hash, answer_hash, sort_order, is_starred, is_flagged,
                            status, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', ?, ?);
                        """,
                        (
                            q_id,
                            sub_id,
                            ch_id,
                            q_topic,
                            qtype,
                            prompt,
                            json.dumps(payload, ensure_ascii=False),
                            str(raw_q.get("x", "")),
                            str(raw_q.get("hint", "")),
                            str(raw_q.get("src", "")),
                            str(raw_q.get("ref", "")),
                            json.dumps(tags, ensure_ascii=False),
                            compute_content_hash(qtype, prompt),
                            compute_answer_hash(qtype, payload),
                            q_order,
                            now_iso,
                            now_iso,
                        ),
                    )
                    counts["questions"] += 1

        conn.execute(
            """
            INSERT INTO seed_history (seed_name, checksum, counts_json, applied_at)
            VALUES (?, ?, ?, ?);
            """,
            (seed_name, checksum, json.dumps(counts, sort_keys=True), now_iso),
        )

    logger.info(
        "Seeded %s: %d subjects, %d chapters, %d topics (%d primers), %d glossary terms, %d questions",
        seed_name,
        counts["subjects"],
        counts["chapters"],
        counts["topics"],
        counts["primers"],
        counts["glossary_terms"],
        counts["questions"],
    )
    return SeedReport(
        seed_name=seed_name,
        skipped=False,
        subjects=counts["subjects"],
        chapters=counts["chapters"],
        topics=counts["topics"],
        primers=counts["primers"],
        glossary_terms=counts["glossary_terms"],
        questions=counts["questions"],
        checksum=checksum,
    )
