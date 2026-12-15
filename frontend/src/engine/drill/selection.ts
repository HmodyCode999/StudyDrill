import type { Question } from '@/types';
import { getQuestionMasteryStatus, isObjectiveQuestion } from './grading';

const TWO_DAYS_MS = 2 * 86_400_000;

export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Weighted smart drill selection: weak (4.0) > new (2.2) > learning (1.6) > stale mastered (0.9) > fresh mastered (0.15).
 */
export function pickWeightedQuestions(
  pool: readonly Question[],
  count: number,
  nowMs: number = Date.now(),
  rng: () => number = Math.random
): string[] {
  if (pool.length === 0) return [];
  const limit = count <= 0 ? pool.length : Math.min(count, pool.length);

  const scored = pool
    .map((q) => {
      const status = getQuestionMasteryStatus(q.progress);
      const lastAnswered = q.progress?.last_answered_at ?? 0;
      let weight = 0.15;
      if (status === 'weak') weight = 4.0;
      else if (status === 'new') weight = 2.2;
      else if (status === 'learning') weight = 1.6;
      else if (nowMs - lastAnswered > TWO_DAYS_MS) weight = 0.9;

      return {
        id: q.id,
        score: weight * (0.6 + rng() * 0.8),
      };
    })
    .sort((a, b) => b.score - a.score);

  return shuffleArray(
    scored.slice(0, limit).map((item) => item.id),
    rng
  );
}

/**
 * Pre-exam cram selector: weak first -> learning -> optional new (skips mastered unless pool empty).
 */
export function pickPreExamQuestions(
  pool: readonly Question[],
  count: number,
  includeNew = true,
  rng: () => number = Math.random
): string[] {
  const weak: string[] = [];
  const learning: string[] = [];
  const fresh: string[] = [];
  const mastered: string[] = [];

  for (const q of pool) {
    const status = getQuestionMasteryStatus(q.progress);
    if (status === 'weak') weak.push(q.id);
    else if (status === 'learning') learning.push(q.id);
    else if (status === 'new') fresh.push(q.id);
    else mastered.push(q.id);
  }

  let ordered = [...shuffleArray(weak, rng), ...shuffleArray(learning, rng)];
  if (includeNew) {
    ordered = [...ordered, ...shuffleArray(fresh, rng)];
  }
  if (ordered.length === 0) {
    ordered = shuffleArray(mastered, rng);
  }
  const limit = count <= 0 ? ordered.length : Math.min(count, ordered.length);
  return ordered.slice(0, limit);
}

/**
 * Allocate and sample mock exam questions across multiple chapters proportionally to weights.
 * Excludes flashcards (only objective questions are gradable in a mock exam).
 */
export function pickWeightedMockQuestions(
  questionsByChapter: Record<string, readonly Question[]>,
  chapterWeights: Record<string, number>,
  targetCount: number,
  rng: () => number = Math.random
): string[] {
  const chapterEntries = Object.entries(chapterWeights)
    .filter(([, weight]) => weight > 0)
    .map(([chapterId, weight]) => ({
      chapterId,
      weight,
      pool: shuffleArray(
        (questionsByChapter[chapterId] ?? []).filter((q) => isObjectiveQuestion(q.qtype)),
        rng
      ),
    }))
    .filter((entry) => entry.pool.length > 0);

  if (chapterEntries.length === 0) return [];

  const totalAvailable = chapterEntries.reduce((acc, e) => acc + e.pool.length, 0);
  const desiredTotal = targetCount <= 0 ? totalAvailable : Math.min(targetCount, totalAvailable);

  const totalWeight = chapterEntries.reduce((acc, e) => acc + e.weight, 0);
  const quotas = new Map<string, number>();

  let allocated = 0;
  for (const entry of chapterEntries) {
    const exact = (entry.weight / totalWeight) * desiredTotal;
    const base = Math.min(entry.pool.length, Math.floor(exact));
    quotas.set(entry.chapterId, base);
    allocated += base;
  }

  let remaining = desiredTotal - allocated;
  const byRemainder = chapterEntries
    .map((entry) => {
      const exact = (entry.weight / totalWeight) * desiredTotal;
      return {
        entry,
        frac: exact - Math.floor(exact),
      };
    })
    .sort((a, b) => b.frac - a.frac || b.entry.weight - a.entry.weight);

  let guard = 0;
  while (remaining > 0 && guard < desiredTotal + chapterEntries.length * 2) {
    guard += 1;
    let progressed = false;
    for (const { entry } of byRemainder) {
      if (remaining <= 0) break;
      const cur = quotas.get(entry.chapterId) ?? 0;
      if (cur < entry.pool.length) {
        quotas.set(entry.chapterId, cur + 1);
        remaining -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  const picked: string[] = [];
  for (const entry of chapterEntries) {
    const take = quotas.get(entry.chapterId) ?? 0;
    for (let i = 0; i < take; i += 1) {
      picked.push(entry.pool[i]!.id);
    }
  }

  return shuffleArray(picked, rng);
}
