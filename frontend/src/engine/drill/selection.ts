import type { Question } from '@/types';
import { getQuestionMasteryStatus, isObjectiveQuestion } from './grading';

const THREE_DAYS_MS = 3 * 86_400_000;
const FIVE_DAYS_MS = 5 * 86_400_000;
const SEVEN_DAYS_MS = 7 * 86_400_000;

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
 * Adaptive spaced-priority selection:
 *   Weak (5.0) > Learning (2.8) > New (2.4) > Mastered (streak-decayed: 2 -> 0.45, 3 -> 0.15, 4+ -> 0.06).
 *   Questions aced repeatedly on first try (wrong === 0, guessed === 0, streak >= 3) drop sharply
 *   in probability when selecting a subset, while starred questions get a 1.45x boost and stale
 *   mastered questions gently resurface after 3-7 days.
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
      const p = q.progress;
      const status = getQuestionMasteryStatus(p);
      const lastAnswered = p?.last_answered_at ?? 0;
      const ageMs = lastAnswered > 0 ? Math.max(0, nowMs - lastAnswered) : 0;
      const streak = p?.streak ?? 0;
      const flawlessFirstTry =
        p !== undefined && p !== null && p.wrong === 0 && p.guessed_count === 0;

      let weight = 0.15;
      if (status === 'weak') {
        weight = 5.0;
      } else if (status === 'learning') {
        weight = 2.8;
      } else if (status === 'new') {
        weight = 2.4;
      } else {
        // Mastered: decay sharply as consecutive confident streak grows
        if (streak >= 4) {
          weight = ageMs >= SEVEN_DAYS_MS ? 0.25 : 0.06;
        } else if (streak >= 3) {
          weight = ageMs >= FIVE_DAYS_MS ? 0.45 : 0.15;
        } else {
          weight = ageMs >= THREE_DAYS_MS ? 0.95 : 0.45;
        }
        if (flawlessFirstTry && streak >= 3) {
          weight *= 0.65;
        }
      }

      if (q.is_starred) {
        weight *= 1.45;
      }

      return {
        id: q.id,
        score: weight * (0.75 + rng() * 0.5),
      };
    })
    .sort((a, b) => b.score - a.score);

  return shuffleArray(
    scored.slice(0, limit).map((item) => item.id),
    rng
  );
}

/**
 * Pre-exam cram selector: weak -> learning -> starred -> new -> lowest-streak mastered.
 */
export function pickPreExamQuestions(
  pool: readonly Question[],
  count: number,
  includeNew = true,
  rng: () => number = Math.random
): string[] {
  const weak: string[] = [];
  const learning: string[] = [];
  const starredExtra: string[] = [];
  const fresh: string[] = [];
  const mastered: Question[] = [];

  for (const q of pool) {
    const status = getQuestionMasteryStatus(q.progress);
    if (status === 'weak') weak.push(q.id);
    else if (status === 'learning') learning.push(q.id);
    else if (q.is_starred) starredExtra.push(q.id);
    else if (status === 'new') fresh.push(q.id);
    else mastered.push(q);
  }

  let ordered = [
    ...shuffleArray(weak, rng),
    ...shuffleArray(learning, rng),
    ...shuffleArray(starredExtra, rng),
  ];
  if (includeNew) {
    ordered = [...ordered, ...shuffleArray(fresh, rng)];
  }
  const limit = count <= 0 ? pool.length : Math.min(count, pool.length);
  if (ordered.length < limit && mastered.length > 0) {
    // Fill remaining slots with lowest-streak mastered questions first
    const byLowestStreak = shuffleArray(mastered, rng).sort(
      (a, b) => (a.progress?.streak ?? 0) - (b.progress?.streak ?? 0)
    );
    ordered = [...ordered, ...byLowestStreak.map((q) => q.id)];
  }
  return shuffleArray(ordered.slice(0, limit), rng);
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
