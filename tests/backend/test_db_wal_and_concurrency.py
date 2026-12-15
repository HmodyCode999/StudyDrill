"""Tests for SQLite WAL configuration, Foreign Key enforcement, concurrency, and migrations."""

from __future__ import annotations

import sqlite3
import threading
from pathlib import Path

import pytest

from backend.config import AppConfig
from backend.db.connection import DatabaseManager
from backend.db.migrator import MigrationChecksumError, apply_migrations
from backend.repositories import CatalogRepository, ProgressRepository, QuestionRepository


def test_wal_mode_foreign_keys_and_shutdown_checkpoint(app_config: AppConfig) -> None:
    db = DatabaseManager(app_config.db_path)
    apply_migrations(db, app_config.migrations_dir)

    assert str(db.pragma("journal_mode")).lower() == "wal"
    assert int(db.pragma("foreign_keys")) == 1
    ok, messages = db.integrity_check()
    assert ok is True
    assert messages == ["ok"]

    # Generate writes so WAL file exists, then close and verify TRUNCATE checkpoint
    catalog = CatalogRepository(db)
    catalog.create_subject(subject_id="waltest", name="WAL Test Subject")
    db.close()
    assert db.is_closed is True

    wal_file = Path(f"{app_config.db_path}-wal")
    assert not wal_file.exists() or wal_file.stat().st_size == 0

    # Reopen and verify persistence after clean WAL truncation
    db2 = DatabaseManager(app_config.db_path)
    try:
        sub = CatalogRepository(db2).get_subject("waltest")
        assert sub is not None
        assert sub["name"] == "WAL Test Subject"
    finally:
        db2.close()


def test_foreign_keys_check_constraints_and_chapter_scoped_topic_slugs(
    migrated_db: DatabaseManager,
) -> None:
    catalog = CatalogRepository(migrated_db)
    qrepo = QuestionRepository(migrated_db)

    sub1 = catalog.create_subject(subject_id="sub1", name="Subject 1")
    sub2 = catalog.create_subject(subject_id="sub2", name="Subject 2")
    ch1 = catalog.create_chapter(subject_id=sub1["id"], chapter_id="c1", name="Ch 1")
    ch2 = catalog.create_chapter(subject_id=sub2["id"], chapter_id="c2", name="Ch 2")

    # Same topic slug is ALLOWED across different chapters (fixes v2 global collision bug)
    t1 = catalog.create_topic(chapter_id=ch1["id"], slug="introduction", title="Introduction 1")
    t2 = catalog.create_topic(chapter_id=ch2["id"], slug="introduction", title="Introduction 2")
    assert t1["id"] != t2["id"]
    assert t1["slug"] == "introduction"
    assert t2["slug"] == "introduction"

    # Duplicate slug INSIDE the same chapter is rejected by UNIQUE(chapter_id, slug)
    with pytest.raises(sqlite3.IntegrityError):
        catalog.create_topic(chapter_id=ch1["id"], slug="introduction", title="Duplicate Introduction")

    # Orphan chapter referencing missing subject is rejected
    with pytest.raises(sqlite3.IntegrityError):
        catalog.create_chapter(subject_id="nonexistent-subject", name="Orphan")

    # Cross-subject/chapter mismatch on question is rejected by composite FK (chapter_id, subject_id)
    with pytest.raises(sqlite3.IntegrityError):
        qrepo.create_question(
            subject_id=sub1["id"],
            chapter_id=ch2["id"],  # belongs to sub2!
            qtype="tf",
            prompt="Mismatched parent?",
            payload={"answer": True},
        )

    # Invalid lifecycle status violates CHECK constraint at SQLite layer
    with pytest.raises(sqlite3.IntegrityError):
        migrated_db.execute(
            "UPDATE subjects SET status = 'deleted_forever' WHERE id = ?;",
            (sub1["id"],),
        )


def test_nested_savepoint_and_outer_rollback(migrated_db: DatabaseManager) -> None:
    catalog = CatalogRepository(migrated_db)
    catalog.create_subject(subject_id="outer", name="Outer")

    with migrated_db.transaction():
        catalog.create_chapter(subject_id="outer", chapter_id="outer-ch1", name="Kept Chapter")
        with pytest.raises(RuntimeError, match="inner_boom"), migrated_db.transaction():
            catalog.create_chapter(
                subject_id="outer",
                chapter_id="outer-ch2",
                name="Rolled Back Inner Chapter",
            )
            raise RuntimeError("inner_boom")

    assert catalog.get_chapter("outer-ch1") is not None
    assert catalog.get_chapter("outer-ch2") is None


def test_multithreaded_concurrent_reads_and_writes(seeded_db: DatabaseManager) -> None:
    progress = ProgressRepository(seeded_db)
    qrepo = QuestionRepository(seeded_db)
    errors: list[BaseException] = []

    sample_ids = [q["id"] for q in qrepo.list_questions(chapter_id="bd1", limit=16)]
    assert len(sample_ids) == 16

    def worker(worker_idx: int) -> None:
        try:
            qid = sample_ids[worker_idx % len(sample_ids)]
            for step in range(30):
                progress.record_attempt(qid, is_correct=(step % 2 == 0), is_guessed=False)
                _ = qrepo.list_questions(chapter_id="bd1", limit=5)
                _ = progress.get_mastery_summary(chapter_id="bd1")
        except BaseException as exc:  # pragma: no cover - captured for assertion
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=20.0)
        assert not t.is_alive()

    assert errors == []
    total_attempts = sum(
        rec["attempts"] for rec in progress.get_progress_map(sample_ids).values()
    )
    assert total_attempts == 8 * 30
    ok, _msgs = seeded_db.integrity_check()
    assert ok is True


def test_migration_idempotency_and_checksum_verification(tmp_path: Path) -> None:
    mig_dir = tmp_path / "migrations"
    mig_dir.mkdir()
    mig_file = mig_dir / "001_init.sql"
    mig_file.write_text(
        "CREATE TABLE IF NOT EXISTS demo (id TEXT PRIMARY KEY, val TEXT NOT NULL);\n",
        encoding="utf-8",
    )

    db = DatabaseManager(tmp_path / "mig_test.db")
    try:
        first = apply_migrations(db, mig_dir)
        assert first.applied_versions == (1,)
        assert first.current_version == 1

        second = apply_migrations(db, mig_dir)
        assert second.applied_versions == ()
        assert second.already_applied_versions == (1,)

        # Tampering with an already-applied migration raises MigrationChecksumError
        mig_file.write_text(
            "CREATE TABLE IF NOT EXISTS demo (id TEXT PRIMARY KEY, val TEXT NOT NULL, extra INT);\n",
            encoding="utf-8",
        )
        with pytest.raises(MigrationChecksumError):
            apply_migrations(db, mig_dir)
    finally:
        db.close()
