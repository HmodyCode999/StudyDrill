"""SQLite WAL database layer, migrations, and academic seed ingestion."""

from backend.db.connection import DatabaseManager
from backend.db.migrator import MigrationResult, apply_migrations
from backend.db.seeder import SeedReport, seed_academic_data

__all__ = [
    "DatabaseManager",
    "MigrationResult",
    "SeedReport",
    "apply_migrations",
    "seed_academic_data",
]
