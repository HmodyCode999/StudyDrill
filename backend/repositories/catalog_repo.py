"""Catalog repository managing subjects, chapters, topics, ordering, and archive/trash lifecycle."""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager

VALID_STATUSES = frozenset({"active", "archived", "trashed"})
_SLUG_INVALID_RE = re.compile(r"[^a-z0-9_-]+")


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _validate_status(status: str) -> str:
    clean = status.strip().lower()
    if clean not in VALID_STATUSES:
        raise ValueError(f"Invalid lifecycle status {status!r}; expected one of {sorted(VALID_STATUSES)}")
    return clean


def _slugify(raw: str, prefix: str = "item") -> str:
    slug = _SLUG_INVALID_RE.sub("-", raw.strip().lower()).strip("-_")
    return slug or f"{prefix}-{uuid.uuid4().hex[:8]}"


def _row_to_subject(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "name_en": row["name_en"],
        "code": row["code"],
        "description": row["description"],
        "icon": row["icon"],
        "color": row["color"],
        "exam_date": row["exam_date"],
        "sort_order": int(row["sort_order"]),
        "status": row["status"],
        "archived_at": row["archived_at"],
        "trashed_at": row["trashed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _row_to_chapter(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "subject_id": row["subject_id"],
        "num": int(row["num"]),
        "name": row["name"],
        "name_en": row["name_en"],
        "description": row["description"],
        "meta": json.loads(row["meta_json"]) if row["meta_json"] else {},
        "sort_order": int(row["sort_order"]),
        "status": row["status"],
        "archived_at": row["archived_at"],
        "trashed_at": row["trashed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _row_to_topic(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "chapter_id": row["chapter_id"],
        "slug": row["slug"],
        "title": row["title"],
        "sort_order": int(row["sort_order"]),
        "status": row["status"],
        "archived_at": row["archived_at"],
        "trashed_at": row["trashed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


class CatalogRepository:
    """CRUD, ordering, and lifecycle operations for subjects, chapters, and topics."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Subjects
    # ------------------------------------------------------------------

    def list_subjects(self, *, status: str | None = "active") -> list[dict[str, Any]]:
        if status is None:
            rows = self._db.fetchall(
                "SELECT * FROM subjects ORDER BY sort_order ASC, created_at ASC, id ASC;"
            )
        else:
            clean = _validate_status(status)
            rows = self._db.fetchall(
                """
                SELECT * FROM subjects
                WHERE status = ?
                ORDER BY sort_order ASC, created_at ASC, id ASC;
                """,
                (clean,),
            )
        return [_row_to_subject(r) for r in rows]

    def get_subject(self, subject_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM subjects WHERE id = ?;", (subject_id,))
        return _row_to_subject(row) if row is not None else None

    def create_subject(
        self,
        *,
        name: str,
        subject_id: str | None = None,
        name_en: str = "",
        code: str = "",
        description: str = "",
        icon: str = "book",
        color: str = "#6366f1",
        exam_date: str | None = None,
        sort_order: int | None = None,
    ) -> dict[str, Any]:
        clean_name = name.strip()
        if not clean_name:
            raise ValueError("Subject name must not be empty")

        base_sid = (subject_id or _slugify(name_en or clean_name, "sub")).strip()
        now = _utc_now()
        with self._db.transaction() as conn:
            sid = base_sid
            if subject_id is None:
                while conn.execute("SELECT 1 FROM subjects WHERE id = ?;", (sid,)).fetchone() is not None:
                    sid = f"{base_sid}-{uuid.uuid4().hex[:6]}"
            order = (
                int(sort_order)
                if sort_order is not None
                else int(conn.execute("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM subjects;").fetchone()[0])
            )
            conn.execute(
                """
                INSERT INTO subjects (
                    id, name, name_en, code, description, icon, color, exam_date,
                    sort_order, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);
                """,
                (
                    sid,
                    clean_name,
                    name_en.strip(),
                    code.strip(),
                    description.strip(),
                    icon.strip() or "book",
                    color.strip() or "#6366f1",
                    exam_date,
                    order,
                    now,
                    now,
                ),
            )
        created = self.get_subject(sid)
        assert created is not None
        return created

    def update_subject(self, subject_id: str, **fields: Any) -> dict[str, Any]:
        allowed = {"name", "name_en", "code", "description", "icon", "color", "exam_date", "sort_order"}
        updates = {k: v for k, v in fields.items() if k in allowed}
        if not updates:
            existing = self.get_subject(subject_id)
            if existing is None:
                raise KeyError(f"Subject not found: {subject_id!r}")
            return existing
        if "name" in updates and not str(updates["name"]).strip():
            raise ValueError("Subject name must not be empty")

        updates["updated_at"] = _utc_now()
        assignments = ", ".join(f"{col} = ?" for col in updates)
        params = [*updates.values(), subject_id]
        with self._db.transaction() as conn:
            cur = conn.execute(f"UPDATE subjects SET {assignments} WHERE id = ?;", params)
            if cur.rowcount == 0:
                raise KeyError(f"Subject not found: {subject_id!r}")
        updated = self.get_subject(subject_id)
        assert updated is not None
        return updated

    def set_subject_status(self, subject_id: str, status: str) -> dict[str, Any]:
        clean = _validate_status(status)
        now = _utc_now()
        archived_at = now if clean == "archived" else None
        trashed_at = now if clean == "trashed" else None
        with self._db.transaction() as conn:
            cur = conn.execute(
                """
                UPDATE subjects
                SET status = ?, archived_at = ?, trashed_at = ?, updated_at = ?
                WHERE id = ?;
                """,
                (clean, archived_at, trashed_at, now, subject_id),
            )
            if cur.rowcount == 0:
                raise KeyError(f"Subject not found: {subject_id!r}")
        updated = self.get_subject(subject_id)
        assert updated is not None
        return updated

    def reorder_subjects(self, ordered_subject_ids: Sequence[str]) -> None:
        now = _utc_now()
        with self._db.transaction() as conn:
            for idx, sid in enumerate(ordered_subject_ids):
                conn.execute(
                    "UPDATE subjects SET sort_order = ?, updated_at = ? WHERE id = ?;",
                    (idx, now, sid),
                )

    def purge_subject(self, subject_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM subjects WHERE id = ?;", (subject_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Chapters
    # ------------------------------------------------------------------

    def list_chapters(
        self,
        subject_id: str | None = None,
        *,
        status: str | None = "active",
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if subject_id is not None:
            clauses.append("subject_id = ?")
            params.append(subject_id)
        if status is not None:
            clauses.append("status = ?")
            params.append(_validate_status(status))
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self._db.fetchall(
            f"SELECT * FROM chapters {where_sql} ORDER BY sort_order ASC, num ASC, id ASC;",
            params,
        )
        return [_row_to_chapter(r) for r in rows]

    def get_chapter(self, chapter_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM chapters WHERE id = ?;", (chapter_id,))
        return _row_to_chapter(row) if row is not None else None

    def create_chapter(
        self,
        *,
        subject_id: str,
        name: str,
        chapter_id: str | None = None,
        num: int | None = None,
        name_en: str = "",
        description: str = "",
        meta: dict[str, Any] | None = None,
        sort_order: int | None = None,
    ) -> dict[str, Any]:
        clean_name = name.strip()
        if not clean_name:
            raise ValueError("Chapter name must not be empty")

        base_cid = (chapter_id or f"{subject_id}-{_slugify(name_en or clean_name, 'ch')}").strip()
        now = _utc_now()
        meta_json = json.dumps(meta if isinstance(meta, dict) else {}, ensure_ascii=False)

        with self._db.transaction() as conn:
            cid = base_cid
            if chapter_id is None:
                while conn.execute("SELECT 1 FROM chapters WHERE id = ?;", (cid,)).fetchone() is not None:
                    cid = f"{base_cid}-{uuid.uuid4().hex[:6]}"
            order = (
                int(sort_order)
                if sort_order is not None
                else int(
                    conn.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM chapters WHERE subject_id = ?;",
                        (subject_id,),
                    ).fetchone()[0]
                )
            )
            chapter_num = int(num) if num is not None else order + 1
            conn.execute(
                """
                INSERT INTO chapters (
                    id, subject_id, num, name, name_en, description, meta_json,
                    sort_order, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);
                """,
                (
                    cid,
                    subject_id,
                    chapter_num,
                    clean_name,
                    name_en.strip(),
                    description.strip(),
                    meta_json,
                    order,
                    now,
                    now,
                ),
            )
        created = self.get_chapter(cid)
        assert created is not None
        return created

    def update_chapter(self, chapter_id: str, **fields: Any) -> dict[str, Any]:
        allowed = {"subject_id", "num", "name", "name_en", "description", "meta", "sort_order"}
        updates: dict[str, Any] = {}
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key == "meta":
                updates["meta_json"] = json.dumps(value if isinstance(value, dict) else {}, ensure_ascii=False)
            else:
                updates[key] = value
        if not updates:
            existing = self.get_chapter(chapter_id)
            if existing is None:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
            return existing
        if "name" in updates and not str(updates["name"]).strip():
            raise ValueError("Chapter name must not be empty")

        updates["updated_at"] = _utc_now()
        assignments = ", ".join(f"{col} = ?" for col in updates)
        params = [*updates.values(), chapter_id]
        with self._db.transaction() as conn:
            cur = conn.execute(f"UPDATE chapters SET {assignments} WHERE id = ?;", params)
            if cur.rowcount == 0:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
        updated = self.get_chapter(chapter_id)
        assert updated is not None
        return updated

    def set_chapter_status(self, chapter_id: str, status: str) -> dict[str, Any]:
        clean = _validate_status(status)
        now = _utc_now()
        archived_at = now if clean == "archived" else None
        trashed_at = now if clean == "trashed" else None
        with self._db.transaction() as conn:
            cur = conn.execute(
                """
                UPDATE chapters
                SET status = ?, archived_at = ?, trashed_at = ?, updated_at = ?
                WHERE id = ?;
                """,
                (clean, archived_at, trashed_at, now, chapter_id),
            )
            if cur.rowcount == 0:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
        updated = self.get_chapter(chapter_id)
        assert updated is not None
        return updated

    def reorder_chapters(self, subject_id: str, ordered_chapter_ids: Sequence[str]) -> None:
        now = _utc_now()
        with self._db.transaction() as conn:
            for idx, cid in enumerate(ordered_chapter_ids):
                conn.execute(
                    """
                    UPDATE chapters
                    SET sort_order = ?, updated_at = ?
                    WHERE id = ? AND subject_id = ?;
                    """,
                    (idx, now, cid, subject_id),
                )

    def purge_chapter(self, chapter_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM chapters WHERE id = ?;", (chapter_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Topics (chapter-scoped slug uniqueness)
    # ------------------------------------------------------------------

    def list_topics(
        self,
        chapter_id: str | None = None,
        *,
        status: str | None = "active",
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if chapter_id is not None:
            clauses.append("chapter_id = ?")
            params.append(chapter_id)
        if status is not None:
            clauses.append("status = ?")
            params.append(_validate_status(status))
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self._db.fetchall(
            f"SELECT * FROM topics {where_sql} ORDER BY sort_order ASC, id ASC;",
            params,
        )
        return [_row_to_topic(r) for r in rows]

    def get_topic(self, topic_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM topics WHERE id = ?;", (topic_id,))
        return _row_to_topic(row) if row is not None else None

    def get_topic_by_slug(self, chapter_id: str, slug: str) -> dict[str, Any] | None:
        row = self._db.fetchone(
            "SELECT * FROM topics WHERE chapter_id = ? AND slug = ?;",
            (chapter_id, slug),
        )
        return _row_to_topic(row) if row is not None else None

    def create_topic(
        self,
        *,
        chapter_id: str,
        title: str,
        slug: str | None = None,
        topic_id: str | None = None,
        sort_order: int | None = None,
    ) -> dict[str, Any]:
        clean_title = title.strip()
        if not clean_title:
            raise ValueError("Topic title must not be empty")

        resolved_slug = _slugify(slug or clean_title, "topic")
        now = _utc_now()

        with self._db.transaction() as conn:
            if topic_id is not None:
                tid = topic_id.strip()
            else:
                candidate = resolved_slug
                exists = conn.execute("SELECT 1 FROM topics WHERE id = ?;", (candidate,)).fetchone()
                tid = f"{chapter_id}:{resolved_slug}" if exists is not None else candidate
                while conn.execute("SELECT 1 FROM topics WHERE id = ?;", (tid,)).fetchone() is not None:
                    tid = f"{chapter_id}:{resolved_slug}-{uuid.uuid4().hex[:6]}"

            order = (
                int(sort_order)
                if sort_order is not None
                else int(
                    conn.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM topics WHERE chapter_id = ?;",
                        (chapter_id,),
                    ).fetchone()[0]
                )
            )
            conn.execute(
                """
                INSERT INTO topics (
                    id, chapter_id, slug, title, sort_order,
                    status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, 'active', ?, ?);
                """,
                (tid, chapter_id, resolved_slug, clean_title, order, now, now),
            )
        created = self.get_topic(tid)
        assert created is not None
        return created

    def update_topic(self, topic_id: str, **fields: Any) -> dict[str, Any]:
        allowed = {"chapter_id", "slug", "title", "sort_order"}
        updates = {k: v for k, v in fields.items() if k in allowed}
        if not updates:
            existing = self.get_topic(topic_id)
            if existing is None:
                raise KeyError(f"Topic not found: {topic_id!r}")
            return existing
        if "title" in updates and not str(updates["title"]).strip():
            raise ValueError("Topic title must not be empty")
        if "slug" in updates:
            updates["slug"] = _slugify(str(updates["slug"]), "topic")

        updates["updated_at"] = _utc_now()
        assignments = ", ".join(f"{col} = ?" for col in updates)
        params = [*updates.values(), topic_id]
        with self._db.transaction() as conn:
            cur = conn.execute(f"UPDATE topics SET {assignments} WHERE id = ?;", params)
            if cur.rowcount == 0:
                raise KeyError(f"Topic not found: {topic_id!r}")
        updated = self.get_topic(topic_id)
        assert updated is not None
        return updated

    def set_topic_status(self, topic_id: str, status: str) -> dict[str, Any]:
        clean = _validate_status(status)
        now = _utc_now()
        archived_at = now if clean == "archived" else None
        trashed_at = now if clean == "trashed" else None
        with self._db.transaction() as conn:
            cur = conn.execute(
                """
                UPDATE topics
                SET status = ?, archived_at = ?, trashed_at = ?, updated_at = ?
                WHERE id = ?;
                """,
                (clean, archived_at, trashed_at, now, topic_id),
            )
            if cur.rowcount == 0:
                raise KeyError(f"Topic not found: {topic_id!r}")
        updated = self.get_topic(topic_id)
        assert updated is not None
        return updated

    def reorder_topics(self, chapter_id: str, ordered_topic_ids: Sequence[str]) -> None:
        now = _utc_now()
        with self._db.transaction() as conn:
            for idx, tid in enumerate(ordered_topic_ids):
                conn.execute(
                    """
                    UPDATE topics
                    SET sort_order = ?, updated_at = ?
                    WHERE id = ? AND chapter_id = ?;
                    """,
                    (idx, now, tid, chapter_id),
                )

    def purge_topic(self, topic_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM topics WHERE id = ?;", (topic_id,))
            return cur.rowcount > 0

    def get_catalog_counts(self) -> dict[str, int]:
        """Return total active row counts across subjects, chapters, topics, primers, glossary, and questions."""
        return {
            "subjects": int(self._db.scalar("SELECT COUNT(*) FROM subjects WHERE status = 'active';", default=0)),
            "chapters": int(
                self._db.scalar(
                    """
                    SELECT COUNT(*) FROM chapters c
                    JOIN subjects s ON s.id = c.subject_id
                    WHERE c.status = 'active' AND s.status = 'active';
                    """,
                    default=0,
                )
            ),
            "topics": int(
                self._db.scalar(
                    """
                    SELECT COUNT(*) FROM topics t
                    JOIN chapters c ON c.id = t.chapter_id
                    JOIN subjects s ON s.id = c.subject_id
                    WHERE t.status = 'active' AND c.status = 'active' AND s.status = 'active';
                    """,
                    default=0,
                )
            ),
            "primers": int(
                self._db.scalar(
                    """
                    SELECT COUNT(*) FROM topic_primers tp
                    JOIN topics t ON t.id = tp.topic_id
                    JOIN chapters c ON c.id = t.chapter_id
                    JOIN subjects s ON s.id = c.subject_id
                    WHERE t.status = 'active' AND c.status = 'active' AND s.status = 'active';
                    """,
                    default=0,
                )
            ),
            "glossary_terms": int(
                self._db.scalar(
                    """
                    SELECT COUNT(*) FROM glossary_terms g
                    JOIN subjects s ON s.id = g.subject_id
                    JOIN chapters c ON c.id = g.chapter_id
                    LEFT JOIN topics t ON t.id = g.topic_id
                    WHERE g.status = 'active'
                      AND s.status = 'active'
                      AND c.status = 'active'
                      AND (t.id IS NULL OR t.status = 'active');
                    """,
                    default=0,
                )
            ),
            "questions": int(
                self._db.scalar(
                    """
                    SELECT COUNT(*) FROM questions q
                    JOIN subjects s ON s.id = q.subject_id
                    JOIN chapters c ON c.id = q.chapter_id
                    LEFT JOIN topics t ON t.id = q.topic_id
                    WHERE q.status = 'active'
                      AND s.status = 'active'
                      AND c.status = 'active'
                      AND (t.id IS NULL OR t.status = 'active');
                    """,
                    default=0,
                )
            ),
        }
