"""Single-instance enforcement via Win32 Named Mutex and token-authenticated loopback IPC."""

from __future__ import annotations

import contextlib
import ctypes
import hmac
import json
import os
import secrets
import socket
import sys
import threading
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from backend.logging_setup import get_logger

logger = get_logger("single_instance")

ERROR_ALREADY_EXISTS = 183
MAX_IPC_PAYLOAD_BYTES = 4096
IPC_CLIENT_TIMEOUT_SEC = 2.0
IPC_ACCEPT_POLL_SEC = 0.25
SECONDARY_RETRY_ATTEMPTS = 10
SECONDARY_RETRY_DELAY_SEC = 0.08


class SingleInstanceError(RuntimeError):
    """Raised when the single-instance synchronization primitive cannot be initialized."""


@dataclass(frozen=True, slots=True)
class FocusSignalResult:
    """Outcome of attempting to focus an already-running primary instance."""

    signaled: bool
    primary_pid: int | None = None
    error: str | None = None


class _Win32Mutex:
    """Thin, 64-bit-safe wrapper around Win32 CreateMutexW / CloseHandle."""

    def __init__(self, name: str) -> None:
        self.name = name
        self._handle: int | None = None
        self._kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        self._kernel32.CreateMutexW.argtypes = [
            ctypes.c_void_p,
            ctypes.c_int,
            ctypes.c_wchar_p,
        ]
        self._kernel32.CreateMutexW.restype = ctypes.c_void_p
        self._kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
        self._kernel32.CloseHandle.restype = ctypes.c_int

    def acquire(self) -> bool:
        """Attempt to acquire the named mutex.

        Returns ``True`` if this process is the primary owner, or ``False`` if
        another process already owns the mutex.
        """
        ctypes.set_last_error(0)
        handle = self._kernel32.CreateMutexW(None, False, self.name)
        last_error = ctypes.get_last_error()
        if not handle:
            raise SingleInstanceError(
                f"CreateMutexW failed for {self.name!r} with Win32 error {last_error}"
            )
        if last_error == ERROR_ALREADY_EXISTS:
            self._kernel32.CloseHandle(handle)
            return False
        self._handle = int(handle)
        return True

    def release(self) -> None:
        """Release the underlying OS mutex handle idempotently."""
        if self._handle is not None:
            handle = self._handle
            self._handle = None
            self._kernel32.CloseHandle(handle)


class _PosixFileMutex:
    """Fallback exclusive file lock for non-Windows platforms."""

    def __init__(self, lock_path: Path) -> None:
        self._path = lock_path.with_suffix(".mutex")
        self._fd: int | None = None

    def acquire(self) -> bool:
        import fcntl  # pragma: no cover - Windows primary target

        self._path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(self._path), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            os.close(fd)
            return False
        self._fd = fd
        return True

    def release(self) -> None:
        if self._fd is not None:
            fd = self._fd
            self._fd = None
            with contextlib.suppress(OSError):
                os.close(fd)


