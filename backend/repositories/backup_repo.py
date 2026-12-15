"""Snapshot, hot SQLite backup, and full backup export/restore repository."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from backend.db.connection import DatabaseManager
from backend.logging_setup import get_logger

logger = get_logger("repositories.backup")

BACKUP_FORMAT_VERSION = 3

EXPORTABLE_TABLES: tuple[str, ...] = (
    "subjects",
    "chapters",
    "topics",
    "topic_primers",
    "questions",
    "glossary_terms",
    "question_progress",
    "mock_exams",
    "app_preferences",
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


def _row_to_snapshot(row: sqlite3.Row, *, include_payload: bool = False) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": row["id"],
        "reason": row["reason"],
        "label": row["label"],
        "entity_type": row["entity_type"],
        "entity_id": row["entity_id"],
        "snapshot_format": row["snapshot_format"],
        "file_path": row["file_path"],
        "size_bytes": int(row["size_bytes"]),
        "created_at": row["created_at"],
    }
    if include_payload:
        item["payload"] = json.loads(row["payload_json"]) if row["payload_json"] else None
    return item


class BackupRepository:
    """Manages safety snapshots, hot SQLite file backups, and portable JSON export/restore."""

    def __init__(self, db: DatabaseManager, backups_dir: Path | None = None) -> None:
        self._db = db
        self._backups_dir = Path(backups_dir) if backups_dir is not None else None

    def export_full_payload(self) -> dict[str, Any]:
        """Export all user-visible catalog, content, progress, mock history, and preferences."""
        data: dict[str, list[dict[str, Any]]] = {}
        for table in EXPORTABLE_TABLES:
            rows = self._db.fetchall(f"SELECT * FROM {table};")
            data[table] = [dict(row) for row in rows]
        return {
            "format_version": BACKUP_FORMAT_VERSION,
            "exported_at": _utc_now(),
            "tables": data,
        }

    def create_json_snapshot(
        self,
        *,
        reason: str,
        label: str = "",
        entity_type: str = "database",
        entity_id: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Persist a structured JSON snapshot inside the ``snapshots`` table."""
        snapshot_id = f"snap-{uuid.uuid4().hex[:12]}"
        snap_payload = payload if payload is not None else self.export_full_payload()
        encoded = json.dumps(snap_payload, ensure_ascii=False, separators=(",", ":"))
        size_bytes = len(encoded.encode("utf-8"))
        now = _utc_now()

        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO snapshots (
                    id, reason, label, entity_type, entity_id,
                    snapshot_format, file_path, payload_json, size_bytes, created_at
                )
                VALUES (?, ?, ?, ?, ?, 'json', NULL, ?, ?, ?);
                """,
                (
                    snapshot_id,
                    reason.strip() or "manual",
                    label.strip(),
                    entity_type.strip() or "database",
                    entity_id,
                    encoded,
                    size_bytes,
                    now,
                ),
            )

        saved = self.get_snapshot(snapshot_id, include_payload=False)
        assert saved is not None
        return saved

    def create_sqlite_backup(
        self,
        *,
        reason: str = "manual_backup",
        label: str = "",
        backups_dir: Path | None = None,
    ) -> dict[str, Any]:
        """Create a consistent hot SQLite backup file and register it in ``snapshots``."""
        target_dir = Path(backups_dir) if backups_dir is not None else self._backups_dir
        if target_dir is None:
            raise ValueError("backups_dir must be configured to create SQLite file backups")
        target_dir.mkdir(parents=True, exist_ok=True)

        snapshot_id = f"bak-{uuid.uuid4().hex[:12]}"
        stamp = datetime.now(UTC).strftime("%Y%m%d_%H%M%S")
        file_path = target_dir / f"studydrill_{stamp}_{snapshot_id}.db"
        self._db.backup_to_file(file_path)
        size_bytes = file_path.stat().st_size
        now = _utc_now()

        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO snapshots (
                    id, reason, label, entity_type, entity_id,
                    snapshot_format, file_path, payload_json, size_bytes, created_at
                )
                VALUES (?, ?, ?, 'database', NULL, 'sqlite_file', ?, NULL, ?, ?);
                """,
                (
                    snapshot_id,
                    reason.strip() or "manual_backup",
                    label.strip(),
                    str(file_path),
                    size_bytes,
                    now,
                ),
            )

        saved = self.get_snapshot(snapshot_id, include_payload=False)
        assert saved is not None
        return saved

    def list_snapshots(
        self,
        *,
        reason: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        if reason is not None:
            rows = self._db.fetchall(
                """
                SELECT * FROM snapshots
                WHERE reason = ?
                ORDER BY created_at DESC, rowid DESC
                LIMIT ?;
                """,
                (reason, int(limit)),
            )
        else:
            rows = self._db.fetchall(
                "SELECT * FROM snapshots ORDER BY created_at DESC, rowid DESC LIMIT ?;",
                (int(limit),),
            )
        return [_row_to_snapshot(r, include_payload=False) for r in rows]

    def get_snapshot(self, snapshot_id: str, *, include_payload: bool = True) -> dict[str, Any] | None:
        row = self._db.fetchone("SELECT * FROM snapshots WHERE id = ?;", (snapshot_id,))
        return _row_to_snapshot(row, include_payload=include_payload) if row is not None else None

    def delete_snapshot(self, snapshot_id: str, *, delete_file: bool = True) -> bool:
        existing = self.get_snapshot(snapshot_id, include_payload=False)
        if existing is None:
            return False

        with self._db.transaction() as conn:
            cur = conn.execute("DELETE FROM snapshots WHERE id = ?;", (snapshot_id,))
            deleted = cur.rowcount > 0

        if deleted and delete_file and existing["file_path"]:
            self._safe_unlink_backup(Path(existing["file_path"]))
        return deleted

    def prune_snapshots(self, *, keep_latest: int = 30) -> int:
        """Delete oldest snapshots beyond ``keep_latest`` and clean up their files."""
        keep = max(0, int(keep_latest))
        rows = self._db.fetchall(
            """
            SELECT id, file_path FROM snapshots
            ORDER BY created_at DESC, rowid DESC
            LIMIT -1 OFFSET ?;
            """,
            (keep,),
        )
        if not rows:
            return 0

        ids = [str(r["id"]) for r in rows]
        placeholders = ",".join("?" for _ in ids)
        with self._db.transaction() as conn:
            conn.execute(f"DELETE FROM snapshots WHERE id IN ({placeholders});", ids)

        for row in rows:
            if row["file_path"]:
                self._safe_unlink_backup(Path(str(row["file_path"])))
        return len(ids)

    def restore_full_payload(
        self,
        payload: dict[str, Any],
        *,
        create_safety_snapshot: bool = True,
    ) -> dict[str, int]:
        """Atomically restore a v3 JSON export payload, preserving snapshots and migrations."""
        if not isinstance(payload, dict) or payload.get("format_version") != BACKUP_FORMAT_VERSION:
            raise ValueError("Unsupported or malformed StudyDrill v3 backup payload")
        tables = payload.get("tables")
        if not isinstance(tables, dict):
            raise ValueError("Backup payload is missing 'tables' object")

        if create_safety_snapshot:
            self.create_json_snapshot(
                reason="pre_restore",
                label="Automatic safety snapshot before restore",
            )

        restored_counts: dict[str, int] = {}
        delete_order = tuple(reversed(EXPORTABLE_TABLES))

        with self._db.transaction() as conn:
            for table in delete_order:
                conn.execute(f"DELETE FROM {table};")

            for table in EXPORTABLE_TABLES:
                rows = tables.get(table, [])
                if not isinstance(rows, list):
                    raise ValueError(f"Backup table {table!r} must be a list")
                if not rows:
                    restored_counts[table] = 0
                    continue

                columns = list(rows[0].keys())
                if not columns or not all(col.replace("_", "").isalnum() for col in columns):
                    raise ValueError(f"Invalid column names in backup table {table!r}")
                col_sql = ", ".join(columns)
                placeholders = ", ".join("?" for _ in columns)
                values = [tuple(row.get(col) for col in columns) for row in rows]
                conn.executemany(
                    f"INSERT INTO {table} ({col_sql}) VALUES ({placeholders});",
                    values,
                )
                restored_counts[table] = len(values)

        return restored_counts

    def restore_from_snapshot(
        self,
        snapshot_id: str,
        *,
        create_safety_snapshot: bool = True,
    ) -> dict[str, int]:
        """Restore the full database from a previously recorded JSON snapshot."""
        snap = self.get_snapshot(snapshot_id, include_payload=True)
        if snap is None:
            raise KeyError(f"Snapshot not found: {snapshot_id!r}")
        if snap["snapshot_format"] != "json" or not isinstance(snap["payload"], dict):
            raise ValueError(f"Snapshot {snapshot_id!r} is not a restorable JSON snapshot")
        return self.restore_full_payload(
            snap["payload"],
            create_safety_snapshot=create_safety_snapshot,
        )

    def _safe_unlink_backup(self, path: Path) -> None:
        if self._backups_dir is None:
            return
        try:
            resolved_dir = self._backups_dir.resolve()
            resolved_file = path.resolve()
            if resolved_dir in resolved_file.parents:
                resolved_file.unlink(missing_ok=True)
        except OSError:
            logger.debug("Could not unlink old backup file %s", path, exc_info=True)
