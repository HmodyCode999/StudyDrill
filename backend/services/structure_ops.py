"""Structural catalog operations: reorder, split, merge, bulk move, archive, trash, and safe purge."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager
from backend.repositories.backup_repo import BackupRepository
from backend.repositories.catalog_repo import VALID_STATUSES, CatalogRepository
from backend.repositories.glossary_repo import GlossaryRepository
from backend.repositories.question_repo import QuestionRepository

VALID_ENTITY_TYPES = frozenset({"subject", "chapter", "topic", "question", "glossary_term"})
REORDERABLE_TYPES = frozenset({"subject", "chapter", "topic", "question"})


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _validate_entity_type(entity_type: str) -> str:
    clean = entity_type.strip().lower()
    if clean not in VALID_ENTITY_TYPES:
        raise ValueError(
            f"Unsupported entity_type {entity_type!r}; expected one of {sorted(VALID_ENTITY_TYPES)}"
        )
    return clean


class StructureOpsService:
    """High-level transactional structural operations preserving progress and backup safety."""

    def __init__(
        self,
        db: DatabaseManager,
        *,
        backup_repo: BackupRepository | None = None,
    ) -> None:
        self._db = db
        self._catalog = CatalogRepository(db)
        self._questions = QuestionRepository(db)
        self._glossary = GlossaryRepository(db)
        self._backup = backup_repo or BackupRepository(db)

    # ------------------------------------------------------------------
    # Reordering (sort_order)
    # ------------------------------------------------------------------

    def reorder_entities(
        self,
        entity_type: str,
        ordered_ids: Sequence[str],
        *,
        parent_id: str | None = None,
    ) -> dict[str, Any]:
        """Atomically persist a new ``sort_order`` sequence for subjects, chapters, topics, or questions."""
        clean_type = entity_type.strip().lower()
        if clean_type not in REORDERABLE_TYPES:
            raise ValueError(
                f"Cannot reorder {entity_type!r}; expected one of {sorted(REORDERABLE_TYPES)}"
            )
        ids = [str(i).strip() for i in ordered_ids if str(i).strip()]
        if not ids:
            raise ValueError("ordered_ids must not be empty")

        if clean_type == "subject":
            self._catalog.reorder_subjects(ids)
        elif clean_type == "chapter":
            if not parent_id:
                raise ValueError("parent_id (subject_id) is required to reorder chapters")
            self._catalog.reorder_chapters(parent_id, ids)
        elif clean_type == "topic":
            if not parent_id:
                raise ValueError("parent_id (chapter_id) is required to reorder topics")
            self._catalog.reorder_topics(parent_id, ids)
        elif clean_type == "question":
            if not parent_id:
                raise ValueError("parent_id (chapter_id) is required to reorder questions")
            self._questions.reorder_questions(parent_id, ids)

        return {
            "entity_type": clean_type,
            "parent_id": parent_id,
            "ordered_ids": ids,
            "count": len(ids),
        }

    # ------------------------------------------------------------------
    # Split Chapter & Split Topic (100% progress-preserving)
    # ------------------------------------------------------------------

    def split_chapter(
        self,
        source_chapter_id: str,
        *,
        new_chapter_name: str,
        topic_ids: Sequence[str] | None = None,
        question_ids: Sequence[str] | None = None,
        new_chapter_id: str | None = None,
        new_chapter_name_en: str = "",
        new_chapter_description: str = "",
        new_chapter_num: int | None = None,
        move_related_glossary: bool = True,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Split selected topics and/or questions from a chapter into a brand-new chapter.

        Preserves 100% of ``question_progress``, ``topic_primers``, and related glossary terms
        by updating foreign keys in place inside a single SQLite transaction.
        """
        source = self._catalog.get_chapter(source_chapter_id)
        if source is None:
            raise KeyError(f"Source chapter not found: {source_chapter_id!r}")
        if not new_chapter_name or not new_chapter_name.strip():
            raise ValueError("new_chapter_name must not be empty")

        sel_topic_ids = list(dict.fromkeys(str(t).strip() for t in (topic_ids or []) if str(t).strip()))
        sel_question_ids = list(
            dict.fromkeys(str(q).strip() for q in (question_ids or []) if str(q).strip())
        )
        if not sel_topic_ids and not sel_question_ids:
            raise ValueError("split_chapter requires at least one topic_id or question_id to move")

        # Validate all selected topics belong to source_chapter_id
        for tid in sel_topic_ids:
            t_row = self._catalog.get_topic(tid)
            if t_row is None or t_row["chapter_id"] != source_chapter_id:
                raise ValueError(f"Topic {tid!r} does not belong to chapter {source_chapter_id!r}")

        # Validate all selected questions belong to source_chapter_id
        selected_questions_rows: list[dict[str, Any]] = []
        for qid in sel_question_ids:
            q_row = self._questions.get_question(qid)
            if q_row is None or q_row["chapter_id"] != source_chapter_id:
                raise ValueError(f"Question {qid!r} does not belong to chapter {source_chapter_id!r}")
            selected_questions_rows.append(q_row)

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_split_chapter",
                label=f"Auto snapshot before splitting chapter {source_chapter_id}",
                entity_type="chapter",
                entity_id=source_chapter_id,
            )
            snapshot_id = snap["id"]

        subject_id = str(source["subject_id"])
        insert_order = int(source["sort_order"]) + 1
        now = _utc_now()
        moved_question_ids: list[str] = []
        moved_glossary_ids: list[str] = []
        cloned_topic_ids: list[str] = []

        with self._db.transaction() as conn:
            # Make room right after source chapter
            conn.execute(
                """
                UPDATE chapters
                SET sort_order = sort_order + 1, updated_at = ?
                WHERE subject_id = ? AND sort_order >= ?;
                """,
                (now, subject_id, insert_order),
            )

            new_chapter = self._catalog.create_chapter(
                subject_id=subject_id,
                name=new_chapter_name.strip(),
                chapter_id=new_chapter_id,
                num=new_chapter_num if new_chapter_num is not None else int(source["num"]) + 1,
                name_en=new_chapter_name_en.strip(),
                description=new_chapter_description.strip(),
                sort_order=insert_order,
            )
            new_cid = str(new_chapter["id"])

            # 1. Move selected topics (their topic_primers follow automatically!)
            moved_topic_set = set(sel_topic_ids)
            for idx, tid in enumerate(sel_topic_ids):
                conn.execute(
                    """
                    UPDATE topics
                    SET chapter_id = ?, sort_order = ?, updated_at = ?
                    WHERE id = ?;
                    """,
                    (new_cid, idx, now, tid),
                )

            if sel_topic_ids:
                placeholders = ",".join("?" for _ in sel_topic_ids)
                q_rows = conn.execute(
                    f"""
                    SELECT id FROM questions
                    WHERE chapter_id = ? AND topic_id IN ({placeholders})
                    ORDER BY sort_order ASC, id ASC;
                    """,
                    [source_chapter_id, *sel_topic_ids],
                ).fetchall()
                topic_q_ids = [str(r["id"]) for r in q_rows]
                if topic_q_ids:
                    q_ph = ",".join("?" for _ in topic_q_ids)
                    conn.execute(
                        f"""
                        UPDATE questions
                        SET chapter_id = ?, updated_at = ?
                        WHERE id IN ({q_ph});
                        """,
                        [new_cid, now, *topic_q_ids],
                    )
                    moved_question_ids.extend(topic_q_ids)

                if move_related_glossary:
                    g_rows = conn.execute(
                        f"""
                        SELECT id FROM glossary_terms
                        WHERE chapter_id = ? AND topic_id IN ({placeholders});
                        """,
                        [source_chapter_id, *sel_topic_ids],
                    ).fetchall()
                    g_ids = [str(r["id"]) for r in g_rows]
                    if g_ids:
                        g_ph = ",".join("?" for _ in g_ids)
                        conn.execute(
                            f"""
                            UPDATE glossary_terms
                            SET chapter_id = ?, updated_at = ?
                            WHERE id IN ({g_ph});
                            """,
                            [new_cid, now, *g_ids],
                        )
                        moved_glossary_ids.extend(g_ids)

            # 2. Move any explicitly chosen questions not already moved via topic_ids
            already_moved_q = set(moved_question_ids)
            cloned_topic_map: dict[str, str] = {}
            next_topic_order = len(sel_topic_ids)

            for q_row in selected_questions_rows:
                qid = str(q_row["id"])
                if qid in already_moved_q:
                    continue
                q_tid = q_row.get("topic_id")
                target_tid: str | None = None
                if q_tid is not None:
                    q_tid_str = str(q_tid)
                    if q_tid_str in moved_topic_set:
                        target_tid = q_tid_str
                    elif q_tid_str in cloned_topic_map:
                        target_tid = cloned_topic_map[q_tid_str]
                    else:
                        orig_topic = self._catalog.get_topic(q_tid_str)
                        if orig_topic is not None:
                            cloned = self._catalog.create_topic(
                                chapter_id=new_cid,
                                title=orig_topic["title"],
                                slug=orig_topic["slug"],
                                sort_order=next_topic_order,
                            )
                            next_topic_order += 1
                            cloned_topic_map[q_tid_str] = cloned["id"]
                            cloned_topic_ids.append(cloned["id"])
                            target_tid = cloned["id"]

                conn.execute(
                    """
                    UPDATE questions
                    SET chapter_id = ?, topic_id = ?, updated_at = ?
                    WHERE id = ?;
                    """,
                    (new_cid, target_tid, now, qid),
                )
                moved_question_ids.append(qid)
                already_moved_q.add(qid)

        remaining_count = self._questions.count_questions(chapter_id=source_chapter_id, status="active")
        return {
            "source_chapter_id": source_chapter_id,
            "new_chapter": self._catalog.get_chapter(new_chapter["id"]),
            "moved_topic_ids": sel_topic_ids,
            "cloned_topic_ids": cloned_topic_ids,
            "moved_question_ids": moved_question_ids,
            "moved_question_count": len(moved_question_ids),
            "moved_glossary_ids": moved_glossary_ids,
            "remaining_question_count": remaining_count,
            "snapshot_id": snapshot_id,
        }

    def split_topic(
        self,
        source_topic_id: str,
        *,
        new_topic_title: str,
        question_ids: Sequence[str],
        new_topic_slug: str | None = None,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Split a subset of questions from an existing topic into a new sibling topic in the same chapter."""
        source_topic = self._catalog.get_topic(source_topic_id)
        if source_topic is None:
            raise KeyError(f"Source topic not found: {source_topic_id!r}")
        if not new_topic_title or not new_topic_title.strip():
            raise ValueError("new_topic_title must not be empty")

        sel_q_ids = list(dict.fromkeys(str(q).strip() for q in question_ids if str(q).strip()))
        if not sel_q_ids:
            raise ValueError("split_topic requires at least one question_id")

        chapter_id = str(source_topic["chapter_id"])
        for qid in sel_q_ids:
            q_row = self._questions.get_question(qid)
            if q_row is None or q_row["chapter_id"] != chapter_id:
                raise ValueError(f"Question {qid!r} does not belong to chapter {chapter_id!r}")

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_split_topic",
                label=f"Auto snapshot before splitting topic {source_topic_id}",
                entity_type="topic",
                entity_id=source_topic_id,
            )
            snapshot_id = snap["id"]

        now = _utc_now()
        insert_order = int(source_topic["sort_order"]) + 1
        with self._db.transaction() as conn:
            conn.execute(
                """
                UPDATE topics
                SET sort_order = sort_order + 1, updated_at = ?
                WHERE chapter_id = ? AND sort_order >= ?;
                """,
                (now, chapter_id, insert_order),
            )
            new_topic = self._catalog.create_topic(
                chapter_id=chapter_id,
                title=new_topic_title.strip(),
                slug=new_topic_slug,
                sort_order=insert_order,
            )
            placeholders = ",".join("?" for _ in sel_q_ids)
            conn.execute(
                f"""
                UPDATE questions
                SET topic_id = ?, updated_at = ?
                WHERE id IN ({placeholders});
                """,
                [new_topic["id"], now, *sel_q_ids],
            )

        return {
            "source_topic_id": source_topic_id,
            "new_topic": self._catalog.get_topic(new_topic["id"]),
            "moved_question_ids": sel_q_ids,
            "moved_question_count": len(sel_q_ids),
            "remaining_question_count": self._questions.count_questions(
                topic_id=source_topic_id, status="active"
            ),
            "snapshot_id": snapshot_id,
        }

    # ------------------------------------------------------------------
    # Merge Chapters & Merge Topics (100% progress-preserving)
    # ------------------------------------------------------------------

    def merge_chapters(
        self,
        source_chapter_ids: Sequence[str],
        target_chapter_id: str,
        *,
        archive_sources: bool = False,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Merge one or more source chapters into ``target_chapter_id`` without losing progress."""
        target = self._catalog.get_chapter(target_chapter_id)
        if target is None:
            raise KeyError(f"Target chapter not found: {target_chapter_id!r}")

        sources = list(dict.fromkeys(str(c).strip() for c in source_chapter_ids if str(c).strip()))
        if not sources:
            raise ValueError("source_chapter_ids must not be empty")
        if target_chapter_id in sources:
            raise ValueError("target_chapter_id cannot be included in source_chapter_ids")
        for cid in sources:
            if self._catalog.get_chapter(cid) is None:
                raise KeyError(f"Source chapter not found: {cid!r}")

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_merge_chapters",
                label=f"Auto snapshot before merging {sources} into {target_chapter_id}",
                entity_type="chapter",
                entity_id=target_chapter_id,
            )
            snapshot_id = snap["id"]

        target_subject_id = str(target["subject_id"])
        final_source_status = "archived" if archive_sources else "trashed"
        now = _utc_now()

        moved_topics_count = 0
        merged_topics_count = 0
        moved_questions_count = 0
        moved_glossary_count = 0

        with self._db.transaction() as conn:
            target_topics = self._catalog.list_topics(chapter_id=target_chapter_id, status=None)
            target_slug_map: dict[str, str] = {t["slug"]: str(t["id"]) for t in target_topics}
            next_topic_order = max((int(t["sort_order"]) for t in target_topics), default=-1) + 1

            next_q_order = int(
                conn.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM questions WHERE chapter_id = ?;",
                    (target_chapter_id,),
                ).fetchone()[0]
            )
            target_terms = {
                str(row["term"]): str(row["id"])
                for row in conn.execute(
                    "SELECT id, term FROM glossary_terms WHERE chapter_id = ?;",
                    (target_chapter_id,),
                ).fetchall()
            }

            for src_cid in sources:
                src_topics = self._catalog.list_topics(chapter_id=src_cid, status=None)
                topic_remap: dict[str, str] = {}

                for src_t in src_topics:
                    src_tid = str(src_t["id"])
                    slug = str(src_t["slug"])
                    if slug in target_slug_map:
                        dest_tid = target_slug_map[slug]
                        topic_remap[src_tid] = dest_tid
                        self._merge_primers_non_destructive(src_tid, dest_tid)
                        merged_topics_count += 1
                    else:
                        conn.execute(
                            """
                            UPDATE topics
                            SET chapter_id = ?, sort_order = ?, updated_at = ?
                            WHERE id = ?;
                            """,
                            (target_chapter_id, next_topic_order, now, src_tid),
                        )
                        next_topic_order += 1
                        target_slug_map[slug] = src_tid
                        topic_remap[src_tid] = src_tid
                        moved_topics_count += 1

                # Move all questions from src_cid -> target_chapter_id (composite FK safe!)
                src_questions = conn.execute(
                    "SELECT id, topic_id FROM questions WHERE chapter_id = ? ORDER BY sort_order ASC, id ASC;",
                    (src_cid,),
                ).fetchall()
                for q_row in src_questions:
                    old_tid = str(q_row["topic_id"]) if q_row["topic_id"] is not None else None
                    new_tid = topic_remap.get(old_tid, old_tid) if old_tid is not None else None
                    conn.execute(
                        """
                        UPDATE questions
                        SET subject_id = ?, chapter_id = ?, topic_id = ?, sort_order = ?, updated_at = ?
                        WHERE id = ?;
                        """,
                        (target_subject_id, target_chapter_id, new_tid, next_q_order, now, q_row["id"]),
                    )
                    next_q_order += 1
                    moved_questions_count += 1

                # Move glossary terms safely without violating UNIQUE(chapter_id, term)
                src_glossary = conn.execute(
                    "SELECT * FROM glossary_terms WHERE chapter_id = ?;",
                    (src_cid,),
                ).fetchall()
                for g_row in src_glossary:
                    term_name = str(g_row["term"])
                    old_tid = str(g_row["topic_id"]) if g_row["topic_id"] is not None else None
                    new_tid = topic_remap.get(old_tid, old_tid) if old_tid is not None else None
                    if term_name in target_terms:
                        conn.execute(
                            "UPDATE glossary_terms SET status = 'trashed', trashed_at = ?, updated_at = ? WHERE id = ?;",
                            (now, now, g_row["id"]),
                        )
                    else:
                        conn.execute(
                            """
                            UPDATE glossary_terms
                            SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                            WHERE id = ?;
                            """,
                            (target_subject_id, target_chapter_id, new_tid, now, g_row["id"]),
                        )
                        target_terms[term_name] = str(g_row["id"])
                        moved_glossary_count += 1

                # Mark any redundant merged topics + source chapter as archived/trashed
                for src_t in src_topics:
                    src_tid = str(src_t["id"])
                    if topic_remap.get(src_tid) != src_tid:
                        self._catalog.set_topic_status(src_tid, final_source_status)

                self._catalog.set_chapter_status(src_cid, final_source_status)

        return {
            "target_chapter": self._catalog.get_chapter(target_chapter_id),
            "merged_chapter_ids": sources,
            "source_final_status": final_source_status,
            "moved_topics_count": moved_topics_count,
            "merged_topics_count": merged_topics_count,
            "moved_questions_count": moved_questions_count,
            "moved_glossary_count": moved_glossary_count,
            "snapshot_id": snapshot_id,
        }

    def merge_topics(
        self,
        source_topic_ids: Sequence[str],
        target_topic_id: str,
        *,
        archive_sources: bool = False,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Merge one or more topics into ``target_topic_id`` (same or cross-chapter), preserving progress."""
        target = self._catalog.get_topic(target_topic_id)
        if target is None:
            raise KeyError(f"Target topic not found: {target_topic_id!r}")
        target_chapter = self._catalog.get_chapter(target["chapter_id"])
        if target_chapter is None:
            raise KeyError(f"Target chapter not found: {target['chapter_id']!r}")

        sources = list(dict.fromkeys(str(t).strip() for t in source_topic_ids if str(t).strip()))
        if not sources:
            raise ValueError("source_topic_ids must not be empty")
        if target_topic_id in sources:
            raise ValueError("target_topic_id cannot be included in source_topic_ids")
        for tid in sources:
            if self._catalog.get_topic(tid) is None:
                raise KeyError(f"Source topic not found: {tid!r}")

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_merge_topics",
                label=f"Auto snapshot before merging topics {sources} into {target_topic_id}",
                entity_type="topic",
                entity_id=target_topic_id,
            )
            snapshot_id = snap["id"]

        target_cid = str(target_chapter["id"])
        target_sid = str(target_chapter["subject_id"])
        final_source_status = "archived" if archive_sources else "trashed"
        now = _utc_now()
        moved_questions_count = 0
        moved_glossary_count = 0

        with self._db.transaction() as conn:
            target_terms = {
                str(r["term"])
                for r in conn.execute(
                    "SELECT term FROM glossary_terms WHERE chapter_id = ?;",
                    (target_cid,),
                ).fetchall()
            }

            for src_tid in sources:
                cur = conn.execute(
                    """
                    UPDATE questions
                    SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                    WHERE topic_id = ?;
                    """,
                    (target_sid, target_cid, target_topic_id, now, src_tid),
                )
                moved_questions_count += int(cur.rowcount)

                g_rows = conn.execute(
                    "SELECT id, chapter_id, term FROM glossary_terms WHERE topic_id = ?;",
                    (src_tid,),
                ).fetchall()
                for g_row in g_rows:
                    if str(g_row["chapter_id"]) == target_cid:
                        conn.execute(
                            "UPDATE glossary_terms SET topic_id = ?, updated_at = ? WHERE id = ?;",
                            (target_topic_id, now, g_row["id"]),
                        )
                        moved_glossary_count += 1
                    elif str(g_row["term"]) not in target_terms:
                        conn.execute(
                            """
                            UPDATE glossary_terms
                            SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                            WHERE id = ?;
                            """,
                            (target_sid, target_cid, target_topic_id, now, g_row["id"]),
                        )
                        target_terms.add(str(g_row["term"]))
                        moved_glossary_count += 1
                    else:
                        conn.execute(
                            "UPDATE glossary_terms SET status = 'trashed', trashed_at = ?, updated_at = ? WHERE id = ?;",
                            (now, now, g_row["id"]),
                        )

                self._merge_primers_non_destructive(src_tid, target_topic_id)
                self._catalog.set_topic_status(src_tid, final_source_status)

        return {
            "target_topic": self._catalog.get_topic(target_topic_id),
            "merged_topic_ids": sources,
            "source_final_status": final_source_status,
            "moved_questions_count": moved_questions_count,
            "moved_glossary_count": moved_glossary_count,
            "snapshot_id": snapshot_id,
        }

    def _merge_primers_non_destructive(self, source_topic_id: str, target_topic_id: str) -> None:
        src_primer = self._glossary.get_primer(source_topic_id)
        if src_primer is None:
            return
        dst_primer = self._glossary.get_primer(target_topic_id)
        if dst_primer is None:
            self._glossary.upsert_primer(
                target_topic_id,
                summary=src_primer["summary"],
                points=src_primer["points"],
                compare=src_primer["compare"],
            )
            return

        merged_summary = dst_primer["summary"] or src_primer["summary"]
        seen_terms = {str(p.get("term", "")).strip().lower() for p in dst_primer["points"]}
        merged_points = list(dst_primer["points"])
        for pt in src_primer["points"]:
            key = str(pt.get("term", "")).strip().lower()
            if key and key not in seen_terms:
                merged_points.append(pt)
                seen_terms.add(key)

        seen_compares = {
            (str(c.get("a", "")).strip().lower(), str(c.get("b", "")).strip().lower())
            for c in dst_primer["compare"]
        }
        merged_compare = list(dst_primer["compare"])
        for cp in src_primer["compare"]:
            key = (str(cp.get("a", "")).strip().lower(), str(cp.get("b", "")).strip().lower())
            if key not in seen_compares:
                merged_compare.append(cp)
                seen_compares.add(key)

        self._glossary.upsert_primer(
            target_topic_id,
            summary=merged_summary,
            points=merged_points,
            compare=merged_compare,
        )

    # ------------------------------------------------------------------
    # Move Chapter Across Subjects (100% progress-preserving via ON UPDATE CASCADE)
    # ------------------------------------------------------------------

    def move_chapter(
        self,
        chapter_id: str,
        target_subject_id: str,
        *,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Move an entire chapter (with all topics, questions, progress, and glossary) to another subject."""
        chapter = self._catalog.get_chapter(chapter_id)
        if chapter is None:
            raise KeyError(f"Chapter not found: {chapter_id!r}")
        target_subject = self._catalog.get_subject(target_subject_id)
        if target_subject is None:
            raise KeyError(f"Target subject not found: {target_subject_id!r}")

        source_subject_id = str(chapter["subject_id"])
        if source_subject_id == target_subject_id:
            return {
                "moved": False,
                "chapter": chapter,
                "source_subject_id": source_subject_id,
                "target_subject_id": target_subject_id,
                "moved_question_count": self._questions.count_questions(
                    chapter_id=chapter_id, status="active"
                ),
                "snapshot_id": None,
            }

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_move_chapter",
                label=f"Auto snapshot before moving chapter {chapter_id} to {target_subject_id}",
                entity_type="chapter",
                entity_id=chapter_id,
            )
            snapshot_id = snap["id"]

        now = _utc_now()
        with self._db.transaction() as conn:
            next_order = int(
                conn.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM chapters WHERE subject_id = ?;",
                    (target_subject_id,),
                ).fetchone()[0]
            )
            next_num = int(
                conn.execute(
                    "SELECT COALESCE(MAX(num), 0) + 1 FROM chapters WHERE subject_id = ? AND status = 'active';",
                    (target_subject_id,),
                ).fetchone()[0]
            )
            # Composite FK (chapter_id, subject_id) ON UPDATE CASCADE updates questions & glossary_terms atomically!
            conn.execute(
                """
                UPDATE chapters
                SET subject_id = ?, sort_order = ?, num = ?, updated_at = ?
                WHERE id = ?;
                """,
                (target_subject_id, next_order, next_num, now, chapter_id),
            )
            conn.execute(
                """
                UPDATE active_sessions
                SET subject_id = ?, updated_at = ?
                WHERE chapter_id = ?;
                """,
                (target_subject_id, now, chapter_id),
            )

        updated_chapter = self._catalog.get_chapter(chapter_id)
        moved_q_count = self._questions.count_questions(chapter_id=chapter_id, status="active")
        return {
            "moved": True,
            "chapter": updated_chapter,
            "source_subject_id": source_subject_id,
            "target_subject_id": target_subject_id,
            "moved_question_count": moved_q_count,
            "snapshot_id": snapshot_id,
        }

    # ------------------------------------------------------------------
    # Bulk Move Questions
    # ------------------------------------------------------------------

    def bulk_move_questions(
        self,
        question_ids: Sequence[str],
        *,
        target_chapter_id: str,
        target_topic_id: str | None = None,
    ) -> dict[str, Any]:
        """Atomically move questions to a target chapter (and optional validated topic)."""
        target_chapter = self._catalog.get_chapter(target_chapter_id)
        if target_chapter is None:
            raise KeyError(f"Target chapter not found: {target_chapter_id!r}")

        if target_topic_id is not None:
            target_topic = self._catalog.get_topic(target_topic_id)
            if target_topic is None or target_topic["chapter_id"] != target_chapter_id:
                raise ValueError(
                    f"Target topic {target_topic_id!r} does not belong to chapter {target_chapter_id!r}"
                )

        ids = [str(q).strip() for q in question_ids if str(q).strip()]
        moved_count = self._questions.move_questions(
            ids,
            target_subject_id=str(target_chapter["subject_id"]),
            target_chapter_id=target_chapter_id,
            target_topic_id=target_topic_id,
        )
        return {
            "moved_count": moved_count,
            "target_subject_id": str(target_chapter["subject_id"]),
            "target_chapter_id": target_chapter_id,
            "target_topic_id": target_topic_id,
        }

    # ------------------------------------------------------------------
    # Lifecycle: Archive, Trash, Restore, Safe Purge & Empty Trash
    # ------------------------------------------------------------------

    def set_entity_status(self, entity_type: str, entity_id: str, status: str) -> dict[str, Any]:
        clean_type = _validate_entity_type(entity_type)
        clean_status = status.strip().lower()
        if clean_status not in VALID_STATUSES:
            raise ValueError(f"Invalid status {status!r}")

        if clean_type == "subject":
            entity = self._catalog.set_subject_status(entity_id, clean_status)
        elif clean_type == "chapter":
            entity = self._catalog.set_chapter_status(entity_id, clean_status)
        elif clean_type == "topic":
            entity = self._catalog.set_topic_status(entity_id, clean_status)
        elif clean_type == "question":
            existing = self._questions.get_question(entity_id)
            if existing is None:
                raise KeyError(f"Question not found: {entity_id!r}")
            self._questions.set_questions_status([entity_id], clean_status)
            entity = self._questions.get_question(entity_id)
            assert entity is not None
        else:
            entity = self._glossary.set_term_status(entity_id, clean_status)

        return {"entity_type": clean_type, "entity": entity}

    def archive_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        return self.set_entity_status(entity_type, entity_id, "archived")

    def trash_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        return self.set_entity_status(entity_type, entity_id, "trashed")

    def restore_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        """Restore an entity to active, keeping existing identical content unchanged if already present."""
        clean_type = _validate_entity_type(entity_type)
        if clean_type == "question":
            return self._restore_question_safe(entity_id)
        if clean_type == "glossary_term":
            return self._restore_glossary_term_safe(entity_id)
        if clean_type == "topic":
            return self._restore_topic_safe(entity_id)
        if clean_type == "chapter":
            return self._restore_chapter_safe(entity_id)
        return self._restore_subject_safe(entity_id)

    def _active_question_hashes(self, conn: Any, chapter_id: str) -> set[str]:
        rows = conn.execute(
            """
            SELECT content_hash FROM questions
            WHERE chapter_id = ? AND status = 'active' AND content_hash != '';
            """,
            (chapter_id,),
        ).fetchall()
        return {str(r["content_hash"]) for r in rows}

    def _merge_topic_contents(
        self,
        conn: Any,
        *,
        source_topic_id: str,
        target_chapter_id: str,
        target_subject_id: str,
        target_topic_id: str,
        now: str,
    ) -> None:
        """Move non-duplicate questions/glossary from source_topic_id into target_topic_id; drop duplicates."""
        active_hashes = self._active_question_hashes(conn, target_chapter_id)
        q_rows = conn.execute(
            "SELECT id, content_hash, status FROM questions WHERE topic_id = ?;",
            (source_topic_id,),
        ).fetchall()
        for q_row in q_rows:
            c_hash = str(q_row["content_hash"] or "")
            if c_hash and c_hash in active_hashes:
                conn.execute("DELETE FROM questions WHERE id = ?;", (q_row["id"],))
            else:
                if c_hash and q_row["status"] == "active":
                    active_hashes.add(c_hash)
                conn.execute(
                    """
                    UPDATE questions
                    SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                    WHERE id = ?;
                    """,
                    (target_subject_id, target_chapter_id, target_topic_id, now, q_row["id"]),
                )

        existing_terms = {
            str(r["term"]).strip().lower()
            for r in conn.execute(
                "SELECT term FROM glossary_terms WHERE chapter_id = ?;",
                (target_chapter_id,),
            ).fetchall()
        }
        g_rows = conn.execute(
            "SELECT id, term FROM glossary_terms WHERE topic_id = ?;",
            (source_topic_id,),
        ).fetchall()
        for g_row in g_rows:
            key = str(g_row["term"]).strip().lower()
            if key in existing_terms:
                conn.execute("DELETE FROM glossary_terms WHERE id = ?;", (g_row["id"],))
            else:
                existing_terms.add(key)
                conn.execute(
                    """
                    UPDATE glossary_terms
                    SET subject_id = ?, chapter_id = ?, topic_id = ?, updated_at = ?
                    WHERE id = ?;
                    """,
                    (target_subject_id, target_chapter_id, target_topic_id, now, g_row["id"]),
                )

    def _merge_chapter_contents(
        self,
        conn: Any,
        *,
        source_chapter_id: str,
        target_chapter_id: str,
        target_subject_id: str,
        now: str,
    ) -> None:
        """Move non-duplicate topics, questions, and glossary terms into target_chapter_id; drop duplicates."""
        target_topics = conn.execute(
            "SELECT id, slug, title FROM topics WHERE chapter_id = ? AND status = 'active';",
            (target_chapter_id,),
        ).fetchall()
        by_slug = {str(t["slug"]): str(t["id"]) for t in target_topics}
        by_title = {str(t["title"]).strip().lower(): str(t["id"]) for t in target_topics}

        source_topics = conn.execute(
            "SELECT id, slug, title FROM topics WHERE chapter_id = ?;",
            (source_chapter_id,),
        ).fetchall()
        for st in source_topics:
            match_tid = by_slug.get(str(st["slug"])) or by_title.get(str(st["title"]).strip().lower())
            if match_tid is not None:
                self._merge_topic_contents(
                    conn,
                    source_topic_id=str(st["id"]),
                    target_chapter_id=target_chapter_id,
                    target_subject_id=target_subject_id,
                    target_topic_id=match_tid,
                    now=now,
                )
                conn.execute("DELETE FROM topics WHERE id = ?;", (st["id"],))
            else:
                # Move unique topic (and its non-duplicate questions) to target_chapter_id
                active_hashes = self._active_question_hashes(conn, target_chapter_id)
                q_rows = conn.execute(
                    "SELECT id, content_hash, status FROM questions WHERE topic_id = ?;",
                    (st["id"],),
                ).fetchall()
                for q_row in q_rows:
                    c_hash = str(q_row["content_hash"] or "")
                    if c_hash and c_hash in active_hashes:
                        conn.execute("DELETE FROM questions WHERE id = ?;", (q_row["id"],))
                    else:
                        if c_hash and q_row["status"] == "active":
                            active_hashes.add(c_hash)
                        conn.execute(
                            """
                            UPDATE questions
                            SET subject_id = ?, chapter_id = ?, updated_at = ?
                            WHERE id = ?;
                            """,
                            (target_subject_id, target_chapter_id, now, q_row["id"]),
                        )
                slug_conflict = conn.execute(
                    "SELECT 1 FROM topics WHERE chapter_id = ? AND slug = ?;",
                    (target_chapter_id, st["slug"]),
                ).fetchone()
                next_slug = (
                    f"{st['slug']}-{str(st['id'])[:6]}"
                    if slug_conflict is not None
                    else st["slug"]
                )
                conn.execute(
                    "UPDATE topics SET chapter_id = ?, slug = ?, updated_at = ? WHERE id = ?;",
                    (target_chapter_id, next_slug, now, st["id"]),
                )

        # Un-topicked questions in source_chapter_id
        active_hashes = self._active_question_hashes(conn, target_chapter_id)
        loose_qs = conn.execute(
            "SELECT id, content_hash, status FROM questions WHERE chapter_id = ? AND topic_id IS NULL;",
            (source_chapter_id,),
        ).fetchall()
        for q_row in loose_qs:
            c_hash = str(q_row["content_hash"] or "")
            if c_hash and c_hash in active_hashes:
                conn.execute("DELETE FROM questions WHERE id = ?;", (q_row["id"],))
            else:
                if c_hash and q_row["status"] == "active":
                    active_hashes.add(c_hash)
                conn.execute(
                    "UPDATE questions SET subject_id = ?, chapter_id = ?, updated_at = ? WHERE id = ?;",
                    (target_subject_id, target_chapter_id, now, q_row["id"]),
                )

        # Remaining glossary terms in source_chapter_id
        existing_terms = {
            str(r["term"]).strip().lower()
            for r in conn.execute(
                "SELECT term FROM glossary_terms WHERE chapter_id = ?;",
                (target_chapter_id,),
            ).fetchall()
        }
        g_rows = conn.execute(
            "SELECT id, term FROM glossary_terms WHERE chapter_id = ?;",
            (source_chapter_id,),
        ).fetchall()
        for g_row in g_rows:
            key = str(g_row["term"]).strip().lower()
            if key in existing_terms:
                conn.execute("DELETE FROM glossary_terms WHERE id = ?;", (g_row["id"],))
            else:
                existing_terms.add(key)
                conn.execute(
                    "UPDATE glossary_terms SET subject_id = ?, chapter_id = ?, updated_at = ? WHERE id = ?;",
                    (target_subject_id, target_chapter_id, now, g_row["id"]),
                )

    def _restore_question_safe(self, question_id: str) -> dict[str, Any]:
        q = self._questions.get_question(question_id)
        if q is None:
            raise KeyError(f"Question not found: {question_id!r}")
        if q["status"] == "active":
            return {"entity_type": "question", "entity": q, "duplicate_skipped": False}

        c_hash = str(q.get("content_hash") or "")
        if c_hash:
            existing = self._db.fetchone(
                """
                SELECT id FROM questions
                WHERE chapter_id = ? AND status = 'active' AND id != ? AND content_hash = ?
                LIMIT 1;
                """,
                (q["chapter_id"], question_id, c_hash),
            )
            if existing is not None:
                with self._db.transaction() as conn:
                    conn.execute("DELETE FROM questions WHERE id = ?;", (question_id,))
                kept = self._questions.get_question(str(existing["id"]))
                return {"entity_type": "question", "entity": kept, "duplicate_skipped": True}

        res = self.set_entity_status("question", question_id, "active")
        res["duplicate_skipped"] = False
        return res

    def _restore_glossary_term_safe(self, term_id: str) -> dict[str, Any]:
        term = self._glossary.get_term(term_id)
        if term is None:
            raise KeyError(f"Glossary term not found: {term_id!r}")
        if term["status"] == "active":
            return {"entity_type": "glossary_term", "entity": term, "duplicate_skipped": False}

        existing = self._db.fetchone(
            """
            SELECT id FROM glossary_terms
            WHERE chapter_id = ? AND status = 'active' AND id != ? AND LOWER(TRIM(term)) = LOWER(TRIM(?))
            LIMIT 1;
            """,
            (term["chapter_id"], term_id, term["term"]),
        )
        if existing is not None:
            with self._db.transaction() as conn:
                conn.execute("DELETE FROM glossary_terms WHERE id = ?;", (term_id,))
            kept = self._glossary.get_term(str(existing["id"]))
            return {"entity_type": "glossary_term", "entity": kept, "duplicate_skipped": True}

        res = self.set_entity_status("glossary_term", term_id, "active")
        res["duplicate_skipped"] = False
        return res

    def _restore_topic_safe(self, topic_id: str) -> dict[str, Any]:
        topic = self._catalog.get_topic(topic_id)
        if topic is None:
            raise KeyError(f"Topic not found: {topic_id!r}")
        if topic["status"] == "active":
            return {"entity_type": "topic", "entity": topic, "duplicate_skipped": False}

        existing = self._db.fetchone(
            """
            SELECT id FROM topics
            WHERE chapter_id = ? AND status = 'active' AND id != ?
              AND (slug = ? OR LOWER(TRIM(title)) = LOWER(TRIM(?)))
            LIMIT 1;
            """,
            (topic["chapter_id"], topic_id, topic["slug"], topic["title"]),
        )
        if existing is not None:
            target_tid = str(existing["id"])
            chapter = self._catalog.get_chapter(topic["chapter_id"])
            subject_id = chapter["subject_id"] if chapter is not None else ""
            now = _utc_now()
            with self._db.transaction() as conn:
                self._merge_topic_contents(
                    conn,
                    source_topic_id=topic_id,
                    target_chapter_id=topic["chapter_id"],
                    target_subject_id=subject_id,
                    target_topic_id=target_tid,
                    now=now,
                )
                conn.execute("DELETE FROM topics WHERE id = ?;", (topic_id,))
            kept = self._catalog.get_topic(target_tid)
            return {"entity_type": "topic", "entity": kept, "duplicate_skipped": True}

        res = self.set_entity_status("topic", topic_id, "active")
        res["duplicate_skipped"] = False
        return res

    def _restore_chapter_safe(self, chapter_id: str) -> dict[str, Any]:
        ch = self._catalog.get_chapter(chapter_id)
        if ch is None:
            raise KeyError(f"Chapter not found: {chapter_id!r}")
        if ch["status"] == "active":
            return {"entity_type": "chapter", "entity": ch, "duplicate_skipped": False}

        existing = self._db.fetchone(
            """
            SELECT id FROM chapters
            WHERE subject_id = ? AND status = 'active' AND id != ?
              AND (
                LOWER(TRIM(name)) = LOWER(TRIM(?))
                OR (TRIM(?) != '' AND LOWER(TRIM(name_en)) = LOWER(TRIM(?)))
              )
            LIMIT 1;
            """,
            (ch["subject_id"], chapter_id, ch["name"], ch.get("name_en", ""), ch.get("name_en", "")),
        )
        if existing is not None:
            target_cid = str(existing["id"])
            now = _utc_now()
            with self._db.transaction() as conn:
                self._merge_chapter_contents(
                    conn,
                    source_chapter_id=chapter_id,
                    target_chapter_id=target_cid,
                    target_subject_id=ch["subject_id"],
                    now=now,
                )
                conn.execute("DELETE FROM chapters WHERE id = ?;", (chapter_id,))
            kept = self._catalog.get_chapter(target_cid)
            return {"entity_type": "chapter", "entity": kept, "duplicate_skipped": True}

        res = self.set_entity_status("chapter", chapter_id, "active")
        res["duplicate_skipped"] = False
        return res

    def _restore_subject_safe(self, subject_id: str) -> dict[str, Any]:
        sub = self._catalog.get_subject(subject_id)
        if sub is None:
            raise KeyError(f"Subject not found: {subject_id!r}")
        if sub["status"] == "active":
            return {"entity_type": "subject", "entity": sub, "duplicate_skipped": False}

        existing = self._db.fetchone(
            """
            SELECT id FROM subjects
            WHERE status = 'active' AND id != ?
              AND (
                LOWER(TRIM(name)) = LOWER(TRIM(?))
                OR (TRIM(?) != '' AND LOWER(TRIM(name_en)) = LOWER(TRIM(?)))
              )
            LIMIT 1;
            """,
            (subject_id, sub["name"], sub.get("name_en", ""), sub.get("name_en", "")),
        )
        if existing is not None:
            target_sid = str(existing["id"])
            now = _utc_now()
            with self._db.transaction() as conn:
                target_chapters = conn.execute(
                    "SELECT id, name, name_en FROM chapters WHERE subject_id = ? AND status = 'active';",
                    (target_sid,),
                ).fetchall()
                by_name = {str(c["name"]).strip().lower(): str(c["id"]) for c in target_chapters}
                source_chapters = conn.execute(
                    "SELECT id, name FROM chapters WHERE subject_id = ?;",
                    (subject_id,),
                ).fetchall()
                for sc in source_chapters:
                    match_cid = by_name.get(str(sc["name"]).strip().lower())
                    if match_cid is not None:
                        self._merge_chapter_contents(
                            conn,
                            source_chapter_id=str(sc["id"]),
                            target_chapter_id=match_cid,
                            target_subject_id=target_sid,
                            now=now,
                        )
                        conn.execute("DELETE FROM chapters WHERE id = ?;", (sc["id"],))
                    else:
                        conn.execute(
                            "UPDATE chapters SET subject_id = ?, updated_at = ? WHERE id = ?;",
                            (target_sid, now, sc["id"]),
                        )
                conn.execute("DELETE FROM subjects WHERE id = ?;", (subject_id,))
            kept = self._catalog.get_subject(target_sid)
            return {"entity_type": "subject", "entity": kept, "duplicate_skipped": True}

        res = self.set_entity_status("subject", subject_id, "active")
        res["duplicate_skipped"] = False
        return res

    def bulk_set_questions_status(self, question_ids: Sequence[str], status: str) -> dict[str, Any]:
        clean_status = status.strip().lower()
        if clean_status not in VALID_STATUSES:
            raise ValueError(f"Invalid status {status!r}")
        ids = [str(q).strip() for q in question_ids if str(q).strip()]
        updated_count = self._questions.set_questions_status(ids, clean_status)
        return {"status": clean_status, "updated_count": updated_count}

    def purge_entity(
        self,
        entity_type: str,
        entity_id: str,
        *,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Permanently delete an entity after taking an automatic safety JSON snapshot."""
        clean_type = _validate_entity_type(entity_type)

        # Verify target exists before creating snapshot
        if clean_type == "subject" and self._catalog.get_subject(entity_id) is None:
            raise KeyError(f"Subject not found: {entity_id!r}")
        if clean_type == "chapter" and self._catalog.get_chapter(entity_id) is None:
            raise KeyError(f"Chapter not found: {entity_id!r}")
        if clean_type == "topic" and self._catalog.get_topic(entity_id) is None:
            raise KeyError(f"Topic not found: {entity_id!r}")
        if clean_type == "question" and self._questions.get_question(entity_id) is None:
            raise KeyError(f"Question not found: {entity_id!r}")
        if clean_type == "glossary_term" and self._glossary.get_term(entity_id) is None:
            raise KeyError(f"Glossary term not found: {entity_id!r}")

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason=f"pre_purge_{clean_type}",
                label=f"Auto safety snapshot before permanently deleting {clean_type} {entity_id}",
                entity_type=clean_type,
                entity_id=entity_id,
            )
            snapshot_id = snap["id"]

        if clean_type == "subject":
            purged = self._catalog.purge_subject(entity_id)
        elif clean_type == "chapter":
            purged = self._catalog.purge_chapter(entity_id)
        elif clean_type == "topic":
            purged = self._catalog.purge_topic(entity_id)
        elif clean_type == "question":
            purged = self._questions.purge_questions([entity_id]) > 0
        else:
            purged = self._glossary.delete_term(entity_id)

        return {
            "purged": purged,
            "entity_type": clean_type,
            "entity_id": entity_id,
            "snapshot_id": snapshot_id,
        }

    def purge_questions_bulk(
        self,
        question_ids: Sequence[str],
        *,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        """Permanently delete multiple questions after taking an automatic safety snapshot."""
        ids = [str(q).strip() for q in question_ids if str(q).strip()]
        if not ids:
            return {"purged_count": 0, "snapshot_id": None}

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_purge_questions",
                label=f"Auto safety snapshot before permanently deleting {len(ids)} questions",
                entity_type="question",
                entity_id=ids[0] if len(ids) == 1 else None,
            )
            snapshot_id = snap["id"]

        purged_count = self._questions.purge_questions(ids)
        return {"purged_count": purged_count, "snapshot_id": snapshot_id}

    def empty_trash(self, *, create_snapshot: bool = True) -> dict[str, Any]:
        """Permanently delete every trashed entity across all tables with automatic safety snapshot."""
        trashed = self.list_lifecycle_items(status="trashed")
        total = (
            len(trashed["subjects"])
            + len(trashed["chapters"])
            + len(trashed["topics"])
            + len(trashed["questions"])
            + len(trashed["glossary_terms"])
        )
        if total == 0:
            return {
                "purged_counts": {
                    "subjects": 0,
                    "chapters": 0,
                    "topics": 0,
                    "questions": 0,
                    "glossary_terms": 0,
                },
                "total_purged": 0,
                "snapshot_id": None,
            }

        snapshot_id: str | None = None
        if create_snapshot:
            snap = self._backup.create_json_snapshot(
                reason="pre_empty_trash",
                label=f"Auto safety snapshot before emptying trash ({total} items)",
                entity_type="database",
                entity_id=None,
            )
            snapshot_id = snap["id"]

        counts: dict[str, int] = {}
        with self._db.transaction() as conn:
            counts["questions"] = int(
                conn.execute("DELETE FROM questions WHERE status = 'trashed';").rowcount
            )
            counts["glossary_terms"] = int(
                conn.execute("DELETE FROM glossary_terms WHERE status = 'trashed';").rowcount
            )
            counts["topics"] = int(
                conn.execute("DELETE FROM topics WHERE status = 'trashed';").rowcount
            )
            counts["chapters"] = int(
                conn.execute("DELETE FROM chapters WHERE status = 'trashed';").rowcount
            )
            counts["subjects"] = int(
                conn.execute("DELETE FROM subjects WHERE status = 'trashed';").rowcount
            )

        return {
            "purged_counts": counts,
            "total_purged": sum(counts.values()),
            "snapshot_id": snapshot_id,
        }

    def list_lifecycle_items(self, *, status: str = "trashed") -> dict[str, Any]:
        """List all archived or trashed items across subjects, chapters, topics, questions, and glossary."""
        clean = status.strip().lower()
        if clean not in {"archived", "trashed"}:
            raise ValueError(f"Expected 'archived' or 'trashed', got {status!r}")
        return {
            "status": clean,
            "subjects": self._catalog.list_subjects(status=clean),
            "chapters": self._catalog.list_chapters(status=clean),
            "topics": self._catalog.list_topics(status=clean),
            "questions": self._questions.list_questions(status=clean),
            "glossary_terms": self._glossary.list_terms(status=clean),
        }
