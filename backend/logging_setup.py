"""Rotating file logging configuration for StudyDrill v3.0."""

from __future__ import annotations

import contextlib
import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

LOGGER_NAMESPACE = "studydrill"
DEFAULT_MAX_BYTES = 5 * 1024 * 1024  # 5 MiB per log file
DEFAULT_BACKUP_COUNT = 5
LOG_FORMAT = "%(asctime)s | %(levelname)-8s | %(name)s | %(threadName)s | %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"


def setup_logging(
    log_file: Path,
    *,
    debug: bool = False,
    max_bytes: int = DEFAULT_MAX_BYTES,
    backup_count: int = DEFAULT_BACKUP_COUNT,
    console: bool | None = None,
) -> logging.Logger:
    """Configure the ``studydrill`` logger hierarchy with a UTF-8 RotatingFileHandler.

    Safe to call multiple times: existing handlers attached to ``studydrill`` are
    flushed, closed, and replaced to avoid duplicate lines or Windows file lock leaks.
    """
    log_file.parent.mkdir(parents=True, exist_ok=True)

    logger = logging.getLogger(LOGGER_NAMESPACE)
    shutdown_logging(logger)

    level = logging.DEBUG if debug else logging.INFO
    logger.setLevel(level)
    logger.propagate = False

    formatter = logging.Formatter(fmt=LOG_FORMAT, datefmt=DATE_FORMAT)

    file_handler = RotatingFileHandler(
        filename=str(log_file),
        maxBytes=max_bytes,
        backupCount=backup_count,
        encoding="utf-8",
        delay=False,
    )
    file_handler.setLevel(level)
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)

    attach_console = debug if console is None else console
    if attach_console and sys.stderr is not None:
        stream_handler = logging.StreamHandler(sys.stderr)
        stream_handler.setLevel(level)
        stream_handler.setFormatter(formatter)
        logger.addHandler(stream_handler)

    logger.debug("Logging initialized at %s (debug=%s)", log_file, debug)
    return logger


def get_logger(name: str) -> logging.Logger:
    """Return a child logger under the ``studydrill`` namespace."""
    if name == LOGGER_NAMESPACE or name.startswith(f"{LOGGER_NAMESPACE}."):
        return logging.getLogger(name)
    return logging.getLogger(f"{LOGGER_NAMESPACE}.{name}")


def shutdown_logging(logger: logging.Logger | None = None) -> None:
    """Flush, close, and detach all handlers on the StudyDrill logger."""
    target = logger or logging.getLogger(LOGGER_NAMESPACE)
    for handler in list(target.handlers):
        with contextlib.suppress(OSError):
            handler.flush()
        with contextlib.suppress(OSError):
            handler.close()
        target.removeHandler(handler)
