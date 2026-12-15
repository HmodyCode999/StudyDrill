"""Atomic, checksum-verified SQL migration runner for StudyDrill SQLite databases."""

from __future__ import annotations

import hashlib
import re
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from backend.db.connection import DatabaseManager
from backend.logging_setup import get_logger

logger = get_logger("db.migrator")

MIGRATION_FILENAME_RE = re.compile(r"^(\d+)_(.+)\.sql$")


class MigrationError(RuntimeError):
    """Base error raised when a database migration fails."""


class MigrationChecksumError(MigrationError):
    """Raised when an already-applied migration file was modified on disk."""


@dataclass(frozen=True, slots=True)
class MigrationFile:
    """Parsed migration script metadata."""

    version: int
    name: str
    path: Path
    sql: str
    checksum: str


@dataclass(frozen=True, slots=True)
class MigrationResult:
    """Summary returned by ``apply_migrations``."""

    applied_versions: tuple[int, ...]
    already_applied_versions: tuple[int, ...]
    current_version: int


def _normalize_sql(raw_sql: str) -> str:
    return raw_sql.replace("\r\n", "\n").replace("\r", "\n")


def _compute_checksum(normalized_sql: str) -> str:
    return hashlib.sha256(normalized_sql.encode("utf-8")).hexdigest()


def split_sql_statements(sql: str) -> list[str]:
    """Split a SQL script into individual complete statements using ``sqlite3.complete_statement``.

    Preserves multi-line statements, string literals containing semicolons, and
    strips pure comment blocks so each statement executes inside an explicit transaction.
    """
    statements: list[str] = []
    buffer: list[str] = []

    for line in _normalize_sql(sql).splitlines():
        stripped = line.strip()
        if not buffer and (not stripped or stripped.startswith("--")):
            continue
        buffer.append(line)
        candidate = "\n".join(buffer)
        if sqlite3.complete_statement(candidate):
            cleaned = candidate.strip()
            if cleaned and cleaned != ";":
                statements.append(cleaned)
            buffer.clear()

    remainder = "\n".join(buffer).strip()
    if remainder and not all(
        not ln.strip() or ln.strip().startswith("--") for ln in remainder.splitlines()
    ):
        raise MigrationError(f"Incomplete SQL statement at end of migration: {remainder[:120]!r}")

    return statements


def discover_migrations(migrations_dir: Path) -> list[MigrationFile]:
    """Discover and sort versioned ``*.sql`` migrations in ``migrations_dir``."""
    directory = Path(migrations_dir)
    if not directory.exists() or not directory.is_dir():
        raise MigrationError(f"Migrations directory does not exist: {directory}")

    discovered: list[MigrationFile] = []
    seen_versions: set[int] = set()

    for path in sorted(directory.iterdir()):
        if not path.is_file() or path.suffix.lower() != ".sql":
            continue
        match = MIGRATION_FILENAME_RE.match(path.name)
        if not match:
            continue
        version = int(match.group(1))
        if version in seen_versions:
            raise MigrationError(f"Duplicate migration version {version} in {directory}")
        seen_versions.add(version)

        normalized_sql = _normalize_sql(path.read_text(encoding="utf-8"))
        discovered.append(
            MigrationFile(
                version=version,
                name=path.name,
                path=path,
                sql=normalized_sql,
                checksum=_compute_checksum(normalized_sql),
            )
        )

    discovered.sort(key=lambda item: item.version)
    return discovered


def apply_migrations(db: DatabaseManager, migrations_dir: Path) -> MigrationResult:
    """Apply all pending SQL migrations atomically and verify applied checksums."""
    migrations = discover_migrations(migrations_dir)
    if not migrations:
        raise MigrationError(f"No migration files found in {migrations_dir}")

    with db.transaction():
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                checksum TEXT NOT NULL,
                applied_at TEXT NOT NULL
            );
            """
        )

    applied_rows = db.fetchall(
        "SELECT version, name, checksum FROM schema_migrations ORDER BY version ASC;"
    )
    applied_map = {int(row["version"]): (str(row["name"]), str(row["checksum"])) for row in applied_rows}

    already_applied: list[int] = []
    newly_applied: list[int] = []

    for mig in migrations:
        if mig.version in applied_map:
            stored_name, stored_checksum = applied_map[mig.version]
            if stored_checksum != mig.checksum:
                raise MigrationChecksumError(
                    f"Migration {mig.version} ({stored_name}) checksum mismatch: "
                    f"database has {stored_checksum[:12]}..., disk has {mig.checksum[:12]}..."
                )
            already_applied.append(mig.version)
            continue

        statements = split_sql_statements(mig.sql)
        now_iso = datetime.now(UTC).isoformat()
        try:
            with db.transaction() as conn:
                for stmt in statements:
                    conn.execute(stmt)
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, checksum, applied_at)
                    VALUES (?, ?, ?, ?);
                    """,
                    (mig.version, mig.name, mig.checksum, now_iso),
                )
        except Exception as exc:
            raise MigrationError(f"Failed applying migration {mig.name}: {exc}") from exc

        newly_applied.append(mig.version)
        logger.info("Applied migration %03d (%s)", mig.version, mig.name)

    current_version = max(
        [*already_applied, *newly_applied, *applied_map.keys()],
        default=0,
    )
    return MigrationResult(
        applied_versions=tuple(newly_applied),
        already_applied_versions=tuple(already_applied),
        current_version=current_version,
    )
