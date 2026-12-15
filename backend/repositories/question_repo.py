"""Question repository with rich filtering, per-option feedback payload handling, move, flags, and dedupe."""

from __future__ import annotations

import json
import sqlite3
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager
from backend.db.seeder import compute_answer_hash, compute_content_hash
from backend.repositories.catalog_repo import VALID_STATUSES

VALID_QTYPES = frozenset({"mcq", "multi", "tf", "short", "order", "flash"})


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _validate_qtype(qtype: str) -> str:
    clean = qtype.strip().lower()
    if clean not in VALID_QTYPES:
        raise ValueError(f"Unsupported question type {qtype!r}; expected one of {sorted(VALID_QTYPES)}")
    return clean


def _validate_status(status: str) -> str:
    clean = status.strip().lower()
    if clean not in VALID_STATUSES:
        raise ValueError(f"Invalid lifecycle status {status!r}; expected one of {sorted(VALID_STATUSES)}")
    return clean


def _row_to_question(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "subject_id": row["subject_id"],
        "chapter_id": row["chapter_id"],
        "topic_id": row["topic_id"],
        "qtype": row["qtype"],
        "prompt": row["prompt"],
        "payload": json.loads(row["payload_json"]),
        "explanation": row["explanation"],
        "hint": row["hint"],
        "source": row["source"],
        "ref": row["ref"],
        "tags": json.loads(row["tags_json"]) if row["tags_json"] else [],
        "content_hash": row["content_hash"],
        "answer_hash": row["answer_hash"],
        "sort_order": int(row["sort_order"]),
        "is_starred": bool(row["is_starred"]),
        "is_flagged": bool(row["is_flagged"]),
        "status": row["status"],
        "archived_at": row["archived_at"],
        "trashed_at": row["trashed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _validate_payload(qtype: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("Question payload must be a dict")
    normalized = dict(payload)
    if qtype == "mcq":
        options = normalized.get("options")
        answer = normalized.get("answer")
        if not isinstance(options, list) or len(options) < 2:
            raise ValueError("MCQ requires at least 2 options")
        if not isinstance(answer, int) or not (0 <= answer < len(options)):
            raise ValueError("MCQ answer index is out of range")
        normalized.setdefault("option_feedback", {})
    elif qtype == "multi":
        options = normalized.get("options")
        answers = normalized.get("answers")
        if not isinstance(options, list) or len(options) < 2:
            raise ValueError("Multi-select requires at least 2 options")
        if not isinstance(answers, list) or not answers:
            raise ValueError("Multi-select requires at least one correct answer index")
        for idx in answers:
            if not isinstance(idx, int) or not (0 <= idx < len(options)):
                raise ValueError(f"Multi-select answer index {idx!r} out of range")
        normalized.setdefault("option_feedback", {})
    elif qtype == "tf":
        if not isinstance(normalized.get("answer"), bool):
            raise ValueError("True/False question requires a boolean 'answer'")
        normalized.setdefault("option_feedback", {})
    elif qtype == "short":
        accepted = normalized.get("accepted")
        if not isinstance(accepted, list) or not accepted:
            raise ValueError("Short-answer question requires a non-empty 'accepted' list")
    elif qtype == "order":
        items = normalized.get("items")
        if not isinstance(items, list) or len(items) < 2:
            raise ValueError("Ordering question requires at least 2 'items'")
    elif qtype == "flash":
        bullets = normalized.get("bullets")
        if not isinstance(bullets, list) or not bullets:
            raise ValueError("Flashcard requires a non-empty 'bullets' list")
    return normalized


class QuestionRepository:
    """Data access for StudyDrill questions, search, duplicate checks, tags, and bulk moves."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    def get_question(self, question_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM questions WHERE id = ?;", (question_id,))
        return _row_to_question(row) if row is not None else None

    def get_questions_by_ids(self, question_ids: Sequence[str]) -> list[dict[str, Any]]:
        if not question_ids:
            return []
        placeholders = ",".join("?" for _ in question_ids)
        rows = self._db.fetchall(
            f"SELECT * FROM questions WHERE id IN ({placeholders});",
            list(question_ids),
        )
        by_id = {row["id"]: _row_to_question(row) for row in rows}
        return [by_id[qid] for qid in question_ids if qid in by_id]

    def list_questions(
        self,
        *,
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
        qtype: str | None = None,
        source: str | None = None,
        status: str | None = "active",
        starred_only: bool = False,
        flagged_only: bool = False,
        tag: str | None = None,
        search_query: str | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        clean_status = _validate_status(status) if status is not None else None

        if subject_id is not None:
            clauses.append("q.subject_id = ?")
            params.append(subject_id)
        if chapter_id is not None:
            clauses.append("q.chapter_id = ?")
            params.append(chapter_id)
        if topic_id is not None:
            clauses.append("q.topic_id = ?")
            params.append(topic_id)
        if qtype is not None:
            clauses.append("q.qtype = ?")
            params.append(_validate_qtype(qtype))
        if source is not None:
            clauses.append("q.source = ?")
            params.append(source)
        if clean_status is not None:
            clauses.append("q.status = ?")
            params.append(clean_status)
            if clean_status == "active":
                clauses.append("s.status = 'active'")
                clauses.append("c.status = 'active'")
                clauses.append("(t.id IS NULL OR t.status = 'active')")
        if starred_only:
            clauses.append("q.is_starred = 1")
        if flagged_only:
            clauses.append("q.is_flagged = 1")
        if tag:
            clauses.append("q.tags_json LIKE ?")
            params.append(f'%"{tag}"%')
        if search_query and search_query.strip():
            like_term = f"%{search_query.strip()}%"
            clauses.append(
                "(q.prompt LIKE ? OR q.explanation LIKE ? OR q.ref LIKE ? OR q.payload_json LIKE ?)"
            )
            params.extend([like_term, like_term, like_term, like_term])

        join_sql = (
            "JOIN subjects s ON s.id = q.subject_id "
            "JOIN chapters c ON c.id = q.chapter_id "
            "LEFT JOIN topics t ON t.id = q.topic_id "
            if clean_status == "active"
            else ""
        )
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT q.* FROM questions q {join_sql}{where_sql} ORDER BY q.sort_order ASC, q.id ASC"
        if limit is not None:
            sql += " LIMIT ? OFFSET ?"
            params.extend([int(limit), max(0, int(offset))])
        sql += ";"

        rows = self._db.fetchall(sql, params)
        return [_row_to_question(r) for r in rows]

    def count_questions(
        self,
        *,
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
        status: str | None = "active",
    ) -> int:
        clauses: list[str] = []
        params: list[Any] = []
        clean_status = _validate_status(status) if status is not None else None
        if subject_id is not None:
            clauses.append("q.subject_id = ?")
            params.append(subject_id)
        if chapter_id is not None:
            clauses.append("q.chapter_id = ?")
            params.append(chapter_id)
        if topic_id is not None:
            clauses.append("q.topic_id = ?")
            params.append(topic_id)
        if clean_status is not None:
            clauses.append("q.status = ?")
            params.append(clean_status)
            if clean_status == "active":
                clauses.append("s.status = 'active'")
                clauses.append("c.status = 'active'")
                clauses.append("(t.id IS NULL OR t.status = 'active')")
        join_sql = (
            "JOIN subjects s ON s.id = q.subject_id "
            "JOIN chapters c ON c.id = q.chapter_id "
            "LEFT JOIN topics t ON t.id = q.topic_id "
            if clean_status == "active"
            else ""
        )
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        return int(self._db.scalar(f"SELECT COUNT(*) FROM questions q {join_sql}{where_sql};", params, default=0))

    def create_question(
        self,
        *,
        subject_id: str,
        chapter_id: str,
        qtype: str,
        prompt: str,
        payload: dict[str, Any],
        question_id: str | None = None,
        topic_id: str | None = None,
        explanation: str = "",
        hint: str = "",
        source: str = "Mine",
        ref: str = "",
        tags: Sequence[str] | None = None,
        sort_order: int | None = None,
        is_starred: bool = False,
        is_flagged: bool = False,
    ) -> dict[str, Any]:
        clean_type = _validate_qtype(qtype)
        clean_prompt = prompt.strip()
        if not clean_prompt:
            raise ValueError("Question prompt must not be empty")
        validated_payload = _validate_payload(clean_type, payload)

        qid = (question_id or f"{chapter_id}-q-{uuid.uuid4().hex[:8]}").strip()
        now = _utc_now()
        clean_tags = [str(t).strip() for t in (tags or []) if str(t).strip()]
        content_hash = compute_content_hash(clean_type, clean_prompt)
        answer_hash = compute_answer_hash(clean_type, validated_payload)

        with self._db.transaction() as conn:
            order = (
                int(sort_order)
                if sort_order is not None
                else int(
                    conn.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM questions WHERE chapter_id = ?;",
                        (chapter_id,),
                    ).fetchone()[0]
                )
            )
            conn.execute(
                """
                INSERT INTO questions (
                    id, subject_id, chapter_id, topic_id, qtype, prompt,
                    payload_json, explanation, hint, source, ref, tags_json,
                    content_hash, answer_hash, sort_order, is_starred, is_flagged,
                    status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);
                """,
                (
                    qid,
                    subject_id,
                    chapter_id,
                    topic_id,
                    clean_type,
                    clean_prompt,
                    json.dumps(validated_payload, ensure_ascii=False),
                    explanation.strip(),
                    hint.strip(),
                    source.strip(),
                    ref.strip(),
                    json.dumps(clean_tags, ensure_ascii=False),
                    content_hash,
                    answer_hash,
                    order,
                    1 if is_starred else 0,
                    1 if is_flagged else 0,
                    now,
                    now,
                ),
            )

        created = self.get_question(qid)
        assert created is not None
        return created

    def update_question(self, question_id: str, **fields: Any) -> dict[str, Any]:
        existing = self.get_question(question_id)
        if existing is None:
            raise KeyError(f"Question not found: {question_id!r}")

        new_qtype = _validate_qtype(str(fields["qtype"])) if "qtype" in fields else existing["qtype"]
        new_prompt = str(fields["prompt"]).strip() if "prompt" in fields else existing["prompt"]
        if not new_prompt:
            raise ValueError("Question prompt must not be empty")
        new_payload = (
            _validate_payload(new_qtype, fields["payload"])
            if "payload" in fields
            else _validate_payload(new_qtype, existing["payload"])
        )

        updates: dict[str, Any] = {
            "qtype": new_qtype,
            "prompt": new_prompt,
            "payload_json": json.dumps(new_payload, ensure_ascii=False),
            "content_hash": compute_content_hash(new_qtype, new_prompt),
            "answer_hash": compute_answer_hash(new_qtype, new_payload),
            "updated_at": _utc_now(),
        }

        passthrough = (
            "subject_id",
            "chapter_id",
            "topic_id",
            "explanation",
            "hint",
            "source",
            "ref",
            "sort_order",
        )
        for key in passthrough:
            if key in fields:
                updates[key] = fields[key]
        if "tags" in fields:
            clean_tags = [str(t).strip() for t in (fields["tags"] or []) if str(t).strip()]
            updates["tags_json"] = json.dumps(clean_tags, ensure_ascii=False)
        if "is_starred" in fields:
            updates["is_starred"] = 1 if fields["is_starred"] else 0
        if "is_flagged" in fields:
            updates["is_flagged"] = 1 if fields["is_flagged"] else 0

        assignments = ", ".join(f"{col} = ?" for col in updates)
        params = [*updates.values(), question_id]
        with self._db.transaction() as conn:
            conn.execute(f"UPDATE questions SET {assignments} WHERE id = ?;", params)

        updated = self.get_question(question_id)
        assert updated is not None
        return updated

    def set_flags(
        self,
        question_id: str,
        *,
        is_starred: bool | None = None,
        is_flagged: bool | None = None,
    ) -> dict[str, Any]:
        fields: dict[str, Any] = {}
        if is_starred is not None:
            fields["is_starred"] = is_starred
        if is_flagged is not None:
            fields["is_flagged"] = is_flagged
        return self.update_question(question_id, **fields)

    def move_questions(
        self,
        question_ids: Sequence[str],
        *,
        target_subject_id: str,
        target_chapter_id: str,
        target_topic_id: str | None = None,
    ) -> int:
        """Atomically reassign questions to a target chapter (and optional topic)."""
        if not question_ids:
            return 0
        now = _utc_now()
        placeholders = ",".join("?" for _ in question_ids)
        with self._db.transaction() as conn:
            cur = conn.execute(
                f"""
                UPDATE questions
                SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                WHERE id IN ({placeholders});
                """,
                [target_subject_id, target_chapter_id, target_topic_id, now, *question_ids],
            )
            return int(cur.rowcount)

    def set_questions_status(self, question_ids: Sequence[str], status: str) -> int:
        if not question_ids:
            return 0
        clean = _validate_status(status)
        now = _utc_now()
        archived_at = now if clean == "archived" else None
        trashed_at = now if clean == "trashed" else None
        placeholders = ",".join("?" for _ in question_ids)
        with self._db.transaction() as conn:
            cur = conn.execute(
                f"""
                UPDATE questions
                SET status = ?, archived_at = ?, trashed_at = ?, updated_at = ?
                WHERE id IN ({placeholders});
                """,
                [clean, archived_at, trashed_at, now, *question_ids],
            )
            return int(cur.rowcount)

    def purge_questions(self, question_ids: Sequence[str]) -> int:
        if not question_ids:
            return 0
        placeholders = ",".join("?" for _ in question_ids)
        with self._db.transaction() as conn:
            cur = conn.execute(
                f"DELETE FROM questions WHERE id IN ({placeholders});",
                list(question_ids),
            )
            return int(cur.rowcount)

    def find_duplicates(
        self,
        qtype: str,
        prompt: str,
        *,
        chapter_id: str | None = None,
        exclude_question_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """Detect existing non-trashed questions matching normalized ``(qtype, prompt)``."""
        digest = compute_content_hash(qtype, prompt)
        clauses = ["content_hash = ?", "status != 'trashed'"]
        params: list[Any] = [digest]
        if chapter_id is not None:
            clauses.append("chapter_id = ?")
            params.append(chapter_id)
        if exclude_question_id is not None:
            clauses.append("id != ?")
            params.append(exclude_question_id)

        rows = self._db.fetchall(
            f"SELECT * FROM questions WHERE {' AND '.join(clauses)} ORDER BY id ASC;",
            params,
        )
        return [_row_to_question(r) for r in rows]

    def reorder_questions(self, chapter_id: str, ordered_question_ids: Sequence[str]) -> None:
        now = _utc_now()
        with self._db.transaction() as conn:
            for idx, qid in enumerate(ordered_question_ids):
                conn.execute(
                    """
                    UPDATE questions
                    SET sort_order = ?, updated_at = ?
                    WHERE id = ? AND chapter_id = ?;
                    """,
                    (idx, now, qid, chapter_id),
                )