class SingleInstanceGuard:
    """Ensures only one StudyDrill instance runs per data directory.

    The primary instance owns a Win32 Named Mutex and runs an authenticated
    loopback TCP listener (127.0.0.1, ephemeral port, 256-bit random token)
    so any secondary launch wakes and focuses the existing window before exiting.
    """

    def __init__(
        self,
        mutex_name: str,
        lock_file: Path,
        on_focus: Callable[[list[str]], None] | None = None,
    ) -> None:
        self.mutex_name = mutex_name
        self.lock_file = Path(lock_file)
        self._on_focus = on_focus
        self._lock = threading.RLock()
        self._mutex: _Win32Mutex | _PosixFileMutex = (
            _Win32Mutex(mutex_name) if sys.platform == "win32" else _PosixFileMutex(self.lock_file)
        )
        self._is_primary = False
        self._token: str = ""
        self._port: int | None = None
        self._server_socket: socket.socket | None = None
        self._listener_thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._released = False

    @property
    def is_primary(self) -> bool:
        return self._is_primary

    @property
    def ipc_port(self) -> int | None:
        return self._port

    @property
    def ipc_token(self) -> str:
        return self._token

    def set_focus_callback(self, callback: Callable[[list[str]], None]) -> None:
        """Attach or replace the callback invoked when a secondary instance requests focus."""
        with self._lock:
            self._on_focus = callback

    def acquire(self) -> bool:
        """Acquire primary ownership and start the loopback focus IPC server.

        Returns ``True`` if this process became the primary instance, or ``False``
        if another instance already holds the mutex.
        """
        with self._lock:
            if self._is_primary:
                return True
            if self._released:
                self._stop_event.clear()
                self._released = False

            if not self._mutex.acquire():
                logger.info("Single-instance mutex %r already held by another process", self.mutex_name)
                return False

            try:
                self._start_ipc_server()
                self._write_lock_metadata()
                self._is_primary = True
                logger.info(
                    "Acquired primary single-instance lock (mutex=%s, pid=%d, port=%d)",
                    self.mutex_name,
                    os.getpid(),
                    self._port,
                )
                return True
            except Exception:
                self.release()
                raise

    def notify_existing_instance(
        self,
        argv: Sequence[str] | None = None,
        *,
        retries: int = SECONDARY_RETRY_ATTEMPTS,
        retry_delay: float = SECONDARY_RETRY_DELAY_SEC,
    ) -> FocusSignalResult:
        """Signal the primary instance to restore and foreground its window."""
        payload_args = list(argv) if argv is not None else []
        last_error = "lock metadata unavailable"

        for attempt in range(max(1, retries)):
            metadata = self._read_lock_metadata()
            if metadata is None:
                last_error = "lock file missing or unreadable"
                if attempt + 1 < retries:
                    time.sleep(retry_delay)
                continue

            port = metadata.get("port")
            token = metadata.get("token")
            if not isinstance(port, int) or not (1 <= port <= 65535) or not isinstance(token, str):
                last_error = "invalid lock file schema"
                if attempt + 1 < retries:
                    time.sleep(retry_delay)
                continue

            result = send_focus_ipc(port=port, token=token, argv=payload_args)
            if result.signaled:
                logger.info(
                    "Signaled existing primary instance (pid=%s, port=%d) to focus",
                    result.primary_pid,
                    port,
                )
                return result
            last_error = result.error or "ipc send failed"
            if attempt + 1 < retries:
                time.sleep(retry_delay)

        logger.warning("Could not signal existing primary instance: %s", last_error)
        return FocusSignalResult(signaled=False, error=last_error)

    def acquire_or_signal(self, argv: Sequence[str] | None = None) -> tuple[bool, FocusSignalResult | None]:
        """Acquire primary lock, or signal the running primary instance if already active."""
        if self.acquire():
            return True, None
        return False, self.notify_existing_instance(argv)

    def release(self) -> None:
        """Stop the IPC listener, remove owned lock metadata, and release the OS mutex."""
        with self._lock:
            if self._released and not self._is_primary and self._server_socket is None:
                return
            self._released = True
            self._is_primary = False
            self._stop_event.set()

            srv = self._server_socket
            self._server_socket = None
            if srv is not None:
                with contextlib.suppress(OSError):
                    srv.close()

            thread = self._listener_thread
            self._listener_thread = None

        if thread is not None and thread.is_alive() and thread is not threading.current_thread():
            thread.join(timeout=2.0)

        with self._lock:
            self._remove_owned_lock_metadata()
            self._mutex.release()
            self._port = None
            self._token = ""

    def __enter__(self) -> SingleInstanceGuard:
        self.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.release()

    def _start_ipc_server(self) -> None:
        server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(("127.0.0.1", 0))
        server.listen(8)
        server.settimeout(IPC_ACCEPT_POLL_SEC)

        self._token = secrets.token_hex(32)
        self._port = int(server.getsockname()[1])
        self._server_socket = server

        thread = threading.Thread(
            target=self._serve_loop,
            name="StudyDrill-FocusIPC",
            daemon=True,
        )
        self._listener_thread = thread
        thread.start()

    def _serve_loop(self) -> None:
        while not self._stop_event.is_set():
            srv = self._server_socket
            if srv is None:
                break
            try:
                conn, _addr = srv.accept()
            except TimeoutError:
                continue
            except OSError:
                if self._stop_event.is_set():
                    break
                logger.debug("IPC accept interrupted", exc_info=True)
                continue

            try:
                self._handle_client(conn)
            finally:
                with contextlib.suppress(OSError):
                    conn.close()

    def _handle_client(self, conn: socket.socket) -> None:
        conn.settimeout(IPC_CLIENT_TIMEOUT_SEC)
        raw = _recv_line(conn, MAX_IPC_PAYLOAD_BYTES)
        if not raw:
            self._send_json(conn, {"ok": False, "error": "empty_request"})
            return

        try:
            message = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(conn, {"ok": False, "error": "invalid_json"})
            return

        if not isinstance(message, dict):
            self._send_json(conn, {"ok": False, "error": "invalid_payload"})
            return

        provided_token = message.get("token")
        if not isinstance(provided_token, str) or not hmac.compare_digest(
            provided_token, self._token
        ):
            logger.warning("Rejected unauthorized IPC request on port %s", self._port)
            self._send_json(conn, {"ok": False, "error": "unauthorized"})
            return

        cmd = message.get("cmd")
        if cmd != "focus":
            self._send_json(conn, {"ok": False, "error": f"unknown_command:{cmd}"})
            return

        raw_args = message.get("args", [])
        args = [str(item) for item in raw_args] if isinstance(raw_args, list) else []

        with self._lock:
            callback = self._on_focus

        if callback is not None:
            try:
                callback(args)
            except Exception:
                logger.exception("Focus callback raised an error during IPC handling")
                self._send_json(conn, {"ok": False, "error": "focus_callback_failed"})
                return

        self._send_json(conn, {"ok": True, "pid": os.getpid()})

    @staticmethod
    def _send_json(conn: socket.socket, payload: dict[str, object]) -> None:
        try:
            encoded = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
            conn.sendall(encoded)
        except OSError:
            pass

    def _write_lock_metadata(self) -> None:
        self.lock_file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "pid": os.getpid(),
            "port": self._port,
            "token": self._token,
            "mutex": self.mutex_name,
            "started_at": datetime.now(UTC).isoformat(),
        }
        tmp_path = self.lock_file.with_name(f"{self.lock_file.name}.{os.getpid()}.tmp")
        tmp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(tmp_path, self.lock_file)

    def _read_lock_metadata(self) -> dict[str, object] | None:
        if not self.lock_file.exists():
            return None
        try:
            data = json.loads(self.lock_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        return data if isinstance(data, dict) else None

    def _remove_owned_lock_metadata(self) -> None:
        if not self._token or not self.lock_file.exists():
            return
        metadata = self._read_lock_metadata()
        if metadata is None:
            return
        if metadata.get("token") == self._token and metadata.get("pid") == os.getpid():
            try:
                self.lock_file.unlink(missing_ok=True)
            except OSError:
                logger.debug("Failed to remove lock metadata %s", self.lock_file, exc_info=True)


def _recv_line(conn: socket.socket, max_bytes: int) -> bytes:
    """Read a newline-delimited message up to ``max_bytes`` from a TCP socket."""
    chunks = bytearray()
    while len(chunks) < max_bytes:
        try:
            chunk = conn.recv(min(1024, max_bytes - len(chunks)))
        except OSError:
            break
        if not chunk:
            break
        newline_idx = chunk.find(b"\n")
        if newline_idx != -1:
            chunks.extend(chunk[:newline_idx])
            break
        chunks.extend(chunk)
    return bytes(chunks)


def send_focus_ipc(
    *,
    port: int,
    token: str,
    argv: Sequence[str] | None = None,
    timeout: float = IPC_CLIENT_TIMEOUT_SEC,
) -> FocusSignalResult:
    """Send an authenticated focus request to a loopback SingleInstanceGuard listener."""
    payload = {
        "cmd": "focus",
        "token": token,
        "args": [str(a) for a in (argv or [])],
    }
    encoded = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")

    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout) as sock:
            sock.settimeout(timeout)
            sock.sendall(encoded)
            raw_reply = _recv_line(sock, MAX_IPC_PAYLOAD_BYTES)
    except OSError as exc:
        return FocusSignalResult(signaled=False, error=f"socket_error:{exc}")

    if not raw_reply:
        return FocusSignalResult(signaled=False, error="empty_response")

    try:
        reply = json.loads(raw_reply.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return FocusSignalResult(signaled=False, error="invalid_response_json")

    if not isinstance(reply, dict):
        return FocusSignalResult(signaled=False, error="invalid_response_type")

    if reply.get("ok") is True:
        pid_val = reply.get("pid")
        return FocusSignalResult(
            signaled=True,
            primary_pid=int(pid_val) if isinstance(pid_val, int) else None,
        )
    return FocusSignalResult(
        signaled=False,
        error=str(reply.get("error", "rejected")),
    )
