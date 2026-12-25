import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@/engine/platform/sha256';
import {
  computeAnswerHash,
  computeNormHash,
  parseImport,
  parseSdtf,
} from '@/engine/sdtf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_PATH = path.resolve(__dirname, '../fixtures/sdtf_golden.json');

interface GoldenCase {
  id: string;
  description: string;
  input: string;
  existing_hashes?: Record<string, { qtype: string; prompt: string }>;
  expected: {
    source_format: 'sdtf' | 'json';
    valid: boolean;
    subjects?: Array<Record<string, unknown>>;
    chapters?: Array<Record<string, unknown>>;
    topics?: Array<Record<string, unknown>>;
    glossary?: Array<Record<string, unknown>>;
    questions?: Array<Record<string, unknown>>;
    questions_count?: number;
    error_codes?: string[];
    errors?: Array<{
      code: string;
      line: number;
      column?: number;
      end_column?: number;
      category?: string;
      offending_text?: string;
    }>;
    warning_codes?: string[];
    warnings?: Array<{
      code: string;
      line: number;
      column?: number;
      end_column?: number;
      category?: string;
      offending_text?: string;
    }>;
  };
}

interface GoldenFixture {
  schema_version: string;
  description: string;
  cases: GoldenCase[];
}

const GOLDEN_DATA = JSON.parse(
  fs.readFileSync(GOLDEN_PATH, 'utf-8')
) as GoldenFixture;

function buildExistingHashes(
  raw?: Record<string, { qtype: string; prompt: string }>
): Map<string, Set<string>> | undefined {
  if (!raw) return undefined;
  const mapping = new Map<string, Set<string>>();
  for (const [qid, spec] of Object.entries(raw)) {
    const digest = computeNormHash(spec.qtype, spec.prompt);
    const set = mapping.get(digest) ?? new Set<string>();
    set.add(qid);
    mapping.set(digest, set);
  }
  return mapping;
}

