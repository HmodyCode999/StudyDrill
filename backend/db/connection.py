"""Thread-safe SQLite WAL connection manager with explicit transactions and shutdown checkpoint."""

from __future__ import annotations

import sqlite3
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from backend.logging_setup import get_logger

logger = get_logger("db.connection")

DEFAULT_BUSY_TIMEOUT_MS = 5000
DEFAULT_CACHE_SIZE_KIB = -16000  # 16 MiB


class DatabaseError(RuntimeError):
    """Raised when the database manager encounters an invalid lifecycle state."""


class DatabaseManager:
    """Manages a single hardened SQLite WAL connection serialized by an ``RLock``.

    Guarantees:
    - ``PRAGMA journal_mode = WAL`` (for file-backed databases)
    - ``PRAGMA foreign_keys = ON`` enforced on every connection
    - ``PRAGMA synchronous = NORMAL`` and ``busy_timeout = 5000``
    - Explicit ``BEGIN IMMEDIATE`` transactions with nested ``SAVEPOINT`` support
    - Deterministic ``PRAGMA wal_checkpoint(TRUNCATE)`` on shutdown
    """

    def __init__(
        self,
        db_path: str | Path,
        *,
        busy_timeout_ms: int = DEFAULT_BUSY_TIMEOUT_MS,
    ) -> None:
        self._raw_path = str(db_path)
        self.is_memory = self._raw_path == ":memory:" or self._raw_path.startswith("file::memory:")
        self.db_path = Path(self._raw_path) if not self.is_memory else Path(":memory:")
        self._busy_timeout_ms = busy_timeout_ms
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None
        self._tx_depth = 0
        self._closed = False
        self._connect()

    @property
    def is_closed(self) -> bool:
        with self._lock:
            return self._closed or self._conn is None

    def _connect(self) -> None:
        if not self.is_memory:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)

        conn = sqlite3.connect(
            self._raw_path,
            timeout=max(5.0, self._busy_timeout_ms / 1000.0),
            isolation_level=None,  # Explicit transaction control
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row

        try:
            conn.execute(f"PRAGMA busy_timeout = {int(self._busy_timeout_ms)};")
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute("PRAGMA synchronous = NORMAL;")
            conn.execute("PRAGMA temp_store = MEMORY;")
            conn.execute(f"PRAGMA cache_size = {DEFAULT_CACHE_SIZE_KIB};")
            if not self.is_memory:
                mode_row = conn.execute("PRAGMA journal_mode = WAL;").fetchone()
                journal_mode = str(mode_row[0]).lower() if mode_row else ""
                if journal_mode != "wal":
                    raise DatabaseError(f"Expected WAL journal_mode, got {journal_mode!r}")

            fk_row = conn.execute("PRAGMA foreign_keys;").fetchone()
            if not fk_row or int(fk_row[0]) != 1:
                raise DatabaseError("SQLite foreign_keys PRAGMA failed to enable")
        except Exception:
            conn.close()
            raise

        self._conn = conn
        self._closed = False
        logger.info("Opened SQLite connection at %s (wal=%s)", self._raw_path, not self.is_memory)

    def _require_conn(self) -> sqlite3.Connection:
        if self._closed or self._conn is None:
            raise DatabaseError("Database connection is already closed")
        return self._conn

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """Execute a block atomically using ``BEGIN IMMEDIATE`` or nested ``SAVEPOINT``."""
        with self._lock:
            conn = self._require_conn()
            is_outer = self._tx_depth == 0
            savepoint_name = f"sp_{self._tx_depth}"
            if is_outer:
                conn.execute("BEGIN IMMEDIATE;")
            else:
                conn.execute(f"SAVEPOINT {savepoint_name};")
            self._tx_depth += 1
            try:
                yield conn
                if is_outer:
                    conn.execute("COMMIT;")
                else:
                    conn.execute(f"RELEASE SAVEPOINT {savepoint_name};")
            except BaseException:
                try:
                    if is_outer:
                        if conn.in_transaction:
                            conn.execute("ROLLBACK;")
                    else:
                        conn.execute(f"ROLLBACK TO SAVEPOINT {savepoint_name};")
                        conn.execute(f"RELEASE SAVEPOINT {savepoint_name};")
                except sqlite3.Error:
                    logger.exception("Rollback failed during transaction recovery")
                raise
            finally:
                self._tx_depth -= 1

    def execute(
        self,
        sql: str,
        params: Sequence[Any] | dict[str, Any] = (),
    ) -> sqlite3.Cursor:
        """Execute a single parameterized SQL statement under the connection lock."""
        with self._lock:
            conn = self._require_conn()
            return conn.execute(sql, params)

    def executemany(
        self,
        sql: str,
        seq_of_params: Sequence[Sequence[Any] | dict[str, Any]],
    ) -> sqlite3.Cursor:
        """Execute a parameterized SQL statement against many rows under the connection lock."""
        with self._lock:
            conn = self._require_conn()
            return conn.executemany(sql, seq_of_params)

    def fetchone(
        self,
        sql: str,
        params: Sequence[Any] | dict[str, Any] = (),
    ) -> sqlite3.Row | None:
        """Execute a query and return a single ``sqlite3.Row`` or ``None``."""
        with self._lock:
            cursor = self.execute(sql, params)
            return cursor.fetchone()

    def fetchall(
        self,
        sql: str,
        params: Sequence[Any] | dict[str, Any] = (),
    ) -> list[sqlite3.Row]:
        """Execute a query and return all rows as ``sqlite3.Row`` objects."""
        with self._lock:
            cursor = self.execute(sql, params)
            return list(cursor.fetchall())

    def scalar(
        self,
        sql: str,
        params: Sequence[Any] | dict[str, Any] = (),
        default: Any = None,
    ) -> Any:
        """Return the first column of the first row, or ``default`` when empty."""
        row = self.fetchone(sql, params)
        if row is None:
            return default
        return row[0]

    def pragma(self, name: str) -> Any:
        """Read a single SQLite PRAGMA value safely."""
        clean_name = name.strip()
        if not clean_name.replace("_", "").isalnum():
            raise ValueError(f"Unsafe PRAGMA identifier: {name!r}")
        return self.scalar(f"PRAGMA {clean_name};")

    def integrity_check(self) -> tuple[bool, list[str]]:
        """Run ``PRAGMA integrity_check`` and return ``(ok, messages)``."""
        rows = self.fetchall("PRAGMA integrity_check;")
        messages = [str(r[0]) for r in rows]
        return (len(messages) == 1 and messages[0].lower() == "ok"), messages

    def checkpoint(self, mode: str = "TRUNCATE") -> tuple[int, int, int]:
        """Run ``PRAGMA wal_checkpoint(<mode>)`` and return ``(busy, log, checkpointed)``."""
        allowed_modes = {"PASSIVE", "FULL", "RESTART", "TRUNCATE"}
        upper = mode.upper()
        if upper not in allowed_modes:
            raise ValueError(f"Invalid checkpoint mode {mode!r}; expected one of {allowed_modes}")
        with self._lock:
            if self.is_memory:
                return (0, 0, 0)
            conn = self._require_conn()
            row = conn.execute(f"PRAGMA wal_checkpoint({upper});").fetchone()
            if row is None:
                return (0, 0, 0)
            result = (int(row[0]), int(row[1]), int(row[2]))
            logger.debug("WAL checkpoint(%s) -> busy=%d log=%d checkpointed=%d", upper, *result)
            return result

    def backup_to_file(self, destination: Path) -> Path:
        """Create a consistent hot SQLite backup using SQLite's online backup API."""
        dest = Path(destination)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp_dest = dest.with_name(f"{dest.name}.tmp")

        with self._lock:
            src_conn = self._require_conn()
            dst_conn = sqlite3.connect(str(tmp_dest))
            try:
                src_conn.backup(dst_conn)
                dst_conn.commit()
            finally:
                dst_conn.close()

        tmp_dest.replace(dest)
        return dest

    def close(self) -> None:
        """Run ``PRAGMA wal_checkpoint(TRUNCATE)`` and close the SQLite connection idempotently."""
        with self._lock:
            if self._closed or self._conn is None:
                return
            conn = self._conn
            try:
                if conn.in_transaction:
                    conn.execute("ROLLBACK;")
                if not self.is_memory:
                    row = conn.execute("PRAGMA wal_checkpoint(TRUNCATE);").fetchone()
                    if row is not None:
                        logger.info(
                            "Shutdown WAL checkpoint(TRUNCATE): busy=%d log=%d checkpointed=%d",
                            int(row[0]),
                            int(row[1]),
                            int(row[2]),
                        )
            except sqlite3.Error:
                logger.exception("Error during shutdown WAL checkpoint")
            finally:
                self._conn = None
                self._closed = True
                try:
                    conn.close()
                except sqlite3.Error:
                    logger.exception("Error closing SQLite connection")

    def __enter__(self) -> DatabaseManager:
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.close()
