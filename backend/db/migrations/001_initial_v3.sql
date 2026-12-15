-- StudyDrill v3.0 — Initial Production Schema (SQLite WAL + Strict Foreign Keys)
-- Supports active/archived/trashed lifecycle, per-option feedback inside payload_json,
-- chapter-scoped topic slugs, primers, glossary, mastery progress, mock exams, and snapshots.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seed_history (
    seed_name TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    counts_json TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_en TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'book',
    color TEXT NOT NULL DEFAULT '#6366f1',
    exam_date TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'trashed')),
    archived_at TEXT,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    num INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    name_en TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    meta_json TEXT NOT NULL DEFAULT '{}',
    sort_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'trashed')),
    archived_at TEXT,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (id, subject_id)
);

CREATE TABLE IF NOT EXISTS topics (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'trashed')),
    archived_at TEXT,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (chapter_id, slug)
);

CREATE TABLE IF NOT EXISTS topic_primers (
    topic_id TEXT PRIMARY KEY REFERENCES topics(id) ON DELETE CASCADE,
    summary TEXT NOT NULL DEFAULT '',
    points_json TEXT NOT NULL DEFAULT '[]',
    compare_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
    qtype TEXT NOT NULL CHECK (qtype IN ('mcq', 'multi', 'tf', 'short', 'order', 'flash')),
    prompt TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    hint TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    ref TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    content_hash TEXT NOT NULL DEFAULT '',
    answer_hash TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_starred INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
    is_flagged INTEGER NOT NULL DEFAULT 0 CHECK (is_flagged IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'trashed')),
    archived_at TEXT,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (chapter_id, subject_id)
        REFERENCES chapters(id, subject_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS glossary_terms (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
    term TEXT NOT NULL,
    ar TEXT NOT NULL DEFAULT '',
    definition TEXT NOT NULL DEFAULT '',
    example TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'explicit' CHECK (source IN ('explicit', 'custom', 'sdtf')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'trashed')),
    archived_at TEXT,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (chapter_id, term),
    FOREIGN KEY (chapter_id, subject_id)
        REFERENCES chapters(id, subject_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS question_progress (
    question_id TEXT PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    correct INTEGER NOT NULL DEFAULT 0 CHECK (correct >= 0),
    wrong INTEGER NOT NULL DEFAULT 0 CHECK (wrong >= 0),
    streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
    guessed_count INTEGER NOT NULL DEFAULT 0 CHECK (guessed_count >= 0),
    last_result TEXT CHECK (last_result IS NULL OR last_result IN ('correct', 'wrong', 'guessed')),
    last_answered_at INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS active_sessions (
    id TEXT PRIMARY KEY,
    session_type TEXT NOT NULL CHECK (session_type IN ('drill', 'mock')),
    title TEXT NOT NULL DEFAULT '',
    subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    mode TEXT NOT NULL DEFAULT '',
    mode_arg TEXT,
    state_json TEXT NOT NULL,
    started_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mock_exams (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    chapter_ids_json TEXT NOT NULL DEFAULT '[]',
    title TEXT NOT NULL DEFAULT '',
    total_questions INTEGER NOT NULL CHECK (total_questions >= 0),
    correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    score_percent REAL NOT NULL DEFAULT 0.0 CHECK (score_percent >= 0.0 AND score_percent <= 100.0),
    duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
    elapsed_sec INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_sec >= 0),
    results_json TEXT NOT NULL DEFAULT '[]',
    topic_breakdown_json TEXT NOT NULL DEFAULT '{}',
    completed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    reason TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    entity_type TEXT NOT NULL DEFAULT 'database',
    entity_id TEXT,
    snapshot_format TEXT NOT NULL DEFAULT 'json' CHECK (snapshot_format IN ('json', 'sqlite_file')),
    file_path TEXT,
    payload_json TEXT,
    size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_preferences (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Hot-path covering and lookup indexes
CREATE INDEX IF NOT EXISTS idx_subjects_status_order
    ON subjects (status, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_chapters_subject_status_order
    ON chapters (subject_id, status, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_topics_chapter_status_order
    ON topics (chapter_id, status, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_questions_chapter_status_order
    ON questions (chapter_id, status, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_questions_subject_status
    ON questions (subject_id, status, qtype);

CREATE INDEX IF NOT EXISTS idx_questions_topic_status
    ON questions (topic_id, status);

CREATE INDEX IF NOT EXISTS idx_questions_content_hash
    ON questions (content_hash);

CREATE INDEX IF NOT EXISTS idx_questions_flags
    ON questions (status, is_starred, is_flagged);

CREATE INDEX IF NOT EXISTS idx_glossary_chapter_status
    ON glossary_terms (chapter_id, status, sort_order);

CREATE INDEX IF NOT EXISTS idx_glossary_topic
    ON glossary_terms (topic_id);

CREATE INDEX IF NOT EXISTS idx_progress_streak_answered
    ON question_progress (streak, last_answered_at);

CREATE INDEX IF NOT EXISTS idx_mock_exams_subject_completed
    ON mock_exams (subject_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_snapshots_created
    ON snapshots (created_at DESC);
