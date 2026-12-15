"""Shared pytest fixtures for StudyDrill v3.0 backend tests."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from backend.config import AppConfig, build_config, get_project_root
from backend.db.connection import DatabaseManager
from backend.db.migrator import apply_migrations
from backend.db.seeder import seed_academic_data
from backend.logging_setup import shutdown_logging
from backend.repositories import (
    BackupRepository,
    CatalogRepository,
    GlossaryRepository,
    ProgressRepository,
    QuestionRepository,
)


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def build_synthetic_seed_dir(root: Path) -> Path:
    """Create a purely synthetic seed tree in tmp_path for backend tests (zero real course data)."""
    seed_root = root / "synthetic_seed"
    _write_json(
        seed_root / "subjects.json",
        [
            {"id": "infosec", "path": "subjects/infosec/subject.json"},
            {"id": "bigdata", "path": "subjects/bigdata/subject.json"},
        ],
    )

    # Subject 1: infosec / ch1 (4 topics, 5 questions per topic = 20 questions)
    _write_json(
        seed_root / "subjects/infosec/subject.json",
        {
            "id": "infosec",
            "name": "Sample Subject Alpha",
            "nameEn": "Sample Subject Alpha",
            "code": "TST101",
            "desc": "Synthetic test subject A",
            "icon": "shield",
            "chapters": ["ch1"],
        },
    )
    ch1_topics = [
        {
            "id": f"sec-t{i}",
            "ar": f"Topic Alpha {i}",
            "primer": {
                "summary": f"Core summary for topic alpha {i}.",
                "points": [
                    {
                        "term": f"TermA{i}",
                        "ar": f"MeaningA{i}",
                        "def": f"Definition of TermA{i}.",
                        "example": f"Example A{i}",
                    }
                ],
                "compare": [
                    {"a": f"TermA{i}", "b": f"TermB{i}", "diff": f"TermA{i} differs from TermB{i}."}
                ],
            },
        }
        for i in range(1, 5)
    ]
    ch1_questions: list[dict[str, Any]] = []
    q_idx = 1
    for t_idx in range(1, 5):
        tid = f"sec-t{t_idx}"
        ch1_questions.extend(
            [
                {
                    "id": f"ch1-{q_idx}",
                    "topic": tid,
                    "type": "mcq",
                    "p": f"Synthetic MCQ {q_idx} for topic {t_idx}?",
                    "o": [f"Opt A{q_idx}", f"Opt B{q_idx}", f"Opt C{q_idx}", f"Opt D{q_idx}"],
                    "a": 0,
                    "x": f"Opt A{q_idx} is correct.",
                    "ref": f"Ref {q_idx}",
                    "tests": [f"TermA{t_idx}"],
                },
                {
                    "id": f"ch1-{q_idx + 1}",
                    "topic": tid,
                    "type": "tf",
                    "p": f"Synthetic true/false statement {q_idx + 1}.",
                    "a": True,
                    "x": "Statement holds true.",
                    "ref": f"Ref {q_idx + 1}",
                    "tests": [],
                },
                {
                    "id": f"ch1-{q_idx + 2}",
                    "topic": tid,
                    "type": "multi",
                    "p": f"Select all synthetic options for {q_idx + 2}:",
                    "o": [f"Choice 1.{q_idx}", f"Choice 2.{q_idx}", f"Choice 3.{q_idx}", f"Choice 4.{q_idx}"],
                    "a": [0, 2],
                    "x": "Choices 1 and 3 apply.",
                    "ref": f"Ref {q_idx + 2}",
                    "tests": [],
                },
                {
                    "id": f"ch1-{q_idx + 3}",
                    "topic": tid,
                    "type": "short",
                    "p": f"Synthetic blank {q_idx + 3} is _______.",
                    "acc": [f"SYN{q_idx}", "Synthetic"],
                    "x": "Synthetic answer.",
                    "ref": f"Ref {q_idx + 3}",
                    "tests": [],
                },
                {
                    "id": f"ch1-{q_idx + 4}",
                    "topic": tid,
                    "type": "order",
                    "p": f"Order steps for {q_idx + 4}:",
                    "items": ["Step 1", "Step 2", "Step 3"],
                    "x": "1 -> 2 -> 3.",
                    "ref": f"Ref {q_idx + 4}",
                    "tests": [],
                },
            ]
        )
        q_idx += 5

    _write_json(
        seed_root / "subjects/infosec/chapters/ch1/chapter.json",
        {
            "id": "ch1",
            "num": 1,
            "name": "Chapter One",
            "nameEn": "Chapter One",
            "desc": "Synthetic chapter 1",
            "meta": {"examWeight": 50},
            "topics": ch1_topics,
            "glossary": [],
        },
    )
    _write_json(seed_root / "subjects/infosec/chapters/ch1/questions.json", ch1_questions)

    # Subject 2: bigdata / bd1, bd4, bd5, bdp
    _write_json(
        seed_root / "subjects/bigdata/subject.json",
        {
            "id": "bigdata",
            "name": "Sample Subject Beta",
            "nameEn": "Sample Subject Beta",
            "code": "TST202",
            "desc": "Synthetic test subject B",
            "icon": "database",
            "chapters": ["bd1", "bd4", "bd5", "bdp"],
        },
    )
    bd1_questions = [
        {
            "id": f"bd1-{i}",
            "topic": "bd1-basics" if i % 2 == 1 else "bd1-t2",
            "type": "mcq",
            "p": f"Synthetic Beta MCQ question {i}?",
            "o": [f"Alpha {i}", f"Beta {i}", f"Gamma {i}", f"Delta {i}"],
            "a": i % 4,
            "x": f"Explanation for synthetic Beta MCQ {i}.",
            "ref": f"Slide {i}",
            "tests": ["BetaTerm"],
        }
        for i in range(1, 17)
    ]
    _write_json(
        seed_root / "subjects/bigdata/chapters/bd1/chapter.json",
        {
            "id": "bd1",
            "num": 1,
            "name": "Beta Chapter One",
            "nameEn": "Beta Chapter One",
            "desc": "Synthetic beta chapter 1",
            "meta": {},
            "topics": [
                {
                    "id": "bd1-basics",
                    "ar": "Beta Topic One",
                    "primer": {"summary": "Summary for beta topic one.", "points": [], "compare": []},
                },
                {
                    "id": "bd1-t2",
                    "ar": "Beta Topic Two",
                    "primer": {"summary": "Summary for beta topic two.", "points": [], "compare": []},
                },
            ],
            "glossary": [],
        },
    )
    _write_json(seed_root / "subjects/bigdata/chapters/bd1/questions.json", bd1_questions)

    _write_json(
        seed_root / "subjects/bigdata/chapters/bd4/chapter.json",
        {
            "id": "bd4",
            "num": 2,
            "name": "Beta Chapter Two",
            "nameEn": "Beta Chapter Two",
            "desc": "Synthetic beta chapter 2",
            "meta": {},
            "topics": [
                {
                    "id": "bd4-t1",
                    "ar": "Beta Four Topic One",
                    "primer": {"summary": "Summary for bd4 topic one.", "points": [], "compare": []},
                }
            ],
            "glossary": [],
        },
    )
    _write_json(
        seed_root / "subjects/bigdata/chapters/bd4/questions.json",
        [
            {
                "id": "bd4-1",
                "topic": "bd4-t1",
                "type": "mcq",
                "p": "Synthetic BD4 question one?",
                "o": ["A1", "B1", "C1", "D1"],
                "a": 0,
                "x": "A1 is correct.",
                "ref": "Slide 4.1",
                "tests": [],
            },
        ],
    )

    _write_json(
        seed_root / "subjects/bigdata/chapters/bd5/chapter.json",
        {
            "id": "bd5",
            "num": 3,
            "name": "Beta Chapter Three",
            "nameEn": "Beta Chapter Three",
            "desc": "Synthetic beta chapter 3",
            "meta": {},
            "topics": [
                {
                    "id": "bd5-yarn",
                    "ar": "Synthetic Topic Yarn",
                    "primer": {"summary": "Summary for bd5-yarn.", "points": [], "compare": []},
                },
                {
                    "id": "bd5-mr",
                    "ar": "Synthetic Topic MR",
                    "primer": {"summary": "Summary for bd5-mr.", "points": [], "compare": []},
                },
            ],
            "glossary": [],
        },
    )
    _write_json(
        seed_root / "subjects/bigdata/chapters/bd5/questions.json",
        [
            {
                "id": "bd5-1",
                "topic": "bd5-mr",
                "type": "mcq",
                "p": "Synthetic BD5 MCQ one?",
                "o": ["Opt 1", "Opt 2", "Opt 3", "Opt 4"],
                "a": 0,
                "x": "Opt 1 is correct.",
                "ref": "Slide 5.1",
                "tests": [],
            },
            {
                "id": "bd5-2",
                "topic": "bd5-mr",
                "type": "tf",
                "p": "Synthetic BD5 boolean check.",
                "a": False,
                "x": "False by definition.",
                "ref": "Slide 5.2",
                "tests": [],
            },
            {
                "id": "bd5-3",
                "topic": "bd5-mr",
                "type": "flash",
                "p": "Compare synthetic concept X and Y:",
                "bullets": ["X: First point", "Y: Second point"],
                "x": "",
                "ref": "Slide 5.3",
                "tests": [],
            },
            {
                "id": "bd5-4",
                "topic": "bd5-yarn",
                "type": "mcq",
                "p": "Synthetic Yarn question?",
                "o": ["Y1", "Y2", "Y3", "Y4"],
                "a": 1,
                "x": "Y2 is correct.",
                "ref": "Slide 5.4",
                "tests": [],
            },
            {
                "id": "bd5-5",
                "topic": "bd5-yarn",
                "type": "mcq",
                "p": "Synthetic Yarn second question?",
                "o": ["Z1", "Z2", "Z3", "Z4"],
                "a": 0,
                "x": "Z1 is correct.",
                "ref": "Slide 5.5",
                "tests": [],
            },
        ],
    )

    bdp_topics = [
        {
            "id": tid,
            "ar": f"Synthetic BDP {tid}",
            "primer": {
                "summary": f"Summary for {tid}.",
                "points": [{"term": f"Point_{tid}", "ar": tid, "def": f"Def {tid}", "example": ""}],
                "compare": [],
            },
        }
        for tid in ("bdp-intro", "bdp-df", "bdp-t3", "bdp-t4", "bdp-t5")
    ]
    bdp_glossary = [
        {
            "term": f"GlossaryTerm{i}",
            "ar": f"Meaning{i}",
            "def": f"Synthetic definition {i}.",
            "topic": "bdp-intro" if i % 2 == 0 else "bdp-df",
        }
        for i in range(1, 7)
    ]
    _write_json(
        seed_root / "subjects/bigdata/chapters/bdp/chapter.json",
        {
            "id": "bdp",
            "num": 4,
            "name": "Beta Chapter Four",
            "nameEn": "Beta Chapter Four",
            "desc": "Synthetic beta chapter 4",
            "meta": {},
            "topics": bdp_topics,
            "glossary": bdp_glossary,
        },
    )
    _write_json(
        seed_root / "subjects/bigdata/chapters/bdp/questions.json",
        [
            {
                "id": f"bdp-{i}",
                "topic": "bdp-df" if i <= 2 else "bdp-intro",
                "type": "mcq",
                "p": f"Synthetic BDP question {i}?",
                "o": [f"PA{i}", f"PB{i}", f"PC{i}", f"PD{i}"],
                "a": 0,
                "x": f"PA{i} is correct.",
                "ref": f"Lab {i}",
                "tests": [],
            }
            for i in range(1, 5)
        ],
    )
    return seed_root


@pytest.fixture(autouse=True)
def _cleanup_loggers() -> Iterator[None]:
    yield
    shutdown_logging()


@pytest.fixture()
def project_root() -> Path:
    return get_project_root()


@pytest.fixture()
def synthetic_seed_dir(tmp_path: Path) -> Path:
    return build_synthetic_seed_dir(tmp_path)


@pytest.fixture()
def app_config(tmp_path: Path, project_root: Path) -> AppConfig:
    return build_config(
        project_root=project_root,
        data_dir_override=tmp_path / "app_data",
        ensure_dirs=True,
    )


@pytest.fixture()
def migrated_db(app_config: AppConfig) -> Iterator[DatabaseManager]:
    db = DatabaseManager(app_config.db_path)
    apply_migrations(db, app_config.migrations_dir)
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def seeded_db(migrated_db: DatabaseManager, synthetic_seed_dir: Path) -> DatabaseManager:
    seed_academic_data(migrated_db, synthetic_seed_dir)
    return migrated_db


@pytest.fixture()
def repos(seeded_db: DatabaseManager, app_config: AppConfig) -> dict[str, object]:
    return {
        "catalog": CatalogRepository(seeded_db),
        "questions": QuestionRepository(seeded_db),
        "glossary": GlossaryRepository(seeded_db),
        "progress": ProgressRepository(seeded_db),
        "backup": BackupRepository(seeded_db, backups_dir=app_config.backups_dir),
    }
