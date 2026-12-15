"""Tests for native file dialogs and full backup roundtrip on BridgeAPI."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from backend.bridge_api import BridgeAPI
from backend.db.connection import DatabaseManager


class _FakeWindow:
    def __init__(self, result: Any) -> None:
        self.result = result
        self.calls: list[tuple[Any, dict[str, Any]]] = []

    def create_file_dialog(self, dialog_type: Any, **kwargs: Any) -> Any:
        self.calls.append((dialog_type, kwargs))
        return self.result


def test_native_file_dialogs_save_and_open(seeded_db: DatabaseManager, tmp_path: Path) -> None:
    api = BridgeAPI(seeded_db)

    # Without attached window -> NO_WINDOW
    no_win = api.save_text_dialog("hello", "test.sdtf")
    assert no_win["ok"] is False
    assert no_win["error"]["code"] == "NO_WINDOW"

    out_file = tmp_path / "exported_chapter.sdtf"
    fake_save_win = _FakeWindow(str(out_file))
    api._attach_window(fake_save_win)

    save_res = api.save_text_dialog("## Chapter: Test | ch-t\n", "exported_chapter.sdtf")
    assert save_res["ok"] is True
    assert save_res["data"]["saved"] is True
    assert Path(save_res["data"]["path"]) == out_file
    assert out_file.read_text(encoding="utf-8") == "## Chapter: Test | ch-t\n"

    # Open dialog reads it back cleanly
    fake_open_win = _FakeWindow((str(out_file),))
    api._attach_window(fake_open_win)

    open_res = api.open_text_dialog()
    assert open_res["ok"] is True
    assert open_res["data"]["opened"] is True
    assert open_res["data"]["filename"] == "exported_chapter.sdtf"
    assert open_res["data"]["content"] == "## Chapter: Test | ch-t\n"

    # User cancels dialog
    api._attach_window(_FakeWindow(None))
    cancel_res = api.open_text_dialog()
    assert cancel_res["ok"] is True
    assert cancel_res["data"]["cancelled"] is True
    assert cancel_res["data"]["opened"] is False


def test_list_topics_includes_mastery_even_when_include_primers_is_false(
    seeded_db: DatabaseManager,
) -> None:
    """list_topics must always include mastery counts even when include_primers=False."""
    api = BridgeAPI(seeded_db)
    res = api.list_topics("bd5", status="active", include_primers=False)
    assert res["ok"] is True
    topics = res["data"]
    assert len(topics) > 0
    for topic in topics:
        assert "mastery" in topic
        assert isinstance(topic["mastery"]["total"], int)
        assert topic["primer"] is None
