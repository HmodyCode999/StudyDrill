"""Bidirectional SDTF v1 serializer and progress-preserving smart text sync engine."""

from __future__ import annotations

import json
import re
import uuid
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager
from backend.db.seeder import compute_answer_hash, compute_content_hash
from backend.parser.sdtf_parser import (
    OPTION_LETTERS,
    build_existing_hash_map,
    parse_import,
)
from backend.repositories.backup_repo import BackupRepository
from backend.repositories.catalog_repo import CatalogRepository
from backend.repositories.glossary_repo import GlossaryRepository
from backend.repositories.progress_repo import ProgressRepository
from backend.repositories.question_repo import QuestionRepository

_AMBIGUOUS_PROMPT_PREFIX_RE = re.compile(
    r"^\s*(?:#|\[@id:|Summary:|Point:|Compare:|Term:|Q:|\*?[A-H]:|[a-h]:|\d+:|-\s+)",
    re.IGNORECASE,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _escape_pipe(value: str) -> str:
    return value.replace("|", r"\|").strip()


def _format_prompt_lines(prompt: str) -> list[str]:
    lines = prompt.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    if not lines:
        return [""]
    first = lines[0]
    if _AMBIGUOUS_PROMPT_PREFIX_RE.match(first):
        lines[0] = f"Q: {first}"
    return lines


def serialize_question(
    question: dict[str, Any],
    *,
    include_id: bool = True,
    include_source: bool = False,
) -> str:
    """Serialize a single question dict into clean canonical ``SDTF v1`` text."""
    lines: list[str] = []
    qid = str(question.get("id") or "").strip()
    if include_id and qid:
        lines.append(f"[@id: {qid}]")

    prompt = str(question.get("prompt") or "").strip()
    lines.extend(_format_prompt_lines(prompt))

    qtype = str(question.get("qtype") or "").strip().lower()
    payload = question.get("payload") or {}
    option_feedback: dict[str, str] = dict(payload.get("option_feedback") or {})

    if qtype == "mcq":
        options: list[str] = list(payload.get("options") or [])
        answer = int(payload.get("answer", -1))
        for idx, opt_text in enumerate(options):
            letter = OPTION_LETTERS[idx]
            prefix = f"*{letter}:" if idx == answer else f"{letter}:"
            lines.append(f"{prefix} {opt_text}")
            fb = str(option_feedback.get(letter) or option_feedback.get(letter.lower()) or "").strip()
            if fb:
                lines.append(f"{letter.lower()}: {fb}")

    elif qtype == "multi":
        options = list(payload.get("options") or [])
        answers = {int(i) for i in (payload.get("answers") or [])}
        for idx, opt_text in enumerate(options):
            letter = OPTION_LETTERS[idx]
            prefix = f"*{letter}:" if idx in answers else f"{letter}:"
            lines.append(f"{prefix} {opt_text}")
            fb = str(option_feedback.get(letter) or option_feedback.get(letter.lower()) or "").strip()
            if fb:
                lines.append(f"{letter.lower()}: {fb}")

    elif qtype == "tf":
        ans_bool = bool(payload.get("answer"))
        lines.append("*A: True" if ans_bool else "A: True")
        fb_true = str(option_feedback.get("A") or option_feedback.get("a") or "").strip()
        if fb_true:
            lines.append(f"a: {fb_true}")
        lines.append("B: False" if ans_bool else "*B: False")
        fb_false = str(option_feedback.get("B") or option_feedback.get("b") or "").strip()
        if fb_false:
            lines.append(f"b: {fb_false}")

    elif qtype == "short":
        accepted = [_escape_pipe(str(a)) for a in (payload.get("accepted") or []) if str(a).strip()]
        lines.append(f"Ans: {' | '.join(accepted)}")

    elif qtype == "order":
        items = list(payload.get("items") or [])
        for idx, item in enumerate(items, start=1):
            lines.append(f"{idx}: {item}")

    elif qtype == "flash":
        bullets = list(payload.get("bullets") or [])
        for bullet in bullets:
            lines.append(f"- {bullet}")

    explanation = str(question.get("explanation") or "").strip()
    if explanation:
        lines.append(f"Explain: {explanation}")

    hint = str(question.get("hint") or "").strip()
    if hint:
        lines.append(f"Hint: {hint}")

    ref = str(question.get("ref") or "").strip()
    if ref:
        lines.append(f"Ref: {ref}")

    tags = [str(t).strip() for t in (question.get("tags") or []) if str(t).strip()]
    if tags:
        lines.append(f"Tags: {', '.join(tags)}")

    source = str(question.get("source") or "").strip()
    if include_source and source:
        lines.append(f"Source: {source}")

    return "\n".join(lines)


def serialize_questions(
    questions: Sequence[dict[str, Any]],
    *,
    include_ids: bool = True,
    include_source: bool = False,
) -> str:
    """Serialize a list of question dicts separated by blank lines."""
    blocks = [
        serialize_question(q, include_id=include_ids, include_source=include_source)
        for q in questions
    ]
    return "\n\n".join(blocks)


def _format_primer_lines(primer: dict[str, Any] | None) -> list[str]:
    if not primer:
        return []
    lines: list[str] = []
    summary = str(primer.get("summary") or "").strip()
    if summary:
        lines.append(f"Summary: {summary}")
    for pt in primer.get("points") or []:
        if not isinstance(pt, dict):
            continue
        term = _escape_pipe(str(pt.get("term") or ""))
        if not term:
            continue
        ar = _escape_pipe(str(pt.get("ar") or ""))
        definition = _escape_pipe(str(pt.get("def") or ""))
        example = _escape_pipe(str(pt.get("example") or ""))
        if example:
            lines.append(f"Point: {term} | {ar} | {definition} | {example}")
        elif ar or definition:
            lines.append(f"Point: {term} | {ar} | {definition}")
        else:
            lines.append(f"Point: {term}")
    for cp in primer.get("compare") or []:
        if not isinstance(cp, dict):
            continue
        a_val = _escape_pipe(str(cp.get("a") or ""))
        b_val = _escape_pipe(str(cp.get("b") or ""))
        diff = _escape_pipe(str(cp.get("diff") or ""))
        if a_val and b_val and diff:
            lines.append(f"Compare: {a_val} vs {b_val} | {diff}")
        elif a_val and diff:
            lines.append(f"Compare: {a_val} | {b_val} | {diff}")
    return lines


def _format_glossary_lines(terms: Sequence[dict[str, Any]]) -> list[str]:
    lines: list[str] = []
    for item in terms:
        term = _escape_pipe(str(item.get("term") or ""))
        if not term:
            continue
        ar = _escape_pipe(str(item.get("ar") or ""))
        definition = _escape_pipe(str(item.get("definition") or ""))
        example = _escape_pipe(str(item.get("example") or ""))
        if example:
            lines.append(f"Term: {term} | {ar} | {definition} | {example}")
        elif ar or definition:
            lines.append(f"Term: {term} | {ar} | {definition}")
        else:
            lines.append(f"Term: {term}")
    return lines


def serialize_topic(
    db: DatabaseManager,
    topic_id: str,
    *,
    include_ids: bool = True,
    include_headers: bool = True,
    include_primers: bool = True,
    include_glossary: bool = True,
    include_source: bool = False,
) -> str:
    """Serialize a single topic (header, primer, topic glossary, and active questions) to ``SDTF v1``."""
    catalog = CatalogRepository(db)
    qrepo = QuestionRepository(db)
    grepo = GlossaryRepository(db)

    topic = catalog.get_topic(topic_id)
    if topic is None:
        raise KeyError(f"Topic not found: {topic_id!r}")

    sections: list[str] = []
    header_lines: list[str] = []
    if include_headers:
        header_lines.append(f"### Topic: {_escape_pipe(topic['title'])} | {_escape_pipe(topic['slug'])}")
    if include_primers:
        header_lines.extend(_format_primer_lines(grepo.get_primer(topic_id)))
    if include_glossary:
        terms = grepo.list_terms(chapter_id=topic["chapter_id"], topic_id=topic_id, status="active")
        header_lines.extend(_format_glossary_lines(terms))
    if header_lines:
        sections.append("\n".join(header_lines))

    questions = qrepo.list_questions(topic_id=topic_id, status="active")
    for q in questions:
        sections.append(serialize_question(q, include_id=include_ids, include_source=include_source))

    return "\n\n".join(sections)


def serialize_chapter(
    db: DatabaseManager,
    chapter_id: str,
    *,
    include_ids: bool = True,
    include_headers: bool = True,
    include_primers: bool = True,
    include_glossary: bool = True,
    include_source: bool = False,
) -> str:
    """Serialize an entire chapter (header, uncategorized items, all active topics, and questions)."""
    catalog = CatalogRepository(db)
    qrepo = QuestionRepository(db)
    grepo = GlossaryRepository(db)

    chapter = catalog.get_chapter(chapter_id)
    if chapter is None:
        raise KeyError(f"Chapter not found: {chapter_id!r}")

    sections: list[str] = []
    if include_headers:
        name = _escape_pipe(chapter["name"])
        name_en = _escape_pipe(chapter["name_en"])
        cid = _escape_pipe(chapter["id"])
        ch_header_lines: list[str] = [
            f"## Chapter: {name} | {name_en} | {cid}" if name_en else f"## Chapter: {name} | {cid}"
        ]
        ch_desc = str(chapter.get("description") or "").strip().replace("\r\n", " ").replace("\n", " ")
        if ch_desc:
            ch_header_lines.append(f"Desc: {ch_desc}")
        sections.append("\n".join(ch_header_lines))

        # Chapter-level Markdown Study Guides (stored in chapter.meta.study_guides)
        raw_guides = (chapter.get("meta") or {}).get("study_guides")
        if isinstance(raw_guides, list):
            for entry in raw_guides:
                if not isinstance(entry, dict):
                    continue
                g_title = str(entry.get("title") or "").strip()
                g_content = str(entry.get("content") or "").strip()
                if not g_title or not g_content:
                    continue
                escaped_lines = [
                    (line.replace(">>>", r"\>>>", 1) if line.lstrip().startswith(">>>") else line)
                    for line in g_content.replace("\r\n", "\n").replace("\r", "\n").split("\n")
                ]
                sections.append(
                    f"<<<Guide: {_escape_pipe(g_title)}\n"
                    + "\n".join(escaped_lines)
                    + "\n>>>"
                )

    # Chapter-level glossary terms with no specific topic appear before the first topic header
    all_terms = grepo.list_terms(chapter_id=chapter_id, status="active")
    if include_glossary:
        unassigned_terms = [t for t in all_terms if t.get("topic_id") is None]
        if unassigned_terms:
            sections.append("\n".join(_format_glossary_lines(unassigned_terms)))

    all_questions = qrepo.list_questions(chapter_id=chapter_id, status="active")
    unassigned_questions = [q for q in all_questions if q.get("topic_id") is None]
    for q in unassigned_questions:
        sections.append(serialize_question(q, include_id=include_ids, include_source=include_source))

    topics = catalog.list_topics(chapter_id=chapter_id, status="active")
    questions_by_topic: dict[str, list[dict[str, Any]]] = {}
    for q in all_questions:
        tid = q.get("topic_id")
        if tid is not None:
            questions_by_topic.setdefault(str(tid), []).append(q)

    terms_by_topic: dict[str, list[dict[str, Any]]] = {}
    for t in all_terms:
        tid = t.get("topic_id")
        if tid is not None:
            terms_by_topic.setdefault(str(tid), []).append(t)

    for topic in topics:
        tid = str(topic["id"])
        header_lines: list[str] = [
            f"### Topic: {_escape_pipe(topic['title'])} | {_escape_pipe(topic['slug'])}"
        ]
        if include_primers:
            header_lines.extend(_format_primer_lines(grepo.get_primer(tid)))
        if include_glossary:
            header_lines.extend(_format_glossary_lines(terms_by_topic.get(tid, [])))
        sections.append("\n".join(header_lines))

        for q in questions_by_topic.get(tid, []):
            sections.append(
                serialize_question(q, include_id=include_ids, include_source=include_source)
            )

    return "\n\n".join(sections)


def serialize_subject(
    db: DatabaseManager,
    subject_id: str,
    *,
    include_ids: bool = True,
    include_headers: bool = True,
    include_primers: bool = True,
    include_glossary: bool = True,
    include_source: bool = False,
) -> str:
    """Serialize an entire subject and all its active chapters to ``SDTF v1``."""
    catalog = CatalogRepository(db)
    subject = catalog.get_subject(subject_id)
    if subject is None:
        raise KeyError(f"Subject not found: {subject_id!r}")

    sections: list[str] = []
    if include_headers:
        name = _escape_pipe(subject["name"])
        name_en = _escape_pipe(subject["name_en"])
        code = _escape_pipe(subject["code"])
        sid = _escape_pipe(subject["id"])
        sub_header_lines: list[str] = [f"# Subject: {name} | {name_en} | {code} | {sid}"]
        icon_val = str(subject.get("icon") or "").strip()
        color_val = str(subject.get("color") or "").strip()
        desc_val = str(subject.get("description") or "").strip().replace("\r\n", " ").replace("\n", " ")
        if icon_val:
            sub_header_lines.append(f"Icon: {icon_val}")
        if color_val:
            sub_header_lines.append(f"Color: {color_val}")
        if desc_val:
            sub_header_lines.append(f"Desc: {desc_val}")
        sections.append("\n".join(sub_header_lines))

    for chapter in catalog.list_chapters(subject_id=subject_id, status="active"):
        ch_text = serialize_chapter(
            db,
            chapter["id"],
            include_ids=include_ids,
            include_headers=True,
            include_primers=include_primers,
            include_glossary=include_glossary,
            include_source=include_source,
        )
        if ch_text.strip():
            sections.append(ch_text)

    return "\n\n".join(sections)


def _question_content_changed(
    existing: dict[str, Any],
    parsed_q: dict[str, Any],
    resolved_topic_id: str | None,
) -> bool:
    if existing["qtype"] != parsed_q["qtype"]:
        return True
    if existing["prompt"] != parsed_q["prompt"]:
        return True
    if existing["payload"] != parsed_q["payload"]:
        return True
    if existing["explanation"] != parsed_q["explanation"]:
        return True
    if existing["hint"] != parsed_q["hint"]:
        return True
    if existing["ref"] != parsed_q["ref"]:
        return True
    if existing["tags"] != parsed_q["tags"]:
        return True
    if existing["topic_id"] != resolved_topic_id:
        return True
    return bool(parsed_q["source"] and existing["source"] != parsed_q["source"])


def sync_sdtf_to_scope(
    db: DatabaseManager,
    raw_text: str,
    *,
    chapter_id: str,
    topic_id: str | None = None,
    delete_missing: bool = False,
    reset_progress_on_answer_change: bool = False,
    reset_question_ids: Sequence[str] | None = None,
    dry_run: bool = False,
    backup_repo: BackupRepository | None = None,
) -> dict[str, Any]:
    """Synchronize ``SDTF v1`` text into a chapter or topic while preserving progress.

    Guarantees:
    - Existing questions matched by ``[@id: ...]`` are updated IN PLACE (never deleted/re-inserted),
      so ``question_progress`` rows stay 100% intact.
    - Detects every question whose canonical ``answer_hash`` changed and reports them in
      ``answer_key_changed_ids`` (only resetting their progress if explicitly requested).
    - When ``delete_missing=True``, omitted questions in scope are soft-trashed (not purged)
      after taking an automatic JSON safety snapshot.
    - On any parse error, performs zero writes and returns structured line-numbered errors.
    """
    catalog = CatalogRepository(db)
    qrepo = QuestionRepository(db)
    grepo = GlossaryRepository(db)
    prepo = ProgressRepository(db)

    chapter = catalog.get_chapter(chapter_id)
    if chapter is None:
        raise KeyError(f"Chapter not found: {chapter_id!r}")
    subject_id = str(chapter["subject_id"])

    fixed_topic: dict[str, Any] | None = None
    if topic_id is not None:
        fixed_topic = catalog.get_topic(topic_id)
        if fixed_topic is None or fixed_topic["chapter_id"] != chapter_id:
            raise KeyError(f"Topic {topic_id!r} not found in chapter {chapter_id!r}")

    chapter_questions = qrepo.list_questions(chapter_id=chapter_id, status="active")
    scope_questions = (
        [q for q in chapter_questions if q["topic_id"] == topic_id]
        if topic_id is not None
        else list(chapter_questions)
    )
    existing_by_id = {q["id"]: q for q in chapter_questions}
    existing_hashes = build_existing_hash_map(chapter_questions)

    parsed = parse_import(raw_text, existing_hashes=existing_hashes)
    if parsed["errors"]:
        return {
            "ok": False,
            "dry_run": dry_run,
            "source_format": parsed["source_format"],
            "chapter_id": chapter_id,
            "topic_id": topic_id,
            "created_ids": [],
            "updated_ids": [],
            "unchanged_ids": [],
            "trashed_ids": [],
            "answer_key_changed_ids": [],
            "answer_key_changed_details": [],
            "progress_reset_ids": [],
            "topics_upserted": 0,
            "primers_upserted": 0,
            "glossary_upserted": 0,
            "snapshot_id": None,
            "errors": parsed["errors"],
            "warnings": parsed["warnings"],
        }

    existing_topics = {t["slug"]: t for t in catalog.list_topics(chapter_id=chapter_id, status=None)}

    created_ids: list[str] = []
    updated_ids: list[str] = []
    unchanged_ids: list[str] = []
    answer_key_changed_ids: list[str] = []
    answer_key_changed_details: list[dict[str, Any]] = []
    matched_existing_ids: set[str] = set()
    topics_upserted = 0
    primers_upserted = 0
    glossary_upserted = 0

    # Dry-run planning & resolution
    planned_topic_slugs: dict[str, str] = {slug: t["id"] for slug, t in existing_topics.items()}
    for parsed_t in parsed["topics"]:
        slug = parsed_t["slug"]
        topics_upserted += 1
        if parsed_t.get("primer") is not None:
            primers_upserted += 1
        if slug not in planned_topic_slugs:
            planned_topic_slugs[slug] = f"{chapter_id}:{slug}"

    glossary_upserted = len(parsed["glossary"])

    for parsed_q in parsed["questions"]:
        raw_qid = parsed_q.get("id")
        target_slug = parsed_q.get("topic_slug")
        if target_slug and target_slug in planned_topic_slugs:
            resolved_tid: str | None = planned_topic_slugs[target_slug]
        elif fixed_topic is not None:
            resolved_tid = str(fixed_topic["id"])
        else:
            resolved_tid = None

        if raw_qid and raw_qid in existing_by_id:
            existing = existing_by_id[raw_qid]
            matched_existing_ids.add(raw_qid)
            if existing["answer_hash"] != parsed_q["answer_hash"]:
                answer_key_changed_ids.append(raw_qid)
                answer_key_changed_details.append(
                    {
                        "id": raw_qid,
                        "prompt": parsed_q["prompt"],
                        "qtype": parsed_q["qtype"],
                        "old_answer_hash": existing["answer_hash"],
                        "new_answer_hash": parsed_q["answer_hash"],
                    }
                )
            if _question_content_changed(existing, parsed_q, resolved_tid):
                updated_ids.append(raw_qid)
            else:
                unchanged_ids.append(raw_qid)
        else:
            created_ids.append(raw_qid or "<new>")

    trashed_ids = (
        [q["id"] for q in scope_questions if q["id"] not in matched_existing_ids]
        if delete_missing
        else []
    )

    if dry_run:
        return {
            "ok": True,
            "dry_run": True,
            "source_format": parsed["source_format"],
            "chapter_id": chapter_id,
            "topic_id": topic_id,
            "created_ids": created_ids,
            "updated_ids": updated_ids,
            "unchanged_ids": unchanged_ids,
            "trashed_ids": trashed_ids,
            "answer_key_changed_ids": answer_key_changed_ids,
            "answer_key_changed_details": answer_key_changed_details,
            "progress_reset_ids": [],
            "topics_upserted": topics_upserted,
            "primers_upserted": primers_upserted,
            "glossary_upserted": glossary_upserted,
            "snapshot_id": None,
            "errors": [],
            "warnings": parsed["warnings"],
        }

    snapshot_id: str | None = None
    if trashed_ids or answer_key_changed_ids:
        snap_repo = backup_repo or BackupRepository(db)
        snap = snap_repo.create_json_snapshot(
            reason="pre_sdtf_sync",
            label=f"Auto snapshot before SDTF sync on {chapter_id}",
            entity_type="topic" if topic_id else "chapter",
            entity_id=topic_id or chapter_id,
        )
        snapshot_id = snap["id"]

    actual_created_ids: list[str] = []
    actual_updated_ids: list[str] = []
    actual_unchanged_ids: list[str] = []
    actual_reset_ids: list[str] = []
    explicit_reset_set = set(reset_question_ids or ())

    with db.transaction():
        # 1. Upsert declared topics & primers
        slug_to_topic_id: dict[str, str] = {
            t["slug"]: t["id"] for t in catalog.list_topics(chapter_id=chapter_id, status=None)
        }
        for parsed_t in parsed["topics"]:
            slug = parsed_t["slug"]
            title = parsed_t["title"]
            if slug in slug_to_topic_id:
                tid = slug_to_topic_id[slug]
                existing_t = catalog.get_topic(tid)
                if existing_t is not None:
                    if existing_t["status"] != "active":
                        catalog.set_topic_status(tid, "active")
                    if existing_t["title"] != title:
                        catalog.update_topic(tid, title=title)
            else:
                created_t = catalog.create_topic(chapter_id=chapter_id, title=title, slug=slug)
                tid = created_t["id"]
                slug_to_topic_id[slug] = tid

            primer = parsed_t.get("primer")
            if primer is not None:
                grepo.upsert_primer(
                    tid,
                    summary=primer.get("summary", ""),
                    points=primer.get("points", []),
                    compare=primer.get("compare", []),
                )

        # 2. Upsert declared glossary terms
        for parsed_g in parsed["glossary"]:
            g_slug = parsed_g.get("topic_slug")
            g_tid = (
                slug_to_topic_id.get(g_slug)
                if g_slug
                else (str(fixed_topic["id"]) if fixed_topic is not None else None)
            )
            grepo.upsert_term(
                subject_id=subject_id,
                chapter_id=chapter_id,
                topic_id=g_tid,
                term=parsed_g["term"],
                ar=parsed_g["ar"],
                definition=parsed_g["definition"],
                example=parsed_g["example"],
                source="sdtf",
            )

        # 3. Upsert questions IN PLACE (preserving question_progress!)
        for seq_idx, parsed_q in enumerate(parsed["questions"]):
            raw_qid = parsed_q.get("id")
            q_slug = parsed_q.get("topic_slug")
            if q_slug and q_slug in slug_to_topic_id:
                resolved_tid = slug_to_topic_id[q_slug]
            elif fixed_topic is not None:
                resolved_tid = str(fixed_topic["id"])
            else:
                resolved_tid = None

            if raw_qid and raw_qid in existing_by_id:
                existing = existing_by_id[raw_qid]
                changed = _question_content_changed(existing, parsed_q, resolved_tid)
                source_val = parsed_q["source"] or existing["source"]
                if changed or (delete_missing and existing["sort_order"] != seq_idx):
                    now = _utc_now()
                    db.execute(
                        """
                        UPDATE questions
                        SET topic_id = ?, qtype = ?, prompt = ?, payload_json = ?,
                            explanation = ?, hint = ?, source = ?, ref = ?, tags_json = ?,
                            content_hash = ?, answer_hash = ?, sort_order = ?, updated_at = ?
                        WHERE id = ?;
                        """,
                        (
                            resolved_tid,
                            parsed_q["qtype"],
                            parsed_q["prompt"],
                            json.dumps(parsed_q["payload"], ensure_ascii=False),
                            parsed_q["explanation"],
                            parsed_q["hint"],
                            source_val,
                            parsed_q["ref"],
                            json.dumps(parsed_q["tags"], ensure_ascii=False),
                            compute_content_hash(parsed_q["qtype"], parsed_q["prompt"]),
                            compute_answer_hash(parsed_q["qtype"], parsed_q["payload"]),
                            seq_idx if delete_missing else existing["sort_order"],
                            now,
                            raw_qid,
                        ),
                    )
                if changed:
                    actual_updated_ids.append(raw_qid)
                else:
                    actual_unchanged_ids.append(raw_qid)
            else:
                # Never overwrite a question ID belonging to a different chapter
                safe_qid: str | None = None
                if raw_qid and qrepo.get_question(raw_qid) is None:
                    safe_qid = raw_qid
                created_q = qrepo.create_question(
                    subject_id=subject_id,
                    chapter_id=chapter_id,
                    topic_id=resolved_tid,
                    qtype=parsed_q["qtype"],
                    prompt=parsed_q["prompt"],
                    payload=parsed_q["payload"],
                    question_id=safe_qid,
                    explanation=parsed_q["explanation"],
                    hint=parsed_q["hint"],
                    source=parsed_q["source"] or "SDTF",
                    ref=parsed_q["ref"],
                    tags=parsed_q["tags"],
                    sort_order=seq_idx if delete_missing else None,
                )
                actual_created_ids.append(created_q["id"])

        # 4. Soft-trash omitted questions when in full-scope replacement mode
        if trashed_ids:
            qrepo.set_questions_status(trashed_ids, "trashed")

        # 5. Optional progress reset ONLY for explicitly confirmed answer-key changes
        to_reset: list[str] = []
        if reset_progress_on_answer_change:
            to_reset = list(answer_key_changed_ids)
        elif explicit_reset_set:
            to_reset = [qid for qid in answer_key_changed_ids if qid in explicit_reset_set]

        if to_reset:
            prepo.reset_progress(to_reset)
            actual_reset_ids = to_reset

    return {
        "ok": True,
        "dry_run": False,
        "source_format": parsed["source_format"],
        "chapter_id": chapter_id,
        "topic_id": topic_id,
        "created_ids": actual_created_ids,
        "updated_ids": actual_updated_ids,
        "unchanged_ids": actual_unchanged_ids,
        "trashed_ids": trashed_ids,
        "answer_key_changed_ids": answer_key_changed_ids,
        "answer_key_changed_details": answer_key_changed_details,
        "progress_reset_ids": actual_reset_ids,
        "topics_upserted": topics_upserted,
        "primers_upserted": primers_upserted,
        "glossary_upserted": glossary_upserted,
        "snapshot_id": snapshot_id,
        "errors": [],
        "warnings": parsed["warnings"],
    }


def _build_guide_entries(raw_guides: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    now = _utc_now()
    entries: list[dict[str, Any]] = []
    for g in raw_guides:
        title = str(g.get("title") or "").strip()
        content = str(g.get("content") or "").strip()
        if not title or not content:
            continue
        entries.append(
            {
                "id": f"guide-{uuid.uuid4().hex[:10]}",
                "title": title,
                "content": content,
                "stripImages": True,
                "updatedAt": now,
            }
        )
    return entries


def import_sdtf_bundle(
    db: DatabaseManager,
    raw_text: str,
    *,
    target_subject_id: str | None = None,
    target_chapter_id: str | None = None,
    target_topic_id: str | None = None,
    force_new_subject: bool = False,
    force_new_chapters: bool = False,
    selected_chapter_ids: Sequence[str] | None = None,
    subject_overrides: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Import a multi-level ``SDTF v1`` bundle creating subjects/chapters/topics as declared.

    Used by Content Studio and External `.sdtf` Package Import when creating a new subject,
    importing a full shared subject package (preserving metadata, chapters, guides, primers,
    glossary, and questions), or adding content into an existing subject/chapter/topic.
    """
    catalog = CatalogRepository(db)
    qrepo = QuestionRepository(db)
    grepo = GlossaryRepository(db)

    all_active = qrepo.list_questions(chapter_id=target_chapter_id, status="active")
    parsed = parse_import(raw_text, existing_hashes=build_existing_hash_map(all_active))
    if parsed["errors"]:
        return {
            "ok": False,
            "source_format": parsed["source_format"],
            "created_subjects": [],
            "created_chapters": [],
            "created_topics": [],
            "created_questions": [],
            "resolved_subject_id": None,
            "resolved_chapter_id": None,
            "primers_upserted": 0,
            "glossary_upserted": 0,
            "guides_upserted": 0,
            "errors": parsed["errors"],
            "warnings": parsed["warnings"],
        }

    selected_ch_set: set[str] | None = (
        {str(cid) for cid in selected_chapter_ids if str(cid).strip()}
        if selected_chapter_ids is not None
        else None
    )
    overrides = dict(subject_overrides) if subject_overrides else {}
    must_create_fresh_chapters = bool(force_new_subject or force_new_chapters)

    chapters_to_import = (
        [ch for ch in parsed["chapters"] if ch["id"] in selected_ch_set]
        if selected_ch_set is not None
        else list(parsed["chapters"])
    )
    topics_to_import = (
        [t for t in parsed["topics"] if t.get("chapter_id") is None or t["chapter_id"] in selected_ch_set]
        if selected_ch_set is not None
        else list(parsed["topics"])
    )
    glossary_to_import = (
        [g for g in parsed["glossary"] if g.get("chapter_id") is None or g["chapter_id"] in selected_ch_set]
        if selected_ch_set is not None
        else list(parsed["glossary"])
    )
    questions_to_import = (
        [q for q in parsed["questions"] if q.get("chapter_id") is None or q["chapter_id"] in selected_ch_set]
        if selected_ch_set is not None
        else list(parsed["questions"])
    )

    created_subjects: list[str] = []
    created_chapters: list[str] = []
    created_topics: list[str] = []
    created_questions: list[str] = []
    primers_upserted = 0
    glossary_upserted = 0
    guides_upserted = 0

    with db.transaction():
        # Resolve or create active subjects (never silently dump into trashed/archived subjects)
        subject_map: dict[str, str] = {}
        active_subject_id = None if force_new_subject else target_subject_id

        if force_new_subject and not parsed["subjects"]:
            sub_name = str(overrides.get("name") or "").strip() or "New Subject"
            created_s = catalog.create_subject(
                subject_id=None,
                name=sub_name,
                name_en=str(overrides.get("name_en") or ""),
                code=str(overrides.get("code") or ""),
                description=str(overrides.get("description") or ""),
                icon=str(overrides.get("icon") or "book"),
                color=str(overrides.get("color") or "#6366f1"),
            )
            created_subjects.append(created_s["id"])
            active_subject_id = created_s["id"]

        for sub_idx, sub in enumerate(parsed["subjects"]):
            if target_subject_id is not None and not force_new_subject:
                # Caller explicitly targeted an existing subject -> route package chapters into it
                sid = target_subject_id
            else:
                existing = catalog.get_subject(sub["id"])
                if not force_new_subject and existing is not None and existing["status"] == "active":
                    sid = existing["id"]
                else:
                    use_overrides = overrides if sub_idx == 0 else {}
                    preferred_sid = sub["id"] if (existing is None and not force_new_subject) else None
                    created_s = catalog.create_subject(
                        subject_id=preferred_sid,
                        name=str(use_overrides.get("name") or sub["name"]),
                        name_en=str(use_overrides.get("name_en", sub.get("name_en", ""))),
                        code=str(use_overrides.get("code", sub.get("code", ""))),
                        description=str(use_overrides.get("description", sub.get("description", ""))),
                        icon=str(use_overrides.get("icon") or sub.get("icon") or "book"),
                        color=str(use_overrides.get("color") or sub.get("color") or "#6366f1"),
                    )
                    created_subjects.append(created_s["id"])
                    sid = created_s["id"]
            subject_map[sub["id"]] = sid
            if active_subject_id is None:
                active_subject_id = sid

        # If target_chapter_id is given, derive subject from it
        if target_chapter_id is not None:
            ch = catalog.get_chapter(target_chapter_id)
            if ch is None:
                raise KeyError(f"Target chapter not found: {target_chapter_id!r}")
            active_subject_id = ch["subject_id"]

        # Helper: auto-ensure the default 'general' ("الرئيسية") category when adding standalone chapters/topics
        def _ensure_general_subject() -> str:
            existing_general = catalog.get_subject("general")
            if existing_general is not None:
                if existing_general.get("status") != "active":
                    catalog.set_subject_status("general", "active")
                return str(existing_general["id"])
            created_general = catalog.create_subject(
                subject_id="general",
                name="الرئيسية",
                name_en="General",
                code="",
                description="فصول ومجموعات مضافة مباشرة في الرئيسية",
                icon="inbox",
                color="#64748b",
            )
            created_subjects.append(created_general["id"])
            return str(created_general["id"])

        # Resolve or create active chapters (never reuse trashed/archived or cross-subject chapters)
        chapter_map: dict[str, str] = {}
        active_chapter_id = target_chapter_id
        for ch_decl in chapters_to_import:
            sid = (
                subject_map.get(ch_decl["subject_id"])
                if ch_decl.get("subject_id") and ch_decl["subject_id"] in subject_map
                else active_subject_id
            )
            if not sid:
                sid = _ensure_general_subject()
                active_subject_id = sid
            existing_ch = catalog.get_chapter(ch_decl["id"])
            can_reuse_chapter = (
                not must_create_fresh_chapters
                and existing_ch is not None
                and existing_ch["status"] == "active"
                and existing_ch["subject_id"] == sid
            )
            ch_guides = _build_guide_entries(ch_decl.get("guides") or [])
            if can_reuse_chapter:
                assert existing_ch is not None
                cid = existing_ch["id"]
                if ch_guides:
                    merged_meta = dict(existing_ch.get("meta") or {})
                    existing_guides = list(merged_meta.get("study_guides") or [])
                    seen_pairs = {
                        (str(g.get("title", "")).strip(), str(g.get("content", "")).strip())
                        for g in existing_guides
                        if isinstance(g, dict)
                    }
                    added_guides = [
                        g
                        for g in ch_guides
                        if (g["title"], g["content"]) not in seen_pairs
                    ]
                    if added_guides:
                        merged_meta["study_guides"] = [*existing_guides, *added_guides]
                        catalog.update_chapter(cid, meta=merged_meta)
                        guides_upserted += len(added_guides)
            else:
                preferred_cid = (
                    ch_decl["id"]
                    if (existing_ch is None and not must_create_fresh_chapters)
                    else None
                )
                ch_meta = {"study_guides": ch_guides} if ch_guides else None
                created_c = catalog.create_chapter(
                    subject_id=sid,
                    chapter_id=preferred_cid,
                    name=ch_decl["name"],
                    name_en=ch_decl.get("name_en", ""),
                    description=ch_decl.get("description", ""),
                    meta=ch_meta,
                )
                created_chapters.append(created_c["id"])
                guides_upserted += len(ch_guides)
                cid = created_c["id"]
            chapter_map[ch_decl["id"]] = cid
            if active_chapter_id is None:
                active_chapter_id = cid

        if active_chapter_id is None and (topics_to_import or questions_to_import or glossary_to_import):
            if not active_subject_id:
                active_subject_id = _ensure_general_subject()
            inferred_ch_name = (
                topics_to_import[0]["title"]
                if topics_to_import
                else "فصل جديد"
            )
            created_auto_ch = catalog.create_chapter(
                subject_id=active_subject_id,
                name=inferred_ch_name,
            )
            created_chapters.append(created_auto_ch["id"])
            active_chapter_id = created_auto_ch["id"]

        # Resolve or create active topics and primers (never dump into trashed/archived topics)
        topic_map: dict[tuple[str, str], str] = {}
        for t_decl in topics_to_import:
            cid = chapter_map.get(t_decl["chapter_id"]) if t_decl.get("chapter_id") else active_chapter_id
            if not cid:
                raise ValueError("Topic header has no resolvable chapter")
            existing_t = catalog.get_topic_by_slug(cid, t_decl["slug"])
            if existing_t is not None and existing_t["status"] == "active":
                tid = existing_t["id"]
            else:
                resolved_slug = t_decl["slug"]
                if existing_t is not None:
                    while catalog.get_topic_by_slug(cid, resolved_slug) is not None:
                        resolved_slug = f"{t_decl['slug']}-{uuid.uuid4().hex[:6]}"
                created_t = catalog.create_topic(
                    chapter_id=cid,
                    title=t_decl["title"],
                    slug=resolved_slug,
                )
                created_topics.append(created_t["id"])
                tid = created_t["id"]
            topic_map[(cid, t_decl["slug"])] = tid
            if t_decl.get("primer") is not None:
                grepo.upsert_primer(
                    tid,
                    summary=t_decl["primer"].get("summary", ""),
                    points=t_decl["primer"].get("points", []),
                    compare=t_decl["primer"].get("compare", []),
                )
                primers_upserted += 1

        # Resolve chapter -> subject lookup
        def _chapter_subject(cid: str) -> str:
            ch_row = catalog.get_chapter(cid)
            if ch_row is None:
                raise KeyError(f"Chapter not found: {cid!r}")
            return str(ch_row["subject_id"])

        # Upsert glossary (strictly scoped to each term's declared chapter_id!)
        for g_decl in glossary_to_import:
            cid = chapter_map.get(g_decl["chapter_id"]) if g_decl.get("chapter_id") else active_chapter_id
            if cid is None:
                continue
            g_tid: str | None = target_topic_id
            if g_decl.get("topic_slug"):
                g_tid = topic_map.get((cid, g_decl["topic_slug"]))
                if g_tid is None:
                    found_t = catalog.get_topic_by_slug(cid, g_decl["topic_slug"])
                    g_tid = (
                        found_t["id"]
                        if found_t is not None and found_t["status"] == "active"
                        else target_topic_id
                    )
            grepo.upsert_term(
                subject_id=_chapter_subject(cid),
                chapter_id=cid,
                topic_id=g_tid,
                term=g_decl["term"],
                ar=g_decl["ar"],
                definition=g_decl["definition"],
                example=g_decl["example"],
                source="sdtf",
            )
            glossary_upserted += 1

        # Insert questions
        for q_decl in questions_to_import:
            cid = chapter_map.get(q_decl["chapter_id"]) if q_decl.get("chapter_id") else active_chapter_id
            if cid is None:
                continue
            sid = _chapter_subject(cid)
            q_tid: str | None = target_topic_id
            if q_decl.get("topic_slug"):
                q_tid = topic_map.get((cid, q_decl["topic_slug"]))
                if q_tid is None:
                    found_t = catalog.get_topic_by_slug(cid, q_decl["topic_slug"])
                    q_tid = (
                        found_t["id"]
                        if found_t is not None and found_t["status"] == "active"
                        else target_topic_id
                    )

            safe_qid = (
                q_decl["id"]
                if (
                    not must_create_fresh_chapters
                    and q_decl.get("id")
                    and qrepo.get_question(q_decl["id"]) is None
                )
                else None
            )
            created_q = qrepo.create_question(
                subject_id=sid,
                chapter_id=cid,
                topic_id=q_tid,
                qtype=q_decl["qtype"],
                prompt=q_decl["prompt"],
                payload=q_decl["payload"],
                question_id=safe_qid,
                explanation=q_decl["explanation"],
                hint=q_decl["hint"],
                source=q_decl["source"] or "SDTF",
                ref=q_decl["ref"],
                tags=q_decl["tags"],
            )
            created_questions.append(created_q["id"])

        resolved_subject_id = (
            _chapter_subject(active_chapter_id)
            if active_chapter_id is not None
            else active_subject_id
        )

    return {
        "ok": True,
        "source_format": parsed["source_format"],
        "created_subjects": created_subjects,
        "created_chapters": created_chapters,
        "created_topics": created_topics,
        "created_questions": created_questions,
        "resolved_subject_id": resolved_subject_id,
        "resolved_chapter_id": active_chapter_id,
        "primers_upserted": primers_upserted,
        "glossary_upserted": glossary_upserted,
        "guides_upserted": guides_upserted,
        "errors": [],
        "warnings": parsed["warnings"],
    }
