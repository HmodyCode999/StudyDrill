"""Glossary and topic primer repository."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager
from backend.repositories.catalog_repo import VALID_STATUSES

VALID_GLOSSARY_SOURCES = frozenset({"explicit", "custom", "sdtf"})


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _validate_status(status: str) -> str:
    clean = status.strip().lower()
    if clean not in VALID_STATUSES:
        raise ValueError(f"Invalid lifecycle status {status!r}")
    return clean


def _row_to_primer(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "topic_id": row["topic_id"],
        "summary": row["summary"],
        "points": json.loads(row["points_json"]) if row["points_json"] else [],
        "compare": json.loads(row["compare_json"]) if row["compare_json"] else [],
        "updated_at": row["updated_at"],
    }


def _row_to_glossary_term(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "subject_id": row["subject_id"],
        "chapter_id": row["chapter_id"],
        "topic_id": row["topic_id"],
        "term": row["term"],
        "ar": row["ar"],
        "definition": row["definition"],
        "example": row["example"],
        "source": row["source"],
        "sort_order": int(row["sort_order"]),
        "status": row["status"],
        "archived_at": row["archived_at"],
        "trashed_at": row["trashed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


class GlossaryRepository:
    """Manages topic primers (summaries/points/comparisons) and chapter glossary terms."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Topic Primers
    # ------------------------------------------------------------------

    def get_primer(self, topic_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone(
            "SELECT * FROM topic_primers WHERE topic_id = ?;",
            (topic_id,),
        )
        return _row_to_primer(row) if row is not None else None

    def list_primers_for_chapter(self, chapter_id: str) -> list[dict[str, Any]]:
        rows = self._db.fetchall(
            """
            SELECT tp.*
            FROM topic_primers tp
            INNER JOIN topics t ON t.id = tp.topic_id
            WHERE t.chapter_id = ? AND t.status = 'active'
            ORDER BY t.sort_order ASC, t.id ASC;
            """,
            (chapter_id,),
        )
        return [_row_to_primer(r) for r in rows]

    def upsert_primer(
        self,
        topic_id: str,
        *,
        summary: str = "",
        points: list[dict[str, Any]] | None = None,
        compare: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        points_json = json.dumps(points if points is not None else [], ensure_ascii=False)
        compare_json = json.dumps(compare if compare is not None else [], ensure_ascii=False)

        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO topic_primers (topic_id, summary, points_json, compare_json, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(topic_id) DO UPDATE SET
                    summary = excluded.summary,
                    points_json = excluded.points_json,
                    compare_json = excluded.compare_json,
                    updated_at = excluded.updated_at;
                """,
                (topic_id, summary.strip(), points_json, compare_json, now),
            )
        result = self.get_primer(topic_id)
        assert result is not None
        return result

    def delete_primer(self, topic_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM topic_primers WHERE topic_id = ?;", (topic_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Glossary Terms
    # ------------------------------------------------------------------

    def get_term(self, term_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM glossary_terms WHERE id = ?;", (term_id,))
        return _row_to_glossary_term(row) if row is not None else None

    def list_terms(
        self,
        *,
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
        status: str | None = "active",
        search_query: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        clean_status = _validate_status(status) if status is not None else None
        if subject_id is not None:
            clauses.append("g.subject_id = ?")
            params.append(subject_id)
        if chapter_id is not None:
            clauses.append("g.chapter_id = ?")
            params.append(chapter_id)
        if topic_id is not None:
            clauses.append("g.topic_id = ?")
            params.append(topic_id)
        if clean_status is not None:
            clauses.append("g.status = ?")
            params.append(clean_status)
            if clean_status == "active":
                clauses.append("s.status = 'active'")
                clauses.append("c.status = 'active'")
                clauses.append("(t.id IS NULL OR t.status = 'active')")
        if search_query and search_query.strip():
            q = f"%{search_query.strip()}%"
            clauses.append("(g.term LIKE ? OR g.ar LIKE ? OR g.definition LIKE ?)")
            params.extend([q, q, q])

        join_sql = (
            "JOIN subjects s ON s.id = g.subject_id "
            "JOIN chapters c ON c.id = g.chapter_id "
            "LEFT JOIN topics t ON t.id = g.topic_id "
            if clean_status == "active"
            else ""
        )
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self._db.fetchall(
            f"SELECT g.* FROM glossary_terms g {join_sql}{where_sql} ORDER BY g.sort_order ASC, g.term COLLATE NOCASE ASC;",
            params,
        )
        return [_row_to_glossary_term(r) for r in rows]

    def upsert_term(
        self,
        *,
        subject_id: str,
        chapter_id: str,
        term: str,
        ar: str = "",
        definition: str = "",
        example: str = "",
        topic_id: str | None = None,
        source: str = "custom",
        term_id: str | None = None,
    ) -> dict[str, Any]:
        clean_term = term.strip()
        if not clean_term:
            raise ValueError("Glossary term must not be empty")
        clean_source = source.strip().lower()
        if clean_source not in VALID_GLOSSARY_SOURCES:
            raise ValueError(f"Invalid glossary source {source!r}")

        now = _utc_now()
        with self._db.transaction() as conn:
            existing = conn.execute(
                "SELECT id FROM glossary_terms WHERE chapter_id = ? AND term = ?;",
                (chapter_id, clean_term),
            ).fetchone()
            if existing is not None:
                gid = str(existing["id"])
                conn.execute(
                    """
                    UPDATE glossary_terms
                    SET topic_id = ?, ar = ?, definition = ?, example = ?,
                        source = ?, status = 'active', archived_at = NULL,
                        trashed_at = NULL, updated_at = ?
                    WHERE id = ?;
                    """,
                    (
                        topic_id,
                        ar.strip(),
                        definition.strip(),
                        example.strip(),
                        clean_source,
                        now,
                        gid,
                    ),
                )
            else:
                gid = (term_id or f"{chapter_id}-gloss-{uuid.uuid4().hex[:8]}").strip()
                order = int(
                    conn.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM glossary_terms WHERE chapter_id = ?;",
                        (chapter_id,),
                    ).fetchone()[0]
                )
                conn.execute(
                    """
                    INSERT INTO glossary_terms (
                        id, subject_id, chapter_id, topic_id, term, ar, definition,
                        example, source, sort_order, status, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);
                    """,
                    (
                        gid,
                        subject_id,
                        chapter_id,
                        topic_id,
                        clean_term,
                        ar.strip(),
                        definition.strip(),
                        example.strip(),
                        clean_source,
                        order,
                        now,
                        now,
                    ),
                )
        saved = self.get_term(gid)
        assert saved is not None
        return saved

    def set_term_status(self, term_id: str, status: str) -> dict[str, Any]:
        clean = _validate_status(status)
        now = _utc_now()
        archived_at = now if clean == "archived" else None
        trashed_at = now if clean == "trashed" else None
        with self._db.transaction() as conn:
            cur = conn.execute(
                """
                UPDATE glossary_terms
                SET status = ?, archived_at = ?, trashed_at = ?, updated_at = ?
                WHERE id = ?;
                """,
                (clean, archived_at, trashed_at, now, term_id),
            )
            if cur.rowcount == 0:
                raise KeyError(f"Glossary term not found: {term_id!r}")
        updated = self.get_term(term_id)
        assert updated is not None
        return updated

    def delete_term(self, term_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM glossary_terms WHERE id = ?;", (term_id,))
            return cur.rowcount > 0

    def get_chapter_glossary_combined(self, chapter_id: str) -> list[dict[str, Any]]:
        """Combine explicit chapter glossary terms with primer points without duplicates."""
        explicit = self.list_terms(chapter_id=chapter_id, status="active")
        seen = {item["term"].strip().lower() for item in explicit}
        combined: list[dict[str, Any]] = list(explicit)

        for primer in self.list_primers_for_chapter(chapter_id):
            topic_id = primer["topic_id"]
            for point in primer.get("points", []):
                term = str(point.get("term", "")).strip()
                if not term or term.lower() in seen:
                    continue
                seen.add(term.lower())
                combined.append(
                    {
                        "id": f"primer:{topic_id}:{term}",
                        "subject_id": None,
                        "chapter_id": chapter_id,
                        "topic_id": topic_id,
                        "term": term,
                        "ar": str(point.get("ar", "")),
                        "definition": str(point.get("def", "")),
                        "example": str(point.get("example", "")),
                        "source": "primer",
                        "sort_order": len(combined),
                        "status": "active",
                    }
                )
        return combined
