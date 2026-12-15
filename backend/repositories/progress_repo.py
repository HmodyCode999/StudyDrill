"""Progress, mastery computation, active sessions, mock exam history, and app preferences repository."""

from __future__ import annotations

import json
import sqlite3
import time
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from backend.db.connection import DatabaseManager


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def compute_mastery_status(record: dict[str, Any] | None) -> str:
    """Compute canonical StudyDrill mastery status from a progress record.

    Matches v2 mastery semantics:
    - ``new``: no recorded attempts
    - ``mastered``: ``streak >= 2``
    - ``learning``: ``streak == 1`` OR answered right only via guessing (``correct > 0 and wrong == 0``)
    - ``weak``: otherwise
    """
    if not record or int(record.get("attempts", 0)) <= 0:
        return "new"
    streak = int(record.get("streak", 0))
    correct = int(record.get("correct", 0))
    wrong = int(record.get("wrong", 0))
    if streak >= 2:
        return "mastered"
    if streak == 1 or (correct > 0 and wrong == 0):
        return "learning"
    return "weak"


def _row_to_progress(row: sqlite3.Row) -> dict[str, Any]:
    record: dict[str, Any] = {
        "question_id": row["question_id"],
        "attempts": int(row["attempts"]),
        "correct": int(row["correct"]),
        "wrong": int(row["wrong"]),
        "streak": int(row["streak"]),
        "guessed_count": int(row["guessed_count"]),
        "last_result": row["last_result"],
        "last_answered_at": int(row["last_answered_at"]),
        "updated_at": row["updated_at"],
    }
    record["mastery_status"] = compute_mastery_status(record)
    return record


def _row_to_session(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "session_type": row["session_type"],
        "title": row["title"],
        "subject_id": row["subject_id"],
        "chapter_id": row["chapter_id"],
        "mode": row["mode"],
        "mode_arg": row["mode_arg"],
        "state": json.loads(row["state_json"]),
        "started_at": row["started_at"],
        "updated_at": row["updated_at"],
    }


def _row_to_mock_exam(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "subject_id": row["subject_id"],
        "chapter_ids": json.loads(row["chapter_ids_json"]) if row["chapter_ids_json"] else [],
        "title": row["title"],
        "total_questions": int(row["total_questions"]),
        "correct_count": int(row["correct_count"]),
        "score_percent": float(row["score_percent"]),
        "duration_sec": int(row["duration_sec"]),
        "elapsed_sec": int(row["elapsed_sec"]),
        "results": json.loads(row["results_json"]) if row["results_json"] else [],
        "topic_breakdown": json.loads(row["topic_breakdown_json"]) if row["topic_breakdown_json"] else {},
        "completed_at": row["completed_at"],
    }


