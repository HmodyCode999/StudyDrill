import type {
  FlashPayload,
  McqPayload,
  MultiPayload,
  OrderPayload,
  QuestionPayload,
  ShortPayload,
  TfPayload,
} from '@/types';
import { sha256Hex } from '@/engine/platform/sha256';

const WS_RE = /\s+/g;

export type ExistingHashInput =
  | Map<string, Set<string> | string[] | string>
  | Record<string, Set<string> | string[] | string>
  | Set<string>
  | null
  | undefined;

export function computeNormHash(qtype: string, prompt: string): string {
  const normalizedPrompt = prompt.trim().replace(WS_RE, ' ').toLowerCase();
  const raw = `${qtype.trim().toLowerCase()}::${normalizedPrompt}`;
  return sha256Hex(raw);
}

function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${stableJsonStringify(obj[k])}`);
  return `{${entries.join(',')}}`;
}

export function computeAnswerHash(qtype: string, payload: QuestionPayload): string {
  const qt = qtype.trim().toLowerCase();
  let keyMaterial: unknown;
  if (qt === 'mcq') {
    const p = payload as McqPayload;
    keyMaterial = { answer: p.answer, options: p.options ?? [] };
  } else if (qt === 'multi') {
    const p = payload as MultiPayload;
    keyMaterial = {
      answers: [...(p.answers ?? [])].map((i) => Number(i)).sort((a, b) => a - b),
      options: p.options ?? [],
    };
  } else if (qt === 'tf') {
    const p = payload as TfPayload;
    keyMaterial = { answer: Boolean(p.answer) };
  } else if (qt === 'short') {
    const p = payload as ShortPayload;
    keyMaterial = {
      accepted: [...(p.accepted ?? [])]
        .map((a) => String(a).trim().toLowerCase())
        .sort(),
    };
  } else if (qt === 'order') {
    const p = payload as OrderPayload;
    keyMaterial = { items: p.items ?? [] };
  } else if (qt === 'flash') {
    const p = payload as FlashPayload;
    keyMaterial = { bullets: p.bullets ?? [] };
  } else {
    keyMaterial = payload;
  }
  return sha256Hex(stableJsonStringify(keyMaterial));
}

export function buildExistingHashMap(
  rows: ReadonlyArray<{
    id?: string | null;
    content_hash?: string | null;
    qtype?: string | null;
    prompt?: string | null;
  }>
): Map<string, Set<string>> {
  const mapping = new Map<string, Set<string>>();
  for (const row of rows) {
    let digest = (row.content_hash ?? '').trim();
    const qid = (row.id ?? '').trim();
    if (!digest && row.qtype && row.prompt) {
      digest = computeNormHash(row.qtype, row.prompt);
    }
    if (digest) {
      let set = mapping.get(digest);
      if (!set) {
        set = new Set<string>();
        mapping.set(digest, set);
      }
      set.add(qid);
    }
  }
  return mapping;
}

export function normalizeExistingHashes(input: ExistingHashInput): Map<string, Set<string>> {
  const normalized = new Map<string, Set<string>>();
  if (!input) return normalized;

  if (input instanceof Set) {
    for (const digest of input) {
      if (digest) normalized.set(digest, new Set(['__existing__']));
    }
    return normalized;
  }

  const entries: Array<[string, Set<string> | string[] | string]> =
    input instanceof Map ? Array.from(input.entries()) : Object.entries(input);

  for (const [digest, owner] of entries) {
    if (!digest) continue;
    if (owner instanceof Set) {
      normalized.set(digest, new Set(Array.from(owner, (x) => String(x))));
    } else if (Array.isArray(owner)) {
      normalized.set(digest, new Set(owner.map((x) => String(x))));
    } else {
      normalized.set(digest, new Set([String(owner)]));
    }
  }
  return normalized;
}