describe('SDTF v1 Live Frontend Engine — Golden Fixture 100% Parity', () => {
  it('loads the shared golden fixture with all canonical cases', () => {
    expect(GOLDEN_DATA.schema_version).toBe('sdtf-v1-golden-1');
    expect(GOLDEN_DATA.cases.length).toBeGreaterThanOrEqual(14);
  });

  it.each(GOLDEN_DATA.cases)('matches golden case: $id', (testCase) => {
    const existingHashes = buildExistingHashes(testCase.existing_hashes);
    const result = parseImport(testCase.input, { existingHashes });
    const expected = testCase.expected;

    expect(result.source_format).toBe(expected.source_format);
    expect(result.valid).toBe(expected.valid);

    if (expected.subjects) {
      expect(result.subjects).toHaveLength(expected.subjects.length);
      expected.subjects.forEach((want, idx) => {
        const got = result.subjects[idx] as unknown as Record<string, unknown>;
        for (const [key, val] of Object.entries(want)) {
          expect(got[key]).toEqual(val);
        }
      });
    }

    if (expected.chapters) {
      expect(result.chapters).toHaveLength(expected.chapters.length);
      expected.chapters.forEach((want, idx) => {
        const got = result.chapters[idx] as unknown as Record<string, unknown>;
        for (const [key, val] of Object.entries(want)) {
          expect(got[key]).toEqual(val);
        }
      });
    }

    if (expected.topics) {
      expect(result.topics).toHaveLength(expected.topics.length);
      expected.topics.forEach((want, idx) => {
        const got = result.topics[idx] as unknown as Record<string, unknown>;
        for (const [key, val] of Object.entries(want)) {
          expect(got[key]).toEqual(val);
        }
      });
    }

    if (expected.glossary) {
      expect(result.glossary).toHaveLength(expected.glossary.length);
      expected.glossary.forEach((want, idx) => {
        const got = result.glossary[idx] as unknown as Record<string, unknown>;
        for (const [key, val] of Object.entries(want)) {
          expect(got[key]).toEqual(val);
        }
      });
    }

    if (expected.questions) {
      expect(result.questions).toHaveLength(expected.questions.length);
      expected.questions.forEach((want, idx) => {
        const got = result.questions[idx] as unknown as Record<string, unknown>;
        for (const [key, val] of Object.entries(want)) {
          expect(got[key]).toEqual(val);
        }
      });
    }

    if (expected.questions_count !== undefined) {
      expect(result.questions).toHaveLength(expected.questions_count);
    }

    if (expected.error_codes) {
      expect(result.errors.map((e) => e.code)).toEqual(expected.error_codes);
    }

    if (expected.errors) {
      expect(result.errors).toHaveLength(expected.errors.length);
      expected.errors.forEach((wantErr, idx) => {
        const gotErr = result.errors[idx]!;
        expect(gotErr.code).toBe(wantErr.code);
        expect(gotErr.line).toBe(wantErr.line);
        if (wantErr.column !== undefined) expect(gotErr.column).toBe(wantErr.column);
        if (wantErr.end_column !== undefined) expect(gotErr.endColumn).toBe(wantErr.end_column);
        if (wantErr.category !== undefined) expect(gotErr.category).toBe(wantErr.category);
        if (wantErr.offending_text !== undefined) {
          expect(gotErr.offendingText).toBe(wantErr.offending_text);
        }
      });
    }

    if (expected.warning_codes) {
      expect(result.warnings.map((w) => w.code)).toEqual(expected.warning_codes);
    }

    if (expected.warnings) {
      expect(result.warnings).toHaveLength(expected.warnings.length);
      expected.warnings.forEach((wantWarn, idx) => {
        const gotWarn = result.warnings[idx]!;
        expect(gotWarn.code).toBe(wantWarn.code);
        expect(gotWarn.line).toBe(wantWarn.line);
        if (wantWarn.column !== undefined) expect(gotWarn.column).toBe(wantWarn.column);
        if (wantWarn.end_column !== undefined) expect(gotWarn.endColumn).toBe(wantWarn.end_column);
        if (wantWarn.category !== undefined) expect(gotWarn.category).toBe(wantWarn.category);
        if (wantWarn.offending_text !== undefined) {
          expect(gotWarn.offendingText).toBe(wantWarn.offending_text);
        }
      });
    }
  });

  it('handles escaped pipes, multi-line code prompts, empty input, and fine-grained diagnostics', () => {
    const empty = parseImport('   \n\n  ');
    expect(empty.valid).toBe(true);
    expect(empty.questions).toEqual([]);

    const escapedDoc = `
### Topic: Unix Pipes | unix-pipes
Summary: Using pipes in shell
Point: Pipe \\| Operator | Pipe Operator | Connects stdout \\| stdin | ls \\| grep py
Compare: \\| vs > | First chains commands \\| second redirects to file
Term: Filter \\| Stage | Filter Stage | Transforms stream | cat a \\| wc -l

Which symbol pipes stdout to stdin in POSIX shells?
Ans: \\| | pipe
Explain: The vertical bar character pipes streams.
`;
    const res = parseSdtf(escapedDoc);
    expect(res.valid).toBe(true);
    expect(res.topics[0]!.primer!.points[0]!.term).toBe('Pipe | Operator');
    expect(res.topics[0]!.primer!.points[0]!.example).toBe('ls | grep py');
    expect(res.topics[0]!.primer!.compare[0]!.a).toBe('|');
    expect(res.glossary[0]!.term).toBe('Filter | Stage');
    expect((res.questions[0]!.payload as { accepted: string[] }).accepted).toEqual([
      '|',
      'pipe',
    ]);

    const codePrompt = `
What does this PySpark snippet return?
df.filter(df.age > 20).count()
*A: Number of rows with age > 20
a: Correct; count() is an Action returning row count.
B: A new lazy DataFrame
b: Wrong; count() triggers execution immediately.
`;
    const codeRes = parseSdtf(codePrompt);
    expect(codeRes.valid).toBe(true);
    expect(codeRes.questions[0]!.prompt).toContain('\ndf.filter(df.age > 20).count()');

    const badDoc = `Summary: Orphan summary before any topic

[@id:]
Broken id question?
*A: Yes
B: No

Duplicate letter test?
*A: One
A: Two

Order warning test:
1: First
3: Third
2: Second

Bare prompt without body
`;
    const badRes = parseSdtf(badDoc);
    expect(badRes.valid).toBe(false);
    const errCodes = new Set(badRes.errors.map((e) => e.code));
    const warnCodes = new Set(badRes.warnings.map((w) => w.code));
    expect(errCodes.has('INVALID_ID_TAG')).toBe(true);
    expect(errCodes.has('DUPLICATE_OPTION_LETTER')).toBe(true);
    expect(errCodes.has('UNRECOGNIZED_QUESTION_BLOCK')).toBe(true);
    expect(warnCodes.has('ORPHAN_PRIMER_DIRECTIVE')).toBe(true);
    expect(warnCodes.has('NON_SEQUENTIAL_ORDER_NUMBERS')).toBe(true);
  });

  it('matches Python hashlib.sha256 bit-for-bit on ASCII and Arabic UTF-8 strings', () => {
    // Standard FIPS 180-4 vectors
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    // Exact parity check on Arabic UTF-8 and normalized prompt hashing
    // Exact cross-language parity with Python backend/db/seeder.py
    expect(computeNormHash('mcq', 'ما هو دور NameNode في HDFS؟')).toBe(
      'ea02c44cde098467aeef5a78c54b619b4ac72faafa715528bf8c6f117ffee125'
    );
    expect(
      computeAnswerHash('mcq', {
        options: ['NameNode', 'ResourceManager'],
        answer: 1,
        option_feedback: { A: 'خطأ' },
      })
    ).toBe('cec73f760daba2f0dbf3f3af88f59f07a991509b220f866a07d747f0dc7d52e0');

    const h1 = computeNormHash('mcq', '  Which  daemon   stores HDFS metadata? ');
    const h2 = computeNormHash('MCQ', 'which daemon stores hdfs metadata?');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);

    const a1 = computeAnswerHash('short', { accepted: ['RPO', 'Recovery Point Objective'] });
    const a2 = computeAnswerHash('short', { accepted: ['recovery point objective', 'rpo'] });
    expect(a1).toBe(a2);
  });

  it('parses the full 6-type SDTF document synchronously in < 5ms', () => {
    const fullCase = GOLDEN_DATA.cases[0]!;
    // Warm up JIT
    parseImport(fullCase.input);

    const iterations = 25;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const res = parseImport(fullCase.input);
      expect(res.valid).toBe(true);
    }
    const avgMs = (performance.now() - start) / iterations;
    expect(avgMs).toBeLessThan(5);
  });
});
