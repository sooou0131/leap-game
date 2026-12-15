import type { LeapWord, MasteryTier, ProgressMap, WordProgress } from '../types/leap';

const MINUTE = 60_000;
const DAY = 86_400_000;

const INTERVALS_MS = [
  10 * MINUTE, // streak 1 -> 10 min
  1 * DAY,     // streak 2 -> 1 day
  3 * DAY,     // streak 3 -> 3 days
  7 * DAY,     // streak 4 -> 7 days
  14 * DAY,    // streak 5 -> 14 days
  30 * DAY,    // streak 6+ -> 30 days
];

export function getWordTier(wp: WordProgress | undefined): MasteryTier {
  if (!wp || wp.seen === 0) return 'unseen';
  if (wp.score < 25) return 'weak';
  if (wp.score < 55) return 'vague';
  if (wp.score < 85) return 'almost';
  return 'mastered';
}

export function getTierLabel(tier: MasteryTier): string {
  switch (tier) {
    case 'unseen':
      return '未学習';
    case 'weak':
      return '苦手';
    case 'vague':
      return 'うろ覚え';
    case 'almost':
      return 'ほぼ覚えた';
    case 'mastered':
      return '覚えた';
  }
}

export function applyAnswer(
  prev: WordProgress | undefined,
  isFirstTryCorrect: boolean,
  responseMs: number,
  now = Date.now()
): WordProgress {
  const base: WordProgress = prev ?? {
    score: 0,
    seen: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    lastSeenAt: 0,
    nextReviewAt: 0,
    avgResponseMs: 0,
  };

  const clampedMs = Math.max(250, Math.min(12_000, responseMs));
  const nextSeen = base.seen + 1;
  const nextAvgMs =
    base.seen === 0 ? clampedMs : Math.round((base.avgResponseMs * base.seen + clampedMs) / nextSeen);

  if (isFirstTryCorrect) {
    const fast = clampedMs <= 2200;
    const gain = fast ? 32 : 20;
    // Require at least 2 clean recalls to cross 85 ("覚えた")
    let nextScore = Math.min(100, base.score + gain);
    if (base.correct === 0 && nextScore >= 85) {
      nextScore = 80;
    }
    const nextStreak = base.streak + 1;
    const interval = INTERVALS_MS[Math.min(nextStreak - 1, INTERVALS_MS.length - 1)];

    return {
      score: nextScore,
      seen: nextSeen,
      correct: base.correct + 1,
      wrong: base.wrong,
      streak: nextStreak,
      lastSeenAt: now,
      nextReviewAt: now + interval,
      avgResponseMs: nextAvgMs,
    };
  }

  // Miss on first try (even if later corrected in same turn)
  const nextScore = Math.max(0, base.score - 24);
  return {
    score: nextScore,
    seen: nextSeen,
    correct: base.correct,
    wrong: base.wrong + 1,
    streak: 0,
    lastSeenAt: now,
    nextReviewAt: now + 10 * MINUTE,
    avgResponseMs: nextAvgMs,
  };
}

export function isWordDue(wp: WordProgress | undefined, now = Date.now()): boolean {
  if (!wp || wp.seen === 0) return false;
  return wp.nextReviewAt > 0 && wp.nextReviewAt <= now;
}

export function getDueReviewWords(
  allWords: LeapWord[],
  progress: ProgressMap,
  excludeIds: Set<number>,
  limit: number,
  now = Date.now()
): LeapWord[] {
  const candidates: Array<{ word: LeapWord; priority: number }> = [];

  for (const w of allWords) {
    if (excludeIds.has(w.id)) continue;
    const wp = progress[w.id];
    if (!wp || wp.seen === 0) continue;

    const overdueMs = now - wp.nextReviewAt;
    if (overdueMs >= 0 || wp.score < 40) {
      const priority = (100 - wp.score) * 10 + Math.max(0, overdueMs / 60_000);
      candidates.push({ word: w, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates.slice(0, limit).map((c) => c.word);
}

export function summarizeTierCounts(words: LeapWord[], progress: ProgressMap) {
  const counts: Record<MasteryTier, number> = {
    unseen: 0,
    weak: 0,
    vague: 0,
    almost: 0,
    mastered: 0,
  };
  let dueCount = 0;
  const now = Date.now();
  for (const w of words) {
    const wp = progress[w.id];
    const tier = getWordTier(wp);
    counts[tier]++;
    if (isWordDue(wp, now)) dueCount++;
  }
  return { ...counts, dueCount, total: words.length };
}