class ProgressRepository:
    """Manages per-question mastery progress, resumable sessions, mock exam history, and preferences."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Question Progress & Mastery
    # ------------------------------------------------------------------

    def get_progress(self, question_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone(
            "SELECT * FROM question_progress WHERE question_id = ?;",
            (question_id,),
        )
        return _row_to_progress(row) if row is not None else None

    def get_progress_map(self, question_ids: Sequence[str] | None = None) -> dict[str, dict[str, Any]]:
        if question_ids is None:
            rows = self._db.fetchall("SELECT * FROM question_progress;")
        else:
            if not question_ids:
                return {}
            placeholders = ",".join("?" for _ in question_ids)
            rows = self._db.fetchall(
                f"SELECT * FROM question_progress WHERE question_id IN ({placeholders});",
                list(question_ids),
            )
        return {str(row["question_id"]): _row_to_progress(row) for row in rows}

    def record_attempt(
        self,
        question_id: str,
        *,
        is_correct: bool,
        is_guessed: bool = False,
        answered_at_ms: int | None = None,
    ) -> dict[str, Any]:
        """Record a first-attempt answer and update streak/mastery atomically."""
        now_ms = int(answered_at_ms if answered_at_ms is not None else time.time() * 1000)
        now_iso = _utc_now()

        with self._db.transaction() as conn:
            row = conn.execute(
                "SELECT * FROM question_progress WHERE question_id = ?;",
                (question_id,),
            ).fetchone()

            attempts = int(row["attempts"]) + 1 if row else 1
            correct = int(row["correct"]) + (1 if is_correct else 0) if row else (1 if is_correct else 0)
            wrong = int(row["wrong"]) + (0 if is_correct else 1) if row else (0 if is_correct else 1)
            prev_streak = int(row["streak"]) if row else 0
            streak = (prev_streak if is_guessed else prev_streak + 1) if is_correct else 0
            guessed_count = int(row["guessed_count"]) + (1 if (is_correct and is_guessed) else 0) if row else (1 if (is_correct and is_guessed) else 0)
            last_result = ("guessed" if is_guessed else "correct") if is_correct else "wrong"

            conn.execute(
                """
                INSERT INTO question_progress (
                    question_id, attempts, correct, wrong, streak, guessed_count,
                    last_result, last_answered_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(question_id) DO UPDATE SET
                    attempts = excluded.attempts,
                    correct = excluded.correct,
                    wrong = excluded.wrong,
                    streak = excluded.streak,
                    guessed_count = excluded.guessed_count,
                    last_result = excluded.last_result,
                    last_answered_at = excluded.last_answered_at,
                    updated_at = excluded.updated_at;
                """,
                (
                    question_id,
                    attempts,
                    correct,
                    wrong,
                    streak,
                    guessed_count,
                    last_result,
                    now_ms,
                    now_iso,
                ),
            )

        updated = self.get_progress(question_id)
        assert updated is not None
        return updated

    def reset_progress(self, question_ids: Sequence[str]) -> int:
        """Delete mastery records for the given question IDs."""
        if not question_ids:
            return 0
        placeholders = ",".join("?" for _ in question_ids)
        with self._db.transaction() as conn:
            cur = conn.execute(
                f"DELETE FROM question_progress WHERE question_id IN ({placeholders});",
                list(question_ids),
            )
            return int(cur.rowcount)

    def get_mastery_summary(
        self,
        *,
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
    ) -> dict[str, int]:
        """Return ``{total, mastered, learning, weak, new}`` counts for active questions in scope."""
        clauses = [
            "q.status = 'active'",
            "s.status = 'active'",
            "c.status = 'active'",
            "(t.id IS NULL OR t.status = 'active')",
        ]
        params: list[Any] = []
        if subject_id is not None:
            clauses.append("q.subject_id = ?")
            params.append(subject_id)
        if chapter_id is not None:
            clauses.append("q.chapter_id = ?")
            params.append(chapter_id)
        if topic_id is not None:
            clauses.append("q.topic_id = ?")
            params.append(topic_id)

        rows = self._db.fetchall(
            f"""
            SELECT p.attempts, p.correct, p.wrong, p.streak
            FROM questions q
            JOIN subjects s ON s.id = q.subject_id
            JOIN chapters c ON c.id = q.chapter_id
            LEFT JOIN topics t ON t.id = q.topic_id
            LEFT JOIN question_progress p ON p.question_id = q.id
            WHERE {' AND '.join(clauses)};
            """,
            params,
        )
        tally = {"total": len(rows), "mastered": 0, "learning": 0, "weak": 0, "new": 0}
        for row in rows:
            status = compute_mastery_status(
                {
                    "attempts": row["attempts"] or 0,
                    "correct": row["correct"] or 0,
                    "wrong": row["wrong"] or 0,
                    "streak": row["streak"] or 0,
                }
            )
            tally[status] += 1
        return tally

    # ------------------------------------------------------------------
    # Active Resumable Sessions
    # ------------------------------------------------------------------

    def get_active_session(self, session_type: str = "drill") -> dict[str, Any] | None:
        row = self._db.fetchone(
            """
            SELECT * FROM active_sessions
            WHERE session_type = ?
            ORDER BY updated_at DESC
            LIMIT 1;
            """,
            (session_type,),
        )
        return _row_to_session(row) if row is not None else None

    def save_active_session(
        self,
        *,
        session_id: str,
        session_type: str,
        state: dict[str, Any],
        title: str = "",
        subject_id: str | None = None,
        chapter_id: str | None = None,
        mode: str = "",
        mode_arg: str | None = None,
    ) -> dict[str, Any]:
        if session_type not in {"drill", "mock"}:
            raise ValueError(f"Invalid session_type {session_type!r}")
        now = _utc_now()
        state_json = json.dumps(state, ensure_ascii=False)
        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO active_sessions (
                    id, session_type, title, subject_id, chapter_id,
                    mode, mode_arg, state_json, started_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    subject_id = excluded.subject_id,
                    chapter_id = excluded.chapter_id,
                    mode = excluded.mode,
                    mode_arg = excluded.mode_arg,
                    state_json = excluded.state_json,
                    updated_at = excluded.updated_at;
                """,
                (
                    session_id,
                    session_type,
                    title,
                    subject_id,
                    chapter_id,
                    mode,
                    mode_arg,
                    state_json,
                    now,
                    now,
                ),
            )
        row = self._db.fetchone("SELECT * FROM active_sessions WHERE id = ?;", (session_id,))
        assert row is not None
        return _row_to_session(row)

    def clear_active_session(
        self,
        *,
        session_id: str | None = None,
        session_type: str | None = None,
    ) -> int:
        with self._db.transaction() as conn:
            if session_id is not None:
                cur = conn.execute("DELETE FROM active_sessions WHERE id = ?;", (session_id,))
            elif session_type is not None:
                cur = conn.execute(
                    "DELETE FROM active_sessions WHERE session_type = ?;", (session_type,)
                )
            else:
                cur = conn.execute("DELETE FROM active_sessions;")
            return int(cur.rowcount)

    # ------------------------------------------------------------------
    # Mock Exam History
    # ------------------------------------------------------------------

    def save_mock_exam(
        self,
        *,
        subject_id: str,
        chapter_ids: Sequence[str],
        total_questions: int,
        correct_count: int,
        duration_sec: int,
        elapsed_sec: int,
        results: list[dict[str, Any]],
        topic_breakdown: dict[str, Any],
        title: str = "",
        exam_id: str | None = None,
    ) -> dict[str, Any]:
        eid = (exam_id or f"mock-{uuid.uuid4().hex[:10]}").strip()
        score_percent = (
            round((correct_count / total_questions) * 100.0, 2) if total_questions > 0 else 0.0
        )
        now = _utc_now()
        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO mock_exams (
                    id, subject_id, chapter_ids_json, title, total_questions,
                    correct_count, score_percent, duration_sec, elapsed_sec,
                    results_json, topic_breakdown_json, completed_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    eid,
                    subject_id,
                    json.dumps(list(chapter_ids), ensure_ascii=False),
                    title.strip(),
                    int(total_questions),
                    int(correct_count),
                    score_percent,
                    max(0, int(duration_sec)),
                    max(0, int(elapsed_sec)),
                    json.dumps(results, ensure_ascii=False),
                    json.dumps(topic_breakdown, ensure_ascii=False),
                    now,
                ),
            )
        saved = self.get_mock_exam(eid)
        assert saved is not None
        return saved

    def get_mock_exam(self, exam_id: str) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM mock_exams WHERE id = ?;", (exam_id,))
        return _row_to_mock_exam(row) if row is not None else None

    def list_mock_exams(
        self,
        subject_id: str | None = None,
        *,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        if subject_id is not None:
            rows = self._db.fetchall(
                """
                SELECT * FROM mock_exams
                WHERE subject_id = ?
                ORDER BY completed_at DESC
                LIMIT ?;
                """,
                (subject_id, int(limit)),
            )
        else:
            rows = self._db.fetchall(
                "SELECT * FROM mock_exams ORDER BY completed_at DESC LIMIT ?;",
                (int(limit),),
            )
        return [_row_to_mock_exam(r) for r in rows]

    def delete_mock_exam(self, exam_id: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM mock_exams WHERE id = ?;", (exam_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # App Preferences (Theme, Window Geometry, Study Settings)
    # ------------------------------------------------------------------

    def get_pref(self, key: str, default: Any = None) -> Any:
        row = self._db.fetchone(
            "SELECT value_json FROM app_preferences WHERE key = ?;",
            (key,),
        )
        if row is None:
            return default
        return json.loads(row["value_json"])

    def set_pref(self, key: str, value: Any) -> None:
        now = _utc_now()
        encoded = json.dumps(value, ensure_ascii=False)
        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO app_preferences (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET
                    value_json = excluded.value_json,
                    updated_at = excluded.updated_at;
                """,
                (key, encoded, now),
            )

    def delete_pref(self, key: str) -> bool:
        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM app_preferences WHERE key = ?;", (key,))
            return cur.rowcount > 0

    def get_all_prefs(self) -> dict[str, Any]:
        rows = self._db.fetchall("SELECT key, value_json FROM app_preferences;")
        return {str(row["key"]): json.loads(row["value_json"]) for row in rows}
