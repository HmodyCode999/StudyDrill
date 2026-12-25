-- =============================================================================
-- StudyDrill v3.1 — Persistent Study Activity Log
-- Survives topic/chapter/subject moves or deletions (no CASCADE delete) so
-- earned daily streaks, answer counts, and spaced-retention metrics stay intact.
-- =============================================================================

CREATE TABLE IF NOT EXISTS study_activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stable_uid TEXT NOT NULL,
    question_id TEXT,
    subject_id TEXT,
    chapter_id TEXT,
    is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    is_guessed INTEGER NOT NULL DEFAULT 0 CHECK (is_guessed IN (0, 1)),
    gap_hours REAL NOT NULL DEFAULT 0.0,
    answered_at_ms INTEGER NOT NULL,
    study_day TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_study_day
    ON study_activity_log (study_day);

CREATE INDEX IF NOT EXISTS idx_activity_stable_uid
    ON study_activity_log (stable_uid, answered_at_ms);

CREATE INDEX IF NOT EXISTS idx_activity_answered_at
    ON study_activity_log (answered_at_ms);
