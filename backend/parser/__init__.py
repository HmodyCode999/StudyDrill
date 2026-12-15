"""SDTF v1 bidirectional plain-text parser, validator, serializer, and smart sync package."""

from backend.parser.sdtf_parser import (
    OPTION_LETTERS,
    build_existing_hash_map,
    compute_norm_hash,
    parse_import,
    parse_sdtf,
)
from backend.parser.sdtf_serializer import (
    import_sdtf_bundle,
    serialize_chapter,
    serialize_question,
    serialize_questions,
    serialize_subject,
    serialize_topic,
    sync_sdtf_to_scope,
)

__all__ = [
    "OPTION_LETTERS",
    "build_existing_hash_map",
    "compute_norm_hash",
    "import_sdtf_bundle",
    "parse_import",
    "parse_sdtf",
    "serialize_chapter",
    "serialize_question",
    "serialize_questions",
    "serialize_subject",
    "serialize_topic",
    "sync_sdtf_to_scope",
]
