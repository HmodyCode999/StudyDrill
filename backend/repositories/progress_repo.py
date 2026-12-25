"""Progress, mastery computation, active sessions, mock exam history, and app preferences repository."""

from __future__ import annotations

import json
import sqlite3
import time
import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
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
            q_meta = conn.execute(
                "SELECT subject_id, chapter_id FROM questions WHERE id = ?;",
                (question_id,),
            ).fetchone()

            prev_answered_ms = int(row["last_answered_at"]) if row and row["last_answered_at"] else 0
            gap_hours = (
                max(0.0, (now_ms - prev_answered_ms) / 3_600_000.0)
                if prev_answered_ms > 0
                else 0.0
            )
            study_day = datetime.fromtimestamp(now_ms / 1000.0, tz=UTC).strftime("%Y-%m-%d")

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

            conn.execute(
                """
                INSERT INTO study_activity_log (
                    stable_uid, question_id, subject_id, chapter_id,
                    is_correct, is_guessed, gap_hours, answered_at_ms, study_day
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    question_id,
                    question_id,
                    str(q_meta["subject_id"]) if q_meta else None,
                    str(q_meta["chapter_id"]) if q_meta else None,
                    1 if is_correct else 0,
                    1 if is_guessed else 0,
                    round(gap_hours, 2),
                    now_ms,
                    study_day,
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
        trailing_streak = self._compute_trailing_correct_streak(results)
        clean_chapters = sorted({str(cid).strip() for cid in chapter_ids if str(cid).strip()})
        if len(clean_chapters) == 1:
            scope_key = f"chapter:{clean_chapters[0]}"
        elif clean_chapters:
            scope_key = f"mock:{subject_id}:{'+'.join(clean_chapters)}"
        else:
            scope_key = f"mock:{subject_id}"
        self.record_session_ending_streak(trailing_streak, scope_key=scope_key)
        return saved

    @staticmethod
    def _compute_trailing_correct_streak(results: Sequence[dict[str, Any]]) -> int:
        streak = 0
        for item in reversed(results):
            if bool(item.get("is_correct")) and not bool(item.get("skipped")):
                streak += 1
            else:
                break
        return streak

    @staticmethod
    def _compute_streak_tier(streak: int) -> int:
        if streak >= 20:
            return 4
        if streak >= 15:
            return 3
        if streak >= 10:
            return 2
        if streak >= 5:
            return 1
        return 0

    @staticmethod
    def _derive_vault_stats(chapter_best_streaks: dict[str, int]) -> tuple[int, dict[str, int]]:
        tier_counts = {"10": 0, "15": 0, "20": 0}
        best_streak = 0
        for val in chapter_best_streaks.values():
            streak = max(0, int(val))
            if streak >= 10 and streak > best_streak:
                best_streak = streak
            if streak >= 20:
                tier_counts["20"] += 1
            elif streak >= 15:
                tier_counts["15"] += 1
            elif streak >= 10:
                tier_counts["10"] += 1
        return best_streak, tier_counts

    def get_session_streak_stats(self) -> dict[str, Any]:
        raw = self.get_pref("session_streak_stats", None)
        empty_counts = {"10": 0, "15": 0, "20": 0}
        if not isinstance(raw, dict):
            return {
                "last_streak": 0,
                "best_streak": 0,
                "best_tier": 0,
                "tier_counts": dict(empty_counts),
                "chapter_best_streaks": {},
            }
        last_streak = max(0, int(raw.get("last_streak", 0) or 0))
        raw_chapters = raw.get("chapter_best_streaks")
        chapter_best_streaks: dict[str, int] = {}
        if isinstance(raw_chapters, dict):
            for k, v in raw_chapters.items():
                clean_k = str(k).strip()
                clean_v = max(0, int(v or 0))
                if clean_k and clean_v >= 10:
                    chapter_best_streaks[clean_k] = clean_v

        best_streak, tier_counts = self._derive_vault_stats(chapter_best_streaks)
        best_tier = self._compute_streak_tier(best_streak)
        return {
            "last_streak": last_streak if last_streak >= 10 else 0,
            "best_streak": best_streak,
            "best_tier": best_tier,
            "tier_counts": tier_counts,
            "chapter_best_streaks": chapter_best_streaks,
        }

    def record_session_ending_streak(
        self,
        ending_streak: int,
        scope_key: str | None = None,
    ) -> dict[str, Any]:
        """Record the streak held upon finishing a drill session or mock exam.

        Anti-farming per-chapter rule:
        - Each chapter/scope contributes at most ONE flame to the vault, reflecting
          the highest finishing streak achieved in that chapter (10+, 15+, or 20+).
        - Re-running the same chapter never double-counts; beating your prior high
          upgrades that chapter's banked flame tier automatically.
        - Finishing under 10 (or losing a streak mid-session -> 0) never banks a
          flame or pollutes the vault record.
        """
        clamped = max(0, int(ending_streak))
        current = self.get_session_streak_stats()
        chapter_best_streaks: dict[str, int] = dict(current["chapter_best_streaks"])

        clean_scope = (scope_key or "").strip() or "global"
        if clamped >= 10:
            prev_scope_best = chapter_best_streaks.get(clean_scope, 0)
            if clamped > prev_scope_best:
                chapter_best_streaks[clean_scope] = clamped

        best_streak, tier_counts = self._derive_vault_stats(chapter_best_streaks)
        updated = {
            "last_streak": clamped if clamped >= 10 else 0,
            "best_streak": best_streak,
            "best_tier": self._compute_streak_tier(best_streak),
            "tier_counts": tier_counts,
            "chapter_best_streaks": chapter_best_streaks,
        }
        self.set_pref("session_streak_stats", updated)
        return updated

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

    # ------------------------------------------------------------------
    # Persistent Study Streaks & Long-Term Retention Analytics
    # ------------------------------------------------------------------

    def get_study_analytics(self, daily_goal: int = 5) -> dict[str, Any]:
        """Compute daily streaks, spaced-retention (long-term vs short-term), and per-subject progress.

        Reads from ``study_activity_log`` (which has no CASCADE delete) so deleting or
        moving topics/chapters never wipes earned streaks or answer history.
        """
        goal = max(1, int(daily_goal))
        today_utc = datetime.now(UTC).date()
        today_str = today_utc.strftime("%Y-%m-%d")
        seven_days_ago_ms = int((time.time() - 7 * 86400) * 1000)

        day_rows = self._db.fetchall(
            """
            SELECT study_day, COUNT(*) AS total, SUM(is_correct) AS correct
            FROM study_activity_log
            GROUP BY study_day
            ORDER BY study_day ASC;
            """
        )

        day_counts: dict[str, int] = {str(r["study_day"]): int(r["total"] or 0) for r in day_rows}
        today_answered = day_counts.get(today_str, 0)
        total_answered_all_time = sum(day_counts.values())

        qualified_days: list[date] = []
        for day_str, count in day_counts.items():
            if count >= goal:
                try:
                    qualified_days.append(date.fromisoformat(day_str))
                except ValueError:
                    continue
        qualified_days.sort()

        best_daily_streak = 0
        run = 0
        prev_day: date | None = None
        for d in qualified_days:
            if prev_day is not None and (d - prev_day).days == 1:
                run += 1
            else:
                run = 1
            if run > best_daily_streak:
                best_daily_streak = run
            prev_day = d

        # Active streak counts consecutive qualified days ending today or yesterday
        qualified_set = set(qualified_days)
        daily_streak = 0
        cursor = today_utc if today_utc in qualified_set else (today_utc - timedelta(days=1))
        while cursor in qualified_set:
            daily_streak += 1
            cursor -= timedelta(days=1)

        recent_row = self._db.fetchone(
            """
            SELECT COUNT(*) AS total, COALESCE(SUM(is_correct), 0) AS correct
            FROM study_activity_log
            WHERE answered_at_ms >= ?;
            """,
            (seven_days_ago_ms,),
        )
        answered_7d = int(recent_row["total"] or 0) if recent_row else 0
        correct_7d = int(recent_row["correct"] or 0) if recent_row else 0
        recent_7d_accuracy = round((correct_7d / answered_7d) * 100) if answered_7d > 0 else None

        # Spaced-retention (long-term >= 24h gap vs short-term < 24h)
        spaced_row = self._db.fetchone(
            """
            SELECT
                COUNT(*) AS spaced_reviews,
                COALESCE(SUM(is_correct), 0) AS spaced_correct,
                COUNT(DISTINCT CASE WHEN is_correct = 1 AND is_guessed = 0 THEN stable_uid END) AS long_term_retained
            FROM study_activity_log
            WHERE gap_hours >= 24.0;
            """
        )
        spaced_reviews = int(spaced_row["spaced_reviews"] or 0) if spaced_row else 0
        spaced_correct = int(spaced_row["spaced_correct"] or 0) if spaced_row else 0
        long_term_retained = int(spaced_row["long_term_retained"] or 0) if spaced_row else 0
        retention_rate = round((spaced_correct / spaced_reviews) * 100) if spaced_reviews > 0 else None

        # Distinct questions answered correctly overall (to derive short-term-only count)
        short_term_row = self._db.fetchone(
            """
            SELECT COUNT(DISTINCT stable_uid) AS total_correct_uids
            FROM study_activity_log
            WHERE is_correct = 1 AND is_guessed = 0;
            """
        )
        total_correct_uids = int(short_term_row["total_correct_uids"] or 0) if short_term_row else 0
        short_term_only = max(0, total_correct_uids - long_term_retained)

        # Mock exam overview
        mock_row = self._db.fetchone(
            "SELECT COUNT(*) AS cnt, AVG(score_percent) AS avg_score FROM mock_exams;"
        )
        mock_count = int(mock_row["cnt"] or 0) if mock_row else 0
        mock_avg_score = round(float(mock_row["avg_score"])) if (mock_row and mock_row["avg_score"] is not None) else None

        # Per-subject retention & mock stats
        retained_by_subject_rows = self._db.fetchall(
            """
            SELECT subject_id, COUNT(DISTINCT stable_uid) AS retained
            FROM study_activity_log
            WHERE subject_id IS NOT NULL AND gap_hours >= 24.0 AND is_correct = 1 AND is_guessed = 0
            GROUP BY subject_id;
            """
        )
        retained_by_subject = {
            str(r["subject_id"]): int(r["retained"] or 0) for r in retained_by_subject_rows
        }

        mock_by_subject_rows = self._db.fetchall(
            """
            SELECT subject_id, COUNT(*) AS cnt, AVG(score_percent) AS avg_score
            FROM mock_exams
            GROUP BY subject_id;
            """
        )
        mock_by_subject = {
            str(r["subject_id"]): {
                "count": int(r["cnt"] or 0),
                "avg_score": round(float(r["avg_score"])) if r["avg_score"] is not None else None,
            }
            for r in mock_by_subject_rows
        }

        streak_stats = self.get_session_streak_stats()

        return {
            "daily_goal": goal,
            "daily_streak": daily_streak,
            "best_daily_streak": best_daily_streak,
            "best_session_streak": streak_stats["best_streak"],
            "last_session_streak": streak_stats["last_streak"],
            "best_session_streak_tier": streak_stats["best_tier"],
            "session_streak_tiers": streak_stats["tier_counts"],
            "today_answered": today_answered,
            "active_days_total": len(qualified_days),
            "total_answered_all_time": total_answered_all_time,
            "answered_7d": answered_7d,
            "recent_7d_accuracy": recent_7d_accuracy,
            "spaced_reviews": spaced_reviews,
            "long_term_retained": long_term_retained,
            "short_term_only": short_term_only,
            "retention_rate": retention_rate,
            "mock_count": mock_count,
            "mock_avg_score": mock_avg_score,
            "retained_by_subject": retained_by_subject,
            "mock_by_subject": mock_by_subject,
        }
