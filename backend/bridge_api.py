"""Unified PyWebView JS-to-Python API bridge (``window.pywebview.api``) with strict DTO envelopes."""

from __future__ import annotations

import contextlib
import os
import sqlite3
import threading
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from backend.config import APP_VERSION, AppConfig
from backend.db.connection import DatabaseError, DatabaseManager
from backend.file_association import (
    READONLY_EXTERNAL_EXTENSIONS,
    get_sdtf_file_association_status,
    register_sdtf_file_association,
)
from backend.logging_setup import get_logger
from backend.parser.sdtf_parser import build_existing_hash_map, parse_import
from backend.parser.sdtf_serializer import (
    import_sdtf_bundle,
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
from backend.services.prompt_builder import PromptBuilder
from backend.services.structure_ops import StructureOpsService
from backend.window_manager import evaluate_js_with_timeout

logger = get_logger("bridge_api")

EXTERNAL_FILE_MAX_BYTES = 2 * 1024 * 1024
EXTERNAL_MTIME_TOLERANCE_MS = 1500


class _ExternalFileConflictError(Exception):
    """Raised when an external file on disk changed after it was opened."""

    def __init__(self, message: str, details: dict[str, Any]) -> None:
        super().__init__(message)
        self.details = details


def _ok(data: Any) -> dict[str, Any]:
    return {"ok": True, "data": data, "error": None}


def _err(code: str, message: str, details: Any = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        payload["details"] = details
    return {"ok": False, "data": None, "error": payload}


def _require_dict(value: Any, name: str = "payload") -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError(f"Expected JSON object for {name}")
    return value


class BridgeAPI:
    """Facade exposed to the React frontend as ``window.pywebview.api``.

    Every internal dependency is ``_``-prefixed so PyWebView's bridge introspector
    exposes only documented public RPC methods. Every public method returns a uniform
    envelope ``{"ok": bool, "data": Any, "error": dict | None}``.
    """

    def __init__(
        self,
        db: DatabaseManager,
        *,
        config: AppConfig | None = None,
        backups_dir: Path | None = None,
        ai_md_path: Path | None = None,
    ) -> None:
        self._db = db
        self._config = config
        resolved_backups = backups_dir or (config.backups_dir if config is not None else None)
        resolved_ai_md = ai_md_path or (
            config.resource_root / "backend" / "prompts" / "sdtf_guide.md"
            if config is not None
            else None
        )

        self._catalog = CatalogRepository(db)
        self._questions = QuestionRepository(db)
        self._glossary = GlossaryRepository(db)
        self._progress = ProgressRepository(db)
        self._backup = BackupRepository(db, backups_dir=resolved_backups)
        self._prompts = PromptBuilder(db, ai_md_path=resolved_ai_md)
        self._ops = StructureOpsService(db, backup_repo=self._backup)
        self._window: Any | None = None
        self._window_manager: Any | None = None
        self._external_lock = threading.RLock()
        self._authorized_external_paths: set[str] = set()
        self._pending_external_files: list[Path] = []
        self._has_unsaved_changes = False
        self._allow_force_close = False

    def _enqueue_external_file(self, path: Path | str) -> Path | None:
        """Authorize and queue an external `.sdtf` file path launched via OS or IPC."""
        try:
            resolved = Path(path).expanduser().resolve()
        except OSError:
            return None
        if not resolved.is_file():
            return None
        key = str(resolved).lower()
        with self._external_lock:
            self._authorized_external_paths.add(key)
            self._pending_external_files.append(resolved)
        return resolved

    def _authorize_external_path(self, path: Path) -> Path:
        resolved = path.expanduser().resolve()
        with self._external_lock:
            self._authorized_external_paths.add(str(resolved).lower())
        return resolved

    def _is_external_path_authorized(self, path: Path) -> bool:
        key = str(path.expanduser().resolve()).lower()
        with self._external_lock:
            return key in self._authorized_external_paths

    def _read_external_file_payload(self, target: Path) -> dict[str, Any]:
        resolved = target.expanduser().resolve()
        if not resolved.is_file():
            raise FileNotFoundError(f"External file does not exist: {resolved}")
        stat = resolved.stat()
        if stat.st_size > EXTERNAL_FILE_MAX_BYTES:
            raise ValueError(
                f"External file exceeds maximum supported size ({EXTERNAL_FILE_MAX_BYTES // (1024 * 1024)} MB)"
            )
        raw_bytes = resolved.read_bytes()
        try:
            content = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("Selected file is not valid UTF-8 text") from exc
        is_readonly_ext = resolved.suffix.lower() in READONLY_EXTERNAL_EXTENSIONS
        writable = (not is_readonly_ext) and os.access(resolved, os.W_OK)
        return {
            "path": str(resolved),
            "filename": resolved.name,
            "directory": str(resolved.parent),
            "content": content,
            "readonly": not writable,
            "mtime_ms": int(stat.st_mtime * 1000),
            "size_bytes": int(stat.st_size),
        }

    def _attach_window(self, window: Any | None, window_manager: Any | None = None) -> None:
        """Bind the active PyWebView window and optional WindowManager for native OS dialogs and chrome."""
        self._window = window
        if window_manager is not None:
            self._window_manager = window_manager

    def _run(self, fn: Callable[[], Any]) -> dict[str, Any]:
        try:
            return _ok(fn())
        except KeyError as exc:
            msg = exc.args[0] if exc.args else str(exc)
            return _err("NOT_FOUND", str(msg))
        except FileNotFoundError as exc:
            return _err("NOT_FOUND", str(exc))
        except PermissionError as exc:
            return _err("FORBIDDEN", str(exc))
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc))
        except _ExternalFileConflictError as exc:
            return _err("CONFLICT", str(exc), exc.details)
        except sqlite3.IntegrityError as exc:
            return _err("CONFLICT", f"Database constraint violation: {exc}")
        except DatabaseError as exc:
            logger.exception("Database lifecycle error in BridgeAPI")
            return _err("DATABASE_ERROR", str(exc))
        except Exception as exc:
            logger.exception("Unhandled error in BridgeAPI")
            return _err("INTERNAL_ERROR", f"Unexpected backend error: {type(exc).__name__}")

    # ------------------------------------------------------------------
    # System Health & Preferences
    # ------------------------------------------------------------------

    def ping(self) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            journal_mode = str(self._db.pragma("journal_mode") or "memory")
            return {
                "status": "ok",
                "app_version": self._config.version if self._config else APP_VERSION,
                "db_path": str(self._db.db_path),
                "journal_mode": journal_mode,
                "counts": self._catalog.get_catalog_counts(),
            }

        return self._run(_exec)

    def get_preferences(self) -> dict[str, Any]:
        return self._run(self._progress.get_all_prefs)

    def set_preference(self, key: str, value: Any) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            clean_key = str(key).strip()
            if not clean_key:
                raise ValueError("Preference key must not be empty")
            self._progress.set_pref(clean_key, value)
            if (
                clean_key == "theme"
                and isinstance(value, str)
                and value.strip().lower() in {"dark", "light", "paper"}
                and self._window_manager is not None
            ):
                try:
                    self._window_manager.apply_theme(value.strip().lower())
                except Exception:
                    logger.debug("Failed to sync native titlebar theme on set_preference", exc_info=True)
            return {"key": clean_key, "value": value}

        return self._run(_exec)

    def set_native_theme(self, theme: str) -> dict[str, Any]:
        """Synchronize the native Windows titlebar dark/light chrome with the active UI theme."""
        def _exec() -> dict[str, Any]:
            normalized = str(theme or "").strip().lower()
            if normalized not in {"dark", "light", "paper"}:
                raise ValueError("theme must be 'dark', 'light', or 'paper'")
            applied = False
            if self._window_manager is not None:
                applied = bool(self._window_manager.apply_theme(normalized))
            return {"theme": normalized, "applied": applied}

        return self._run(_exec)

    def delete_preference(self, key: str) -> dict[str, Any]:
        return self._run(lambda: {"deleted": self._progress.delete_pref(str(key))})

    # ------------------------------------------------------------------
    # Catalog: Subjects, Chapters, Topics & Primers
    # ------------------------------------------------------------------

    def list_subjects(
        self,
        status: str | None = "active",
        include_stats: bool = True,
    ) -> dict[str, Any]:
        def _exec() -> list[dict[str, Any]]:
            subjects = self._catalog.list_subjects(status=status)
            if not include_stats:
                return subjects
            enriched: list[dict[str, Any]] = []
            for sub in subjects:
                chapters = self._catalog.list_chapters(subject_id=sub["id"], status="active")
                mastery = self._progress.get_mastery_summary(subject_id=sub["id"])
                enriched.append(
                    {
                        **sub,
                        "chapter_count": len(chapters),
                        "question_count": mastery["total"],
                        "mastery": mastery,
                    }
                )
            return enriched

        return self._run(_exec)

    def get_subject(self, subject_id: str) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            sub = self._catalog.get_subject(subject_id)
            if sub is None:
                raise KeyError(f"Subject not found: {subject_id!r}")
            chapters = self._catalog.list_chapters(subject_id=subject_id, status="active")
            enriched_chapters = [
                {
                    **ch,
                    "topic_count": len(self._catalog.list_topics(chapter_id=ch["id"], status="active")),
                    "mastery": self._progress.get_mastery_summary(chapter_id=ch["id"]),
                }
                for ch in chapters
            ]
            return {
                **sub,
                "chapters": enriched_chapters,
                "mastery": self._progress.get_mastery_summary(subject_id=subject_id),
            }

        return self._run(_exec)

    def create_subject(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._catalog.create_subject(
                name=str(data.get("name", "")),
                subject_id=data.get("id") or data.get("subject_id"),
                name_en=str(data.get("name_en", "")),
                code=str(data.get("code", "")),
                description=str(data.get("description", "")),
                icon=str(data.get("icon", "book")),
                color=str(data.get("color", "#6366f1")),
                exam_date=data.get("exam_date"),
                sort_order=data.get("sort_order"),
            )

        return self._run(_exec)

    def update_subject(self, subject_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self._run(lambda: self._catalog.update_subject(subject_id, **_require_dict(payload)))

    def list_chapters(
        self,
        subject_id: str | None = None,
        status: str | None = "active",
        include_stats: bool = True,
    ) -> dict[str, Any]:
        def _exec() -> list[dict[str, Any]]:
            chapters = self._catalog.list_chapters(subject_id=subject_id, status=status)
            if not include_stats:
                return chapters
            return [
                {
                    **ch,
                    "topic_count": len(self._catalog.list_topics(chapter_id=ch["id"], status="active")),
                    "mastery": self._progress.get_mastery_summary(chapter_id=ch["id"]),
                }
                for ch in chapters
            ]

        return self._run(_exec)

    def get_chapter(self, chapter_id: str) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            ch = self._catalog.get_chapter(chapter_id)
            if ch is None:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
            topics = self._catalog.list_topics(chapter_id=chapter_id, status="active")
            enriched_topics = [
                {
                    **t,
                    "primer": self._glossary.get_primer(t["id"]),
                    "mastery": self._progress.get_mastery_summary(topic_id=t["id"]),
                }
                for t in topics
            ]
            glossary_terms = self._glossary.list_terms(chapter_id=chapter_id, status="active")
            return {
                **ch,
                "topics": enriched_topics,
                "glossary_count": len(glossary_terms),
                "mastery": self._progress.get_mastery_summary(chapter_id=chapter_id),
            }

        return self._run(_exec)

    def create_chapter(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            subject_id = str(data.get("subject_id", "")).strip()
            if not subject_id:
                raise ValueError("subject_id is required to create a chapter")
            return self._catalog.create_chapter(
                subject_id=subject_id,
                name=str(data.get("name", "")),
                chapter_id=data.get("id") or data.get("chapter_id"),
                num=data.get("num"),
                name_en=str(data.get("name_en", "")),
                description=str(data.get("description", "")),
                meta=data.get("meta"),
                sort_order=data.get("sort_order"),
            )

        return self._run(_exec)

    def update_chapter(self, chapter_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self._run(lambda: self._catalog.update_chapter(chapter_id, **_require_dict(payload)))

    def list_topics(
        self,
        chapter_id: str,
        status: str | None = "active",
        include_primers: bool = True,
    ) -> dict[str, Any]:
        def _exec() -> list[dict[str, Any]]:
            topics = self._catalog.list_topics(chapter_id=chapter_id, status=status)
            return [
                {
                    **t,
                    "primer": self._glossary.get_primer(t["id"]) if include_primers else None,
                    "mastery": self._progress.get_mastery_summary(topic_id=t["id"]),
                }
                for t in topics
            ]

        return self._run(_exec)

    def create_topic(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            chapter_id = str(data.get("chapter_id", "")).strip()
            if not chapter_id:
                raise ValueError("chapter_id is required to create a topic")
            return self._catalog.create_topic(
                chapter_id=chapter_id,
                title=str(data.get("title", "")),
                slug=data.get("slug"),
                topic_id=data.get("id") or data.get("topic_id"),
                sort_order=data.get("sort_order"),
            )

        return self._run(_exec)

    def update_topic(self, topic_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self._run(lambda: self._catalog.update_topic(topic_id, **_require_dict(payload)))

    def get_topic_primer(self, topic_id: str) -> dict[str, Any]:
        return self._run(lambda: self._glossary.get_primer(topic_id))

    def upsert_topic_primer(self, topic_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._glossary.upsert_primer(
                topic_id,
                summary=str(data.get("summary", "")),
                points=data.get("points"),
                compare=data.get("compare"),
            )

        return self._run(_exec)

    # ------------------------------------------------------------------
    # Questions
    # ------------------------------------------------------------------

    def list_questions(self, filters: dict[str, Any] | None = None) -> dict[str, Any]:
        def _exec() -> list[dict[str, Any]]:
            f = filters or {}
            if not isinstance(f, dict):
                raise ValueError("filters must be a JSON object")
            questions = self._questions.list_questions(
                subject_id=f.get("subject_id"),
                chapter_id=f.get("chapter_id"),
                topic_id=f.get("topic_id"),
                qtype=f.get("qtype"),
                source=f.get("source"),
                status=f.get("status", "active"),
                starred_only=bool(f.get("starred_only", False)),
                flagged_only=bool(f.get("flagged_only", False)),
                tag=f.get("tag"),
                search_query=f.get("search_query"),
                limit=f.get("limit"),
                offset=int(f.get("offset", 0)),
            )
            if not f.get("include_progress", True):
                return questions
            prog_map = self._progress.get_progress_map([q["id"] for q in questions])
            return [{**q, "progress": prog_map.get(q["id"])} for q in questions]

        return self._run(_exec)

    def get_question(self, question_id: str) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            q = self._questions.get_question(question_id)
            if q is None:
                raise KeyError(f"Question not found: {question_id!r}")
            return {**q, "progress": self._progress.get_progress(question_id)}

        return self._run(_exec)

    def create_question(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            chapter_id = str(data.get("chapter_id", "")).strip()
            if not chapter_id:
                raise ValueError("chapter_id is required to create a question")
            chapter = self._catalog.get_chapter(chapter_id)
            if chapter is None:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
            return self._questions.create_question(
                subject_id=str(data.get("subject_id") or chapter["subject_id"]),
                chapter_id=chapter_id,
                topic_id=data.get("topic_id"),
                qtype=str(data.get("qtype", "")),
                prompt=str(data.get("prompt", "")),
                payload=data.get("payload") or {},
                question_id=data.get("id") or data.get("question_id"),
                explanation=str(data.get("explanation", "")),
                hint=str(data.get("hint", "")),
                source=str(data.get("source", "Mine")),
                ref=str(data.get("ref", "")),
                tags=data.get("tags"),
                sort_order=data.get("sort_order"),
                is_starred=bool(data.get("is_starred", False)),
                is_flagged=bool(data.get("is_flagged", False)),
            )

        return self._run(_exec)

    def update_question(self, question_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self._run(
            lambda: self._questions.update_question(question_id, **_require_dict(payload))
        )

    def set_question_flags(
        self,
        question_id: str,
        is_starred: bool | None = None,
        is_flagged: bool | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._questions.set_flags(
                question_id,
                is_starred=is_starred,
                is_flagged=is_flagged,
            )
        )

    def find_duplicate_questions(
        self,
        qtype: str,
        prompt: str,
        chapter_id: str | None = None,
        exclude_question_id: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._questions.find_duplicates(
                qtype,
                prompt,
                chapter_id=chapter_id,
                exclude_question_id=exclude_question_id,
            )
        )

    # ------------------------------------------------------------------
    # Glossary
    # ------------------------------------------------------------------

    def list_glossary(
        self,
        chapter_id: str | None = None,
        subject_id: str | None = None,
        topic_id: str | None = None,
        search_query: str | None = None,
        combined: bool = False,
    ) -> dict[str, Any]:
        def _exec() -> list[dict[str, Any]]:
            if combined and chapter_id is not None:
                items = self._glossary.get_chapter_glossary_combined(chapter_id)
                if search_query and search_query.strip():
                    q = search_query.strip().lower()
                    items = [
                        it
                        for it in items
                        if q in it["term"].lower()
                        or q in it["ar"].lower()
                        or q in it["definition"].lower()
                    ]
                return items
            return self._glossary.list_terms(
                subject_id=subject_id,
                chapter_id=chapter_id,
                topic_id=topic_id,
                search_query=search_query,
            )

        return self._run(_exec)

    def upsert_glossary_term(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            chapter_id = str(data.get("chapter_id", "")).strip()
            chapter = self._catalog.get_chapter(chapter_id)
            if chapter is None:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
            return self._glossary.upsert_term(
                subject_id=str(data.get("subject_id") or chapter["subject_id"]),
                chapter_id=chapter_id,
                term=str(data.get("term", "")),
                ar=str(data.get("ar", "")),
                definition=str(data.get("definition", "")),
                example=str(data.get("example", "")),
                topic_id=data.get("topic_id"),
                source=str(data.get("source", "custom")),
                term_id=data.get("id"),
            )

        return self._run(_exec)

    def delete_glossary_term(self, term_id: str) -> dict[str, Any]:
        return self._run(lambda: {"deleted": self._glossary.delete_term(term_id)})

    # ------------------------------------------------------------------
    # Progress, Stats, Active Sessions & Mock Exams
    # ------------------------------------------------------------------

    def record_attempt(
        self,
        question_id: str,
        is_correct: bool,
        is_guessed: bool = False,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._progress.record_attempt(
                question_id,
                is_correct=bool(is_correct),
                is_guessed=bool(is_guessed),
            )
        )

    def reset_progress(self, question_ids: Sequence[str]) -> dict[str, Any]:
        return self._run(lambda: {"reset_count": self._progress.reset_progress(list(question_ids))})

    def get_mastery_summary(
        self,
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._progress.get_mastery_summary(
                subject_id=subject_id,
                chapter_id=chapter_id,
                topic_id=topic_id,
            )
        )

    def get_study_analytics(self, daily_goal: int = 5) -> dict[str, Any]:
        return self._run(lambda: self._progress.get_study_analytics(daily_goal=daily_goal))

    def record_session_streak(
        self,
        ending_streak: int,
        scope_key: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._progress.record_session_ending_streak(
                ending_streak,
                scope_key=scope_key,
            )
        )

    def get_progress_map(self, question_ids: Sequence[str] | None = None) -> dict[str, Any]:
        return self._run(lambda: self._progress.get_progress_map(question_ids))

    def get_chapter_stats(self, chapter_id: str) -> dict[str, Any]:
        """Return chapter mastery, per-topic stats, per-qtype counts, and confused-term tag radar."""

        def _exec() -> dict[str, Any]:
            if self._catalog.get_chapter(chapter_id) is None:
                raise KeyError(f"Chapter not found: {chapter_id!r}")
            questions = self._questions.list_questions(chapter_id=chapter_id, status="active")
            prog_map = self._progress.get_progress_map([q["id"] for q in questions])

            by_type: dict[str, int] = {qt: 0 for qt in ("mcq", "multi", "tf", "short", "order", "flash")}
            pair_stats: dict[tuple[str, str], dict[str, int]] = {}

            for q in questions:
                by_type[q["qtype"]] = by_type.get(q["qtype"], 0) + 1
                tags = q.get("tags") or []
                if len(tags) >= 2:
                    pair = (min(tags[0], tags[1]), max(tags[0], tags[1]))
                    entry = pair_stats.setdefault(
                        pair, {"questions": 0, "attempts": 0, "correct": 0, "wrong": 0}
                    )
                    entry["questions"] += 1
                    prog = prog_map.get(q["id"])
                    if prog:
                        entry["attempts"] += int(prog["attempts"])
                        entry["correct"] += int(prog["correct"])
                        entry["wrong"] += int(prog["wrong"])

            confused_terms = [
                {
                    "term_a": pair[0],
                    "term_b": pair[1],
                    **stats,
                    "accuracy": (
                        round((stats["correct"] / stats["attempts"]) * 100.0, 1)
                        if stats["attempts"] > 0
                        else None
                    ),
                }
                for pair, stats in sorted(
                    pair_stats.items(),
                    key=lambda item: (-item[1]["wrong"], -item[1]["questions"], item[0]),
                )
            ]

            topics = self._catalog.list_topics(chapter_id=chapter_id, status="active")
            topic_breakdown = [
                {
                    "topic_id": t["id"],
                    "slug": t["slug"],
                    "title": t["title"],
                    "mastery": self._progress.get_mastery_summary(topic_id=t["id"]),
                }
                for t in topics
            ]

            return {
                "chapter_id": chapter_id,
                "mastery": self._progress.get_mastery_summary(chapter_id=chapter_id),
                "by_type": by_type,
                "topics": topic_breakdown,
                "confused_terms": confused_terms,
            }

        return self._run(_exec)

    def get_active_session(self, session_type: str = "drill") -> dict[str, Any]:
        return self._run(lambda: self._progress.get_active_session(session_type))

    def save_active_session(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._progress.save_active_session(
                session_id=str(data.get("id") or data.get("session_id") or "active-drill"),
                session_type=str(data.get("session_type", "drill")),
                state=data.get("state") or {},
                title=str(data.get("title", "")),
                subject_id=data.get("subject_id"),
                chapter_id=data.get("chapter_id"),
                mode=str(data.get("mode", "")),
                mode_arg=data.get("mode_arg"),
            )

        return self._run(_exec)

    def clear_active_session(
        self,
        session_id: str | None = None,
        session_type: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: {
                "cleared_count": self._progress.clear_active_session(
                    session_id=session_id,
                    session_type=session_type,
                )
            }
        )

    def save_mock_exam(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._progress.save_mock_exam(
                subject_id=str(data.get("subject_id", "")),
                chapter_ids=data.get("chapter_ids") or [],
                total_questions=int(data.get("total_questions", 0)),
                correct_count=int(data.get("correct_count", 0)),
                duration_sec=int(data.get("duration_sec", 0)),
                elapsed_sec=int(data.get("elapsed_sec", 0)),
                results=data.get("results") or [],
                topic_breakdown=data.get("topic_breakdown") or {},
                title=str(data.get("title", "")),
                exam_id=data.get("id"),
            )

        return self._run(_exec)

    def list_mock_exams(self, subject_id: str | None = None, limit: int = 50) -> dict[str, Any]:
        return self._run(lambda: self._progress.list_mock_exams(subject_id=subject_id, limit=limit))

    def get_mock_exam(self, exam_id: str) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            exam = self._progress.get_mock_exam(exam_id)
            if exam is None:
                raise KeyError(f"Mock exam not found: {exam_id!r}")
            return exam

        return self._run(_exec)

    def delete_mock_exam(self, exam_id: str) -> dict[str, Any]:
        return self._run(lambda: {"deleted": self._progress.delete_mock_exam(exam_id)})

    # ------------------------------------------------------------------
    # SDTF v1 Bidirectional Engine
    # ------------------------------------------------------------------

    def parse_sdtf(self, text: str, chapter_id: str | None = None) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            existing = (
                self._questions.list_questions(chapter_id=chapter_id, status="active")
                if chapter_id is not None
                else self._questions.list_questions(status="active")
            )
            return parse_import(str(text or ""), existing_hashes=build_existing_hash_map(existing))

        return self._run(_exec)

    def export_sdtf(
        self,
        scope_type: str,
        scope_id: str,
        include_ids: bool = True,
        include_headers: bool = True,
        include_primers: bool = True,
        include_glossary: bool = True,
    ) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            clean_scope = scope_type.strip().lower()
            if clean_scope == "subject":
                text = serialize_subject(
                    self._db,
                    scope_id,
                    include_ids=include_ids,
                    include_headers=include_headers,
                    include_primers=include_primers,
                    include_glossary=include_glossary,
                )
            elif clean_scope == "chapter":
                text = serialize_chapter(
                    self._db,
                    scope_id,
                    include_ids=include_ids,
                    include_headers=include_headers,
                    include_primers=include_primers,
                    include_glossary=include_glossary,
                )
            elif clean_scope == "topic":
                text = serialize_topic(
                    self._db,
                    scope_id,
                    include_ids=include_ids,
                    include_headers=include_headers,
                    include_primers=include_primers,
                    include_glossary=include_glossary,
                )
            else:
                raise ValueError(
                    f"Unsupported scope_type {scope_type!r}; expected 'subject', 'chapter', or 'topic'"
                )
            return {
                "scope_type": clean_scope,
                "scope_id": scope_id,
                "text": text,
                "line_count": len(text.splitlines()) if text else 0,
            }

        return self._run(_exec)

    def preview_sdtf_sync(
        self,
        text: str,
        chapter_id: str,
        topic_id: str | None = None,
        delete_missing: bool = False,
    ) -> dict[str, Any]:
        return self._run(
            lambda: sync_sdtf_to_scope(
                self._db,
                str(text or ""),
                chapter_id=chapter_id,
                topic_id=topic_id,
                delete_missing=bool(delete_missing),
                dry_run=True,
                backup_repo=self._backup,
            )
        )

    def apply_sdtf_sync(
        self,
        text: str,
        chapter_id: str,
        topic_id: str | None = None,
        delete_missing: bool = False,
        reset_progress_on_answer_change: bool = False,
        reset_question_ids: Sequence[str] | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: sync_sdtf_to_scope(
                self._db,
                str(text or ""),
                chapter_id=chapter_id,
                topic_id=topic_id,
                delete_missing=bool(delete_missing),
                reset_progress_on_answer_change=bool(reset_progress_on_answer_change),
                reset_question_ids=reset_question_ids,
                dry_run=False,
                backup_repo=self._backup,
            )
        )

    def import_sdtf_bundle(
        self,
        text: str,
        target_subject_id: str | None = None,
        target_chapter_id: str | None = None,
        target_topic_id: str | None = None,
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        opts = options if isinstance(options, dict) else {}
        selected_raw = opts.get("selected_chapter_ids")
        selected_chapter_ids = (
            [str(cid) for cid in selected_raw]
            if isinstance(selected_raw, list)
            else None
        )
        overrides_raw = opts.get("subject_overrides")
        subject_overrides = overrides_raw if isinstance(overrides_raw, dict) else None
        return self._run(
            lambda: import_sdtf_bundle(
                self._db,
                str(text or ""),
                target_subject_id=target_subject_id,
                target_chapter_id=target_chapter_id,
                target_topic_id=target_topic_id,
                force_new_subject=bool(opts.get("force_new_subject", False)),
                force_new_chapters=bool(opts.get("force_new_chapters", False)),
                selected_chapter_ids=selected_chapter_ids,
                subject_overrides=subject_overrides,
            )
        )

    # ------------------------------------------------------------------
    # AI.md Reference & Prompt Builder
    # ------------------------------------------------------------------

    def get_ai_guide(self) -> dict[str, Any]:
        return self._run(
            lambda: {
                "path": str(self._prompts.ai_md_path),
                "content": self._prompts.load_ai_guide(),
            }
        )

    def get_app_help_doc(self) -> dict[str, Any]:
        """Return the root AI.md user-facing application map for Help & Guide."""
        def _exec() -> dict[str, Any]:
            base_root = (
                self._config.resource_root
                if self._config is not None
                else self._prompts.ai_md_path.parents[2]
            )
            root_ai_md = (base_root / "AI.md").resolve()
            if root_ai_md.is_file():
                return {
                    "path": str(root_ai_md),
                    "content": root_ai_md.read_text(encoding="utf-8"),
                }
            return {
                "path": str(self._prompts.ai_md_path),
                "content": self._prompts.load_ai_guide(),
            }

        return self._run(_exec)

    def build_ai_prompt(
        self,
        mode: str = "add_content",
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            opts = options or {}
            if not isinstance(opts, dict):
                raise ValueError("options must be a JSON object")
            return self._prompts.build_prompt(
                mode=mode,
                subject_id=subject_id,
                chapter_id=chapter_id,
                topic_id=topic_id,
                user_notes=str(opts.get("user_notes", "")),
                target_question_count=opts.get("target_question_count"),
                question_types=opts.get("question_types"),
                question_distribution=opts.get("question_distribution"),
                style_sample_count=int(opts.get("style_sample_count", 3)),
                include_full_spec=bool(opts.get("include_full_spec", True)),
                audit_limit=opts.get("audit_limit"),
                audit_offset=int(opts.get("audit_offset", 0)),
                exam_language=str(opts.get("exam_language") or "English"),
                explanation_language=str(opts.get("explanation_language") or "Arabic"),
            )

        return self._run(_exec)

    # ------------------------------------------------------------------
    # Structural Ops & Lifecycle (Reorder, Split, Merge, Archive, Trash, Purge)
    # ------------------------------------------------------------------

    def reorder_entities(
        self,
        entity_type: str,
        ordered_ids: Sequence[str],
        parent_id: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.reorder_entities(
                entity_type,
                list(ordered_ids),
                parent_id=parent_id,
            )
        )

    def split_chapter(self, source_chapter_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._ops.split_chapter(
                source_chapter_id,
                new_chapter_name=str(data.get("new_chapter_name", "")),
                topic_ids=data.get("topic_ids"),
                question_ids=data.get("question_ids"),
                new_chapter_id=data.get("new_chapter_id"),
                new_chapter_name_en=str(data.get("new_chapter_name_en", "")),
                new_chapter_description=str(data.get("new_chapter_description", "")),
                new_chapter_num=data.get("new_chapter_num"),
                move_related_glossary=bool(data.get("move_related_glossary", True)),
                create_snapshot=bool(data.get("create_snapshot", True)),
            )

        return self._run(_exec)

    def split_topic(self, source_topic_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            data = _require_dict(payload)
            return self._ops.split_topic(
                source_topic_id,
                new_topic_title=str(data.get("new_topic_title", "")),
                question_ids=data.get("question_ids") or [],
                new_topic_slug=data.get("new_topic_slug"),
                create_snapshot=bool(data.get("create_snapshot", True)),
            )

        return self._run(_exec)

    def merge_chapters(
        self,
        source_chapter_ids: Sequence[str],
        target_chapter_id: str,
        archive_sources: bool = False,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.merge_chapters(
                list(source_chapter_ids),
                target_chapter_id,
                archive_sources=bool(archive_sources),
            )
        )

    def merge_topics(
        self,
        source_topic_ids: Sequence[str],
        target_topic_id: str,
        archive_sources: bool = False,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.merge_topics(
                list(source_topic_ids),
                target_topic_id,
                archive_sources=bool(archive_sources),
            )
        )

    def move_chapter(
        self,
        chapter_id: str,
        target_subject_id: str,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.move_chapter(
                chapter_id,
                target_subject_id,
                create_snapshot=bool(create_snapshot),
            )
        )

    def bulk_move_questions(
        self,
        question_ids: Sequence[str],
        target_chapter_id: str,
        target_topic_id: str | None = None,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.bulk_move_questions(
                list(question_ids),
                target_chapter_id=target_chapter_id,
                target_topic_id=target_topic_id,
            )
        )

    def archive_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        return self._run(lambda: self._ops.archive_entity(entity_type, entity_id))

    def trash_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        return self._run(lambda: self._ops.trash_entity(entity_type, entity_id))

    def restore_entity(self, entity_type: str, entity_id: str) -> dict[str, Any]:
        return self._run(lambda: self._ops.restore_entity(entity_type, entity_id))

    def bulk_set_questions_status(self, question_ids: Sequence[str], status: str) -> dict[str, Any]:
        return self._run(lambda: self._ops.bulk_set_questions_status(list(question_ids), status))

    def purge_entity(
        self,
        entity_type: str,
        entity_id: str,
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.purge_entity(
                entity_type,
                entity_id,
                create_snapshot=bool(create_snapshot),
            )
        )

    def purge_questions_bulk(
        self,
        question_ids: Sequence[str],
        create_snapshot: bool = True,
    ) -> dict[str, Any]:
        return self._run(
            lambda: self._ops.purge_questions_bulk(
                list(question_ids),
                create_snapshot=bool(create_snapshot),
            )
        )

    def empty_trash(self, create_snapshot: bool = True) -> dict[str, Any]:
        return self._run(lambda: self._ops.empty_trash(create_snapshot=bool(create_snapshot)))

    def list_lifecycle_items(self, status: str = "trashed") -> dict[str, Any]:
        return self._run(lambda: self._ops.list_lifecycle_items(status=status))

    # ------------------------------------------------------------------
    # Snapshots & Backups
    # ------------------------------------------------------------------

    def list_snapshots(self, reason: str | None = None, limit: int = 50) -> dict[str, Any]:
        return self._run(lambda: self._backup.list_snapshots(reason=reason, limit=limit))

    def create_snapshot(
        self,
        reason: str = "manual",
        label: str = "",
        fmt: str = "json",
    ) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            clean_fmt = fmt.strip().lower()
            if clean_fmt == "json":
                return self._backup.create_json_snapshot(reason=reason, label=label)
            if clean_fmt == "sqlite_file":
                return self._backup.create_sqlite_backup(reason=reason, label=label)
            raise ValueError(f"Unsupported snapshot format {fmt!r}; expected 'json' or 'sqlite_file'")

        return self._run(_exec)

    def restore_snapshot(self, snapshot_id: str) -> dict[str, Any]:
        return self._run(lambda: self._backup.restore_from_snapshot(snapshot_id))

    def delete_snapshot(self, snapshot_id: str) -> dict[str, Any]:
        return self._run(lambda: {"deleted": self._backup.delete_snapshot(snapshot_id)})

    def export_full_backup(self) -> dict[str, Any]:
        return self._run(self._backup.export_full_payload)

    def restore_full_backup(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._run(lambda: self._backup.restore_full_payload(_require_dict(payload)))

    # ------------------------------------------------------------------
    # Native Windows File Dialogs (PyWebView)
    # ------------------------------------------------------------------

    def save_text_dialog(
        self,
        content: str,
        default_filename: str = "studydrill_export.sdtf",
        file_types: Sequence[str] | None = None,
    ) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            if self._window is None:
                raise RuntimeError("Native desktop window is not attached for file dialogs")
            import webview

            dialog_type = getattr(getattr(webview, "FileDialog", webview), "SAVE", 30)
            filters = tuple(str(ft) for ft in file_types) if file_types else (
                "SDTF Package (*.sdtf;*.txt)",
                "All files (*.*)",
            )
            chosen = self._window.create_file_dialog(
                dialog_type,
                save_filename=str(default_filename or "studydrill_export.sdtf"),
                file_types=filters,
            )
            if not chosen:
                return {"saved": False, "cancelled": True, "path": None, "bytes_written": 0}
            target_str = chosen[0] if isinstance(chosen, (list, tuple)) else str(chosen)
            target_path = Path(str(target_str))
            encoded = str(content or "").encode("utf-8")
            target_path.write_bytes(encoded)
            return {
                "saved": True,
                "cancelled": False,
                "path": str(target_path),
                "bytes_written": len(encoded),
            }

        try:
            return _ok(_exec())
        except RuntimeError as exc:
            return _err("NO_WINDOW", str(exc))
        except Exception as exc:
            logger.exception("save_text_dialog failed")
            return _err("INTERNAL_ERROR", f"Failed to save file: {exc}")

    def open_text_dialog(
        self,
        file_types: Sequence[str] | None = None,
    ) -> dict[str, Any]:
        def _exec() -> dict[str, Any]:
            if self._window is None:
                raise RuntimeError("Native desktop window is not attached for file dialogs")
            import webview

            dialog_type = getattr(getattr(webview, "FileDialog", webview), "OPEN", 10)
            filters = tuple(str(ft) for ft in file_types) if file_types else (
                "StudyDrill Text Format (*.sdtf;*.txt;*.md)",
                "All files (*.*)",
            )
            chosen = self._window.create_file_dialog(
                dialog_type,
                allow_multiple=False,
                file_types=filters,
            )
            if not chosen:
                return {
                    "opened": False,
                    "cancelled": True,
                    "path": None,
                    "filename": None,
                    "content": None,
                }
            target_str = chosen[0] if isinstance(chosen, (list, tuple)) else str(chosen)
            target_path = Path(str(target_str))
            if not target_path.exists():
                raise FileNotFoundError(f"Selected file does not exist: {target_path}")
            text = target_path.read_text(encoding="utf-8")
            return {
                "opened": True,
                "cancelled": False,
                "path": str(target_path),
                "filename": target_path.name,
                "content": text,
            }

        try:
            return _ok(_exec())
        except RuntimeError as exc:
            return _err("NO_WINDOW", str(exc))
        except FileNotFoundError as exc:
            return _err("NOT_FOUND", str(exc))
        except UnicodeDecodeError:
            return _err("VALIDATION_ERROR", "Selected file is not valid UTF-8 text")
        except Exception as exc:
            logger.exception("open_text_dialog failed")
            return _err("INTERNAL_ERROR", f"Failed to open file: {exc}")

    # ------------------------------------------------------------------
    # External .sdtf Document Lifecycle & OS File Association
    # ------------------------------------------------------------------

    def consume_pending_external_file(self) -> dict[str, Any]:
        """Pop and read the next OS/IPC-launched external `.sdtf` file if queued."""

        def _exec() -> dict[str, Any]:
            next_path: Path | None = None
            with self._external_lock:
                while self._pending_external_files:
                    candidate = self._pending_external_files.pop(0)
                    if candidate.is_file():
                        next_path = candidate
                        break
            if next_path is None:
                return {"file": None}
            return {"file": self._read_external_file_payload(next_path)}

        return self._run(_exec)

    def open_external_sdtf(self, file_path: str | None = None) -> dict[str, Any]:
        """Open an external `.sdtf` file (via native dialog or reload of an authorized path)."""

        def _exec() -> dict[str, Any]:
            if file_path is not None and str(file_path).strip():
                candidate = Path(str(file_path)).expanduser().resolve()
                if not self._is_external_path_authorized(candidate):
                    raise PermissionError("Reload denied for unauthorized file path")
                return {
                    "opened": True,
                    "cancelled": False,
                    "file": self._read_external_file_payload(candidate),
                }

            if self._window is None:
                raise RuntimeError("Native desktop window is not attached for file dialogs")
            import webview

            dialog_type = getattr(getattr(webview, "FileDialog", webview), "OPEN", 10)
            chosen = self._window.create_file_dialog(
                dialog_type,
                allow_multiple=False,
                file_types=(
                    "StudyDrill Text Format (*.sdtf;*.txt;*.md)",
                    "All files (*.*)",
                ),
            )
            if not chosen:
                return {"opened": False, "cancelled": True, "file": None}
            target_str = chosen[0] if isinstance(chosen, (list, tuple)) else str(chosen)
            resolved = self._authorize_external_path(Path(str(target_str)))
            return {
                "opened": True,
                "cancelled": False,
                "file": self._read_external_file_payload(resolved),
            }

        try:
            return _ok(_exec())
        except RuntimeError as exc:
            return _err("NO_WINDOW", str(exc))
        except PermissionError as exc:
            return _err("FORBIDDEN", str(exc))
        except FileNotFoundError as exc:
            return _err("NOT_FOUND", str(exc))
        except ValueError as exc:
            return _err("VALIDATION_ERROR", str(exc))
        except Exception as exc:
            logger.exception("open_external_sdtf failed")
            return _err("INTERNAL_ERROR", f"Failed to open external SDTF file: {exc}")

    def _should_allow_window_close(self) -> bool:
        """PyWebView close guard: veto immediate close if unsaved changes exist and prompt UI."""
        with self._external_lock:
            if self._allow_force_close or not self._has_unsaved_changes:
                return True
        active_win = self._window
        if active_win is not None:
            def _dispatch_close_prompt() -> None:
                with contextlib.suppress(Exception):
                    evaluate_js_with_timeout(
                        active_win,
                        "window.dispatchEvent(new CustomEvent('studydrill:close-requested'));",
                        timeout_sec=3.0,
                    )

            threading.Thread(
                target=_dispatch_close_prompt,
                name="StudyDrill-ClosePrompt",
                daemon=True,
            ).start()
        return False

    def set_unsaved_changes(self, dirty: bool) -> dict[str, Any]:
        """Track whether an active external or quick editor currently holds unsaved changes."""
        with self._external_lock:
            self._has_unsaved_changes = bool(dirty)
            if self._has_unsaved_changes:
                self._allow_force_close = False
        return _ok({"dirty": self._has_unsaved_changes})

    def confirm_app_close(self) -> dict[str, Any]:
        """Allow and trigger native desktop window close after user confirms save/discard."""
        with self._external_lock:
            self._has_unsaved_changes = False
            self._allow_force_close = True
        active_win = self._window
        if active_win is not None:
            def _destroy_async() -> None:
                time.sleep(0.05)
                with contextlib.suppress(Exception):
                    active_win.destroy()

            threading.Thread(
                target=_destroy_async,
                name="StudyDrill-ConfirmClose",
                daemon=True,
            ).start()
        return _ok({"closing": True})

    def write_external_sdtf(
        self,
        file_path: str,
        content: str,
        expected_mtime_ms: int | None = None,
        force: bool = False,
    ) -> dict[str, Any]:
        """Atomically save updated SDTF text back to an authorized external file with mtime guard."""

        def _exec() -> dict[str, Any]:
            raw_path = str(file_path or "").strip()
            if not raw_path:
                raise ValueError("file_path is required")
            target = Path(raw_path).expanduser().resolve()
            if not self._is_external_path_authorized(target):
                raise PermissionError("Write denied: external file path was not opened in this session")
            if target.suffix.lower() in READONLY_EXTERNAL_EXTENSIONS:
                raise PermissionError(
                    "Write denied: .txt and .md files open read-only in StudyDrill; use Save As (.sdtf) or Add to Library."
                )

            if expected_mtime_ms is not None and not force and target.exists():
                disk_mtime_ms = int(target.stat().st_mtime * 1000)
                if abs(disk_mtime_ms - int(expected_mtime_ms)) > EXTERNAL_MTIME_TOLERANCE_MS:
                    raise _ExternalFileConflictError(
                        "External file was modified on disk since it was opened. Reload or overwrite explicitly.",
                        {
                            "disk_mtime_ms": disk_mtime_ms,
                            "expected_mtime_ms": int(expected_mtime_ms),
                            "path": str(target),
                        },
                    )

            encoded = str(content or "").encode("utf-8")
            tmp_path = target.with_name(f".{target.name}.{os.getpid()}.tmp")
            try:
                tmp_path.write_bytes(encoded)
                os.replace(tmp_path, target)
            except OSError:
                try:
                    if tmp_path.exists():
                        tmp_path.unlink(missing_ok=True)
                except OSError:
                    pass
                # Fallback to direct write if directory blocks temp file creation
                target.write_bytes(encoded)

            stat = target.stat()
            return {
                "saved": True,
                "path": str(target),
                "bytes_written": len(encoded),
                "mtime_ms": int(stat.st_mtime * 1000),
            }

        return self._run(_exec)

    def save_external_sdtf_as(
        self,
        content: str,
        default_filename: str = "questions.sdtf",
    ) -> dict[str, Any]:
        """Save SDTF text to a new path via native dialog and authorize it for auto-save."""

        def _exec() -> dict[str, Any]:
            if self._window is None:
                raise RuntimeError("Native desktop window is not attached for file dialogs")
            import webview

            dialog_type = getattr(getattr(webview, "FileDialog", webview), "SAVE", 30)
            suggested = Path(str(default_filename or "questions.sdtf"))
            if suggested.suffix.lower() in READONLY_EXTERNAL_EXTENSIONS or not suggested.suffix:
                suggested = suggested.with_suffix(".sdtf")
            chosen = self._window.create_file_dialog(
                dialog_type,
                save_filename=suggested.name,
                file_types=(
                    "StudyDrill Text Format (*.sdtf)",
                    "All files (*.*)",
                ),
            )
            if not chosen:
                return {"saved": False, "cancelled": True, "file": None}
            target_str = chosen[0] if isinstance(chosen, (list, tuple)) else str(chosen)
            target = Path(str(target_str))
            if not target.suffix:
                target = target.with_suffix(".sdtf")
            encoded = str(content or "").encode("utf-8")
            target.write_bytes(encoded)
            resolved = self._authorize_external_path(target)
            return {
                "saved": True,
                "cancelled": False,
                "file": self._read_external_file_payload(resolved),
            }

        try:
            return _ok(_exec())
        except RuntimeError as exc:
            return _err("NO_WINDOW", str(exc))
        except Exception as exc:
            logger.exception("save_external_sdtf_as failed")
            return _err("INTERNAL_ERROR", f"Failed to save external SDTF file: {exc}")

    def get_file_association_status(self) -> dict[str, Any]:
        """Return current Windows `.sdtf` file association and custom shell icon status."""

        def _exec() -> dict[str, Any]:
            if self._config is None:
                return {"supported": False, "registered": False}
            return get_sdtf_file_association_status(self._config)

        return self._run(_exec)

    def register_file_association(self) -> dict[str, Any]:
        """Register or repair Windows HKCU `.sdtf` association with custom icon."""

        def _exec() -> dict[str, Any]:
            if self._config is None:
                return {"supported": False, "registered": False}
            return register_sdtf_file_association(self._config, force_notify=True)

        return self._run(_exec)
