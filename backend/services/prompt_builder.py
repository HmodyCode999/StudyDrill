"""Context-aware English SDTF prompt builder for StudyDrill v3.0 Content Studio and audits."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from backend.config import get_resource_root
from backend.db.connection import DatabaseManager
from backend.parser.sdtf_serializer import (
    serialize_chapter,
    serialize_question,
    serialize_questions,
    serialize_topic,
)
from backend.repositories.catalog_repo import CatalogRepository
from backend.repositories.glossary_repo import GlossaryRepository
from backend.repositories.question_repo import QuestionRepository

VALID_PROMPT_MODES = frozenset({"new_subject", "new_chapter", "add_content", "audit_upgrade"})
AI_MD_VERSION = "SDTF-v1"
DEFAULT_EXAM_LANGUAGE = "English"
DEFAULT_EXPLANATION_LANGUAGE = "Arabic"
DEFAULT_GUIDE_RELATIVE_PATH = Path("backend") / "prompts" / "sdtf_guide.md"

_SECTION_RE_TEMPLATE = r"<!--\s*SECTION:\s*{name}\s*-->(.*?)<!--\s*END_SECTION:\s*{name}\s*-->"


def _estimate_tokens(text: str) -> int:
    # Conservative mixed English/multilingual heuristic (~3.5 chars per token)
    return max(1, int(len(text) / 3.5)) if text else 0


def _extract_section(markdown: str, section_name: str) -> str:
    pattern = re.compile(_SECTION_RE_TEMPLATE.format(name=re.escape(section_name)), re.DOTALL)
    match = pattern.search(markdown)
    return match.group(1).strip() if match else markdown.strip()


def _normalize_language(raw: str | None, default: str) -> str:
    cleaned = str(raw or "").strip()
    return cleaned if cleaned else default


class PromptBuilder:
    """Reads the internal SDTF guide and injects live database context, language directives, and style samples."""

    def __init__(
        self,
        db: DatabaseManager,
        *,
        ai_md_path: Path | None = None,
    ) -> None:
        self._db = db
        self._ai_md_path = (
            ai_md_path or (get_resource_root() / DEFAULT_GUIDE_RELATIVE_PATH)
        ).resolve()
        self._catalog = CatalogRepository(db)
        self._questions = QuestionRepository(db)
        self._glossary = GlossaryRepository(db)

    @property
    def ai_md_path(self) -> Path:
        return self._ai_md_path

    def load_ai_guide(self) -> str:
        """Read and return the canonical internal SDTF specification from disk."""
        if not self._ai_md_path.exists():
            raise FileNotFoundError(
                f"SDTF prompt guide file not found at {self._ai_md_path}"
            )
        return self._ai_md_path.read_text(encoding="utf-8")

    def build_prompt(
        self,
        *,
        mode: str = "add_content",
        subject_id: str | None = None,
        chapter_id: str | None = None,
        topic_id: str | None = None,
        user_notes: str = "",
        target_question_count: int | None = None,
        question_types: list[str] | None = None,
        question_distribution: dict[str, Any] | None = None,
        style_sample_count: int = 3,
        include_full_spec: bool = True,
        audit_limit: int | None = None,
        audit_offset: int = 0,
        exam_language: str = DEFAULT_EXAM_LANGUAGE,
        explanation_language: str = DEFAULT_EXPLANATION_LANGUAGE,
    ) -> dict[str, Any]:
        """Assemble an English, context-enriched prompt ready for any external AI model."""
        clean_mode = mode.strip().lower()
        if clean_mode not in VALID_PROMPT_MODES:
            raise ValueError(
                f"Invalid prompt mode {mode!r}; expected one of {sorted(VALID_PROMPT_MODES)}"
            )

        resolved_exam_lang = _normalize_language(exam_language, DEFAULT_EXAM_LANGUAGE)
        resolved_expl_lang = _normalize_language(explanation_language, DEFAULT_EXPLANATION_LANGUAGE)

        ai_md = self.load_ai_guide()
        core_spec = _extract_section(ai_md, "CORE_SPEC")
        audit_spec = _extract_section(ai_md, "AUDIT_PROMPT")

        # Resolve contextual entities safely
        topic = self._catalog.get_topic(topic_id) if topic_id else None
        if topic_id and topic is None:
            raise KeyError(f"Topic not found: {topic_id!r}")

        resolved_chapter_id = chapter_id or (topic["chapter_id"] if topic else None)
        chapter = self._catalog.get_chapter(resolved_chapter_id) if resolved_chapter_id else None
        if resolved_chapter_id and chapter is None:
            raise KeyError(f"Chapter not found: {resolved_chapter_id!r}")

        resolved_subject_id = subject_id or (chapter["subject_id"] if chapter else None)
        subject = self._catalog.get_subject(resolved_subject_id) if resolved_subject_id else None
        if resolved_subject_id and subject is None:
            raise KeyError(f"Subject not found: {resolved_subject_id!r}")

        sections: list[str] = []
        existing_topics_count = 0
        samples: list[dict[str, Any]] = []

        if clean_mode == "audit_upgrade":
            if chapter is None and topic is None:
                raise ValueError("audit_upgrade mode requires chapter_id or topic_id")
            sections.append("# StudyDrill v3.0 — Quality Audit & Upgrade Prompt (SDTF v1)")
            sections.append(
                self._build_language_directive(resolved_exam_lang, resolved_expl_lang)
            )
            if include_full_spec:
                sections.append(core_spec)
            sections.append(audit_spec)
            sections.append(self._build_context_block(subject, chapter, topic, include_topics=True))

            existing_topics_count = (
                len(self._catalog.list_topics(chapter_id=chapter["id"], status="active"))
                if chapter
                else 0
            )
            source_block = self._build_audit_source_block(
                chapter_id=chapter["id"] if chapter else None,
                topic_id=topic["id"] if topic else None,
                limit=audit_limit,
                offset=audit_offset,
            )
            sections.append(
                "## Existing SDTF Source to Audit & Upgrade (Preserve All `[@id: ...]` Tags)\n\n```sdtf\n"
                + source_block
                + "\n```"
            )
        else:
            sections.append(self._build_task_header(clean_mode, subject, chapter, topic))
            sections.append(self._build_source_material_gate())
            sections.append(
                self._build_language_directive(resolved_exam_lang, resolved_expl_lang)
            )
            if include_full_spec:
                sections.append(core_spec)
            else:
                sections.append(
                    "## Format Reminder\n"
                    "Follow strict `SDTF v1` plain-text syntax only (`A:/a:`, `*B:/b:` per-option feedback, "
                    "`Ans:` for short answer, `1:/2:` for ordering, `-` bullets for flashcards; never output JSON)."
                )

            context_block = self._build_context_block(
                subject,
                chapter,
                topic,
                include_topics=(clean_mode == "add_content"),
                include_all_subjects=(clean_mode == "new_subject"),
            )
            if context_block:
                sections.append(context_block)

            if chapter is not None:
                existing_topics_count = len(
                    self._catalog.list_topics(chapter_id=chapter["id"], status="active")
                )

            samples = self._select_style_samples(
                subject_id=resolved_subject_id,
                chapter_id=resolved_chapter_id,
                topic_id=topic["id"] if topic else None,
                count=max(0, int(style_sample_count)),
            )
            if samples:
                rendered_samples = serialize_questions(samples, include_ids=False)
                sections.append(
                    "## Existing Bank Style Samples (Match Depth, Rigor, and Structure; Follow the Feedback Style Rule Above)\n\n```sdtf\n"
                    + rendered_samples
                    + "\n```"
                )

        constraints_block = self._build_user_constraints(
            mode=clean_mode,
            user_notes=user_notes,
            target_question_count=target_question_count,
            question_types=question_types,
            question_distribution=question_distribution,
        )
        if constraints_block:
            sections.append(constraints_block)

        if clean_mode != "audit_upgrade":
            sections.append(
                "## Source Material (Required Before Generating)\n"
                "[Attach your lecture PDF, slides, or notes to this message — or paste the source text below before sending.]"
            )

        prompt_text = "\n\n---\n\n".join(part.strip() for part in sections if part.strip())
        return {
            "mode": clean_mode,
            "prompt_text": prompt_text,
            "ai_md_version": AI_MD_VERSION,
            "context_summary": {
                "subject_id": resolved_subject_id,
                "chapter_id": resolved_chapter_id,
                "topic_id": topic["id"] if topic else None,
                "existing_topics_count": existing_topics_count,
                "style_samples_count": len(samples),
                "char_count": len(prompt_text),
                "estimated_tokens": _estimate_tokens(prompt_text),
                "exam_language": resolved_exam_lang,
                "explanation_language": resolved_expl_lang,
            },
        }

    @staticmethod
    def _build_source_material_gate() -> str:
        return (
            "## Mandatory Source Material Gate (Read First — Overrides Output Rule If Missing)\n"
            "- **Strictly Require Source Material:** Check whether the user has attached a file "
            "(PDF, lecture slides, textbook excerpt, or study notes) or pasted source material in this "
            "message or earlier in the conversation.\n"
            "- **If Source Material Is Missing — STOP & ASK:** Do **NOT** invent, guess, or generate "
            "any chapter, topics, questions, or `SDTF v1` block from general knowledge. Instead, reply "
            "briefly asking the user to upload or paste their lecture/chapter material (and chapter name "
            "if not clear inside the file), and wait for them to provide it.\n"
            "- **Once Source Material Is Provided:** Ground 100% of topics, definitions, and questions "
            "in the supplied material, and output valid `SDTF v1` inside a single code block with zero "
            "conversational intro or outro. Only include `Ref:` when verifiable lecture/slide/page "
            "numbers exist in the source (never fabricate `Ref:` values)."
        )

    @staticmethod
    def _build_language_directive(exam_language: str, explanation_language: str) -> str:
        is_arabic = explanation_language.strip().lower() in {"arabic", "ar", "العربية"}
        if is_arabic:
            expl_detail = (
                "Write all per-option feedback (`a:/b:/c:/d:`), `Explain:`, `Summary:`, `Compare:`, "
                "and `Primer` explanations in clear Arabic or academic colloquial Arabic while keeping "
                "all technical terms, commands, and identifiers in English."
            )
        else:
            expl_detail = (
                f"Write all per-option feedback (`a:/b:/c:/d:`), `Explain:`, `Summary:`, `Compare:`, "
                f"and `Primer` explanations clearly and concisely in {explanation_language}, preserving "
                "exact technical terms and code identifiers."
            )

        return (
            "## Language Configuration\n"
            f"- Exam / Question Language: {exam_language}\n"
            f"- Explanation / Simplification Language: {explanation_language}\n"
            f"- Rules: Write all question stems, answer options, ordering steps, and accepted short answers "
            f"in {exam_language}. {expl_detail}\n"
            "- Feedback Style: For **correct** options, write the explanation directly with NO leading "
            "\"Correct\" / confirmation word (the app already highlights correct choices). Only **incorrect** "
            "options may begin with a short \"Incorrect\" label before the reason."
        )

    def _build_task_header(
        self,
        mode: str,
        subject: dict[str, Any] | None,
        chapter: dict[str, Any] | None,
        topic: dict[str, Any] | None,
    ) -> str:
        if mode == "new_subject":
            return (
                "# Task: Create a New Academic Subject in SDTF v1\n"
                "Begin with a `# Subject:` header, followed by `## Chapter:` and `### Topic:` sections, "
                "topic primers (`Summary:/Point:/Compare:/Term:`), and questions with per-option feedback (`a:/b:/c:/d:`)."
            )
        if mode == "new_chapter":
            sub_label = subject["name_en"] or subject["name"] if subject else "the target subject"
            return (
                f"# Task: Create a New Chapter inside Subject \"{sub_label}\" in SDTF v1\n"
                "Begin with a `## Chapter:` header, followed by `### Topic:` blocks, topic primers "
                "(`Summary:/Point:/Compare:/Term:`), and diverse questions with per-option feedback."
            )
        if topic is not None:
            scope_name = f"topic \"{topic['title']}\" (`{topic['slug']}`)"
        elif chapter is not None:
            ch_label = chapter["name_en"] or chapter["name"]
            scope_name = f"chapter \"{ch_label}\" (`{chapter['id']}`)"
        else:
            scope_name = "the selected scope"
        return (
            f"# Task: Generate New Content & Questions for {scope_name} in SDTF v1\n"
            "Reuse existing topic slugs listed below when extending existing topics, or declare a new "
            "`### Topic:` header with a concise, non-colliding `kebab-case` slug."
        )

    def _build_context_block(
        self,
        subject: dict[str, Any] | None,
        chapter: dict[str, Any] | None,
        topic: dict[str, Any] | None,
        *,
        include_topics: bool = True,
        include_all_subjects: bool = False,
    ) -> str:
        lines: list[str] = ["## Live StudyDrill Database Context"]

        if include_all_subjects:
            existing_subs = self._catalog.list_subjects(status="active")
            if existing_subs:
                lines.append("### Existing Subjects (Avoid Colliding IDs):")
                for sub in existing_subs:
                    code_part = f" ({sub['code']})" if sub["code"] else ""
                    en_part = f" / {sub['name_en']}" if sub["name_en"] else ""
                    lines.append(f"- `{sub['id']}` — {sub['name']}{en_part}{code_part}")
            return "\n".join(lines)

        if subject is not None:
            lines.append(
                f"- **Subject:** {subject['name']}"
                + (f" | {subject['name_en']}" if subject["name_en"] else "")
                + (f" | Code: `{subject['code']}`" if subject["code"] else "")
                + f" | ID: `{subject['id']}`"
            )
            if chapter is None:
                existing_chapters = self._catalog.list_chapters(subject_id=subject["id"], status="active")
                if existing_chapters:
                    lines.append("### Existing Chapters in This Subject:")
                    for ch in existing_chapters:
                        q_count = self._questions.count_questions(chapter_id=ch["id"], status="active")
                        lines.append(
                            f"- `{ch['id']}` (Chapter {ch['num']}): {ch['name']} — ({q_count} questions)"
                        )

        if chapter is not None:
            lines.append(
                f"- **Chapter:** {chapter['name']}"
                + (f" | {chapter['name_en']}" if chapter["name_en"] else "")
                + f" | ID: `{chapter['id']}`"
            )
            if chapter["description"]:
                lines.append(f"- **Chapter Description:** {chapter['description']}")

            if include_topics:
                topics_list = self._catalog.list_topics(chapter_id=chapter["id"], status="active")
                if topics_list:
                    lines.append("### Existing Topics in This Chapter:")
                    for t in topics_list:
                        q_count = self._questions.count_questions(topic_id=t["id"], status="active")
                        marker = " <- **(Target Topic)**" if topic and t["id"] == topic["id"] else ""
                        lines.append(f"- `{t['slug']}` — {t['title']} ({q_count} questions){marker}")

                terms = self._glossary.list_terms(chapter_id=chapter["id"], status="active")
                if terms:
                    term_names = ", ".join(t["term"] for t in terms[:25])
                    lines.append(f"- **Existing Glossary Terms ({len(terms)}):** {term_names}")

        if topic is not None:
            primer = self._glossary.get_primer(topic["id"])
            lines.append(f"- **Target Topic Header:** `### Topic: {topic['title']} | {topic['slug']}`")
            if primer and primer.get("summary"):
                lines.append(f"- **Current Topic Summary:** {primer['summary']}")

        return "\n".join(lines) if len(lines) > 1 else ""

    def _select_style_samples(
        self,
        *,
        subject_id: str | None,
        chapter_id: str | None,
        topic_id: str | None,
        count: int,
    ) -> list[dict[str, Any]]:
        if count <= 0:
            return []

        candidates: list[dict[str, Any]] = []
        if topic_id is not None:
            candidates = self._questions.list_questions(topic_id=topic_id, status="active", limit=40)
        if len(candidates) < count and chapter_id is not None:
            candidates = self._questions.list_questions(chapter_id=chapter_id, status="active", limit=60)
        if len(candidates) < count and subject_id is not None:
            candidates = self._questions.list_questions(subject_id=subject_id, status="active", limit=60)
        if not candidates:
            candidates = self._questions.list_questions(status="active", limit=40)

        # Prefer diverse question types and questions that already have rich feedback/explanations
        def _score(q: dict[str, Any]) -> tuple[int, int]:
            fb = q.get("payload", {}).get("option_feedback") or {}
            has_fb = 1 if fb else 0
            has_exp = 1 if q.get("explanation") else 0
            return (has_fb, has_exp)

        ranked = sorted(candidates, key=_score, reverse=True)
        selected: list[dict[str, Any]] = []
        used_types: set[str] = set()
        used_ids: set[str] = set()

        for q in ranked:
            if len(selected) >= count:
                break
            if q["qtype"] not in used_types:
                selected.append(q)
                used_types.add(q["qtype"])
                used_ids.add(q["id"])

        for q in ranked:
            if len(selected) >= count:
                break
            if q["id"] not in used_ids:
                selected.append(q)
                used_ids.add(q["id"])

        return selected

    def _build_audit_source_block(
        self,
        *,
        chapter_id: str | None,
        topic_id: str | None,
        limit: int | None,
        offset: int,
    ) -> str:
        if limit is not None:
            questions = self._questions.list_questions(
                chapter_id=chapter_id if topic_id is None else None,
                topic_id=topic_id,
                status="active",
                limit=limit,
                offset=max(0, offset),
            )
            return "\n\n".join(serialize_question(q, include_id=True) for q in questions)
        if topic_id is not None:
            return serialize_topic(self._db, topic_id, include_ids=True, include_headers=True)
        assert chapter_id is not None
        return serialize_chapter(self._db, chapter_id, include_ids=True, include_headers=True)

    @staticmethod
    def _build_user_constraints(
        *,
        mode: str = "add_content",
        user_notes: str,
        target_question_count: int | None,
        question_types: list[str] | None,
        question_distribution: dict[str, Any] | None = None,
    ) -> str:
        lines: list[str] = []
        dist = question_distribution if isinstance(question_distribution, dict) else {}
        dist_mode = str(dist.get("mode") or "").strip().lower()
        raw_counts = dist.get("type_counts") if isinstance(dist.get("type_counts"), dict) else {}
        raw_percents = dist.get("type_percents") if isinstance(dist.get("type_percents"), dict) else {}

        clean_counts: list[tuple[str, int]] = []
        for k, v in raw_counts.items():
            try:
                num = int(v)
            except (TypeError, ValueError):
                continue
            if num > 0 and str(k).strip():
                clean_counts.append((str(k).strip().lower(), num))

        clean_percents: list[tuple[str, int]] = []
        for k, v in raw_percents.items():
            try:
                pct = int(v)
            except (TypeError, ValueError):
                continue
            if pct > 0 and str(k).strip():
                clean_percents.append((str(k).strip().lower(), pct))

        if mode != "audit_upgrade" and dist_mode == "per_type" and clean_counts:
            total_from_parts = sum(n for _, n in clean_counts)
            breakdown = ", ".join(f"{qt.upper()}: {n}" for qt, n in clean_counts)
            lines.append(
                f"- **Target Question Distribution (Exact Per-Type Counts — {total_from_parts} Total):** {breakdown}."
            )
        elif mode != "audit_upgrade" and dist_mode == "percent" and clean_percents:
            breakdown = ", ".join(f"{qt.upper()}: {pct}%" for qt, pct in clean_percents)
            if target_question_count is not None and int(target_question_count) > 0:
                lines.append(
                    f"- **Target Question Count & Percentage Mix ({int(target_question_count)} Total):** {breakdown}."
                )
            else:
                lines.append(
                    "- **Topic Structure & Coverage (Percentage Mix):** Cover all major concepts organically "
                    f"with the following question-type ratio: {breakdown}."
                )
        elif target_question_count is not None and int(target_question_count) > 0:
            lines.append(f"- **Target Question Count:** {int(target_question_count)} questions.")
        elif mode != "audit_upgrade":
            lines.append(
                "- **Topic Structure & Coverage (No Fixed Question Limit):** Organize the source "
                "material organically into cohesive, well-scoped `### Topic:` sections—do **NOT** "
                "split into tiny micro-topics. Do **NOT** stop at an arbitrary small question cap; "
                "within each topic, generate as many high-value questions as needed to cover every "
                "major angle, definition, mechanism, comparison, practical scenario, edge case, and "
                "common trap present in the source material (zero filler or redundant rephrasing)."
            )

        if question_types and not (dist_mode in {"per_type", "percent"} and (clean_counts or clean_percents)):
            clean_types = [t.strip().lower() for t in question_types if t.strip()]
            if clean_types:
                lines.append(f"- **Requested Question Types:** {', '.join(clean_types)}.")
        if user_notes and user_notes.strip():
            lines.append(f"- **Additional User Notes:** {user_notes.strip()}")
        if not lines:
            return ""
        return "## Task Requirements\n" + "\n".join(lines)
