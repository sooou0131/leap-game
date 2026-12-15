import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  QuizChoice,
  QuizDirection,
  QuizQuestion,
  RangeStatusFilter,
} from '../types/leap';
import { getDueReviewWords, getWordTier, isWordDue } from './srs';

export interface PoolEntry {
  word: LeapWord;
  isReviewMix: boolean;
  weight: number;
}

export function filterWordsByConfig(
  allWords: LeapWord[],
  progress: ProgressMap,
  config: Pick<GameConfig, 'rangeStart' | 'rangeEnd' | 'statusFilter' | 'explicitWordIds'>
): LeapWord[] {
  if (config.explicitWordIds && config.explicitWordIds.length > 0) {
    const idSet = new Set(config.explicitWordIds);
    return allWords.filter((w) => idSet.has(w.id));
  }

  const start = Math.max(1, Math.min(config.rangeStart, config.rangeEnd));
  const end = Math.min(2300, Math.max(config.rangeStart, config.rangeEnd));
  const slice = allWords.filter((w) => w.id >= start && w.id <= end);

  if (config.statusFilter === 'all') return slice;
  return applyStatusFilter(slice, progress, config.statusFilter);
}

export function applyStatusFilter(
  words: LeapWord[],
  progress: ProgressMap,
  filter: RangeStatusFilter
): LeapWord[] {
  const now = Date.now();
  return words.filter((w) => {
    const wp = progress[w.id];
    const tier = getWordTier(wp);
    switch (filter) {
      case 'all':
        return true;
      case 'weak':
        return tier === 'weak';
      case 'weakAndVague':
        return tier === 'weak' || tier === 'vague';
      case 'unseen':
        return tier === 'unseen';
      case 'due':
        return isWordDue(wp, now) || tier === 'weak';
    }
  });
}

function getWordWeight(word: LeapWord, progress: ProgressMap): number {
  const tier = getWordTier(progress[word.id]);
  switch (tier) {
    case 'weak':
      return 6;
    case 'unseen':
      return 4.5;
    case 'vague':
      return 3.2;
    case 'almost':
      return 1.8;
    case 'mastered':
      return 1.0;
  }
}

export function buildQuestionPool(
  allWords: LeapWord[],
  progress: ProgressMap,
  config: GameConfig
): PoolEntry[] {
  let primaryWords = filterWordsByConfig(allWords, progress, config);
  // Fallback: if status filter returned 0 words, fall back to full range so the user isn't blocked
  if (primaryWords.length === 0 && !config.explicitWordIds) {
    primaryWords = allWords.filter((w) => w.id >= config.rangeStart && w.id <= config.rangeEnd);
  }

  const primaryIds = new Set(primaryWords.map((w) => w.id));
  const entries: PoolEntry[] = primaryWords.map((word) => ({
    word,
    isReviewMix: false,
    weight: getWordWeight(word, progress),
  }));

  if (config.mixReview && config.sourceType === 'stage' && primaryWords.length > 0) {
    const reviewLimit = Math.max(2, Math.round(primaryWords.length * 0.2));
    const dueWords = getDueReviewWords(allWords, progress, primaryIds, reviewLimit);
    for (const w of dueWords) {
      entries.push({
        word: w,
        isReviewMix: true,
        weight: 3.0,
      });
    }
  }

  return entries;
}

export function pickNextPoolEntry(
  pool: PoolEntry[],
  excludeWordIds: Set<number>,
  recentWordIds: number[]
): PoolEntry {
  const recentSet = new Set(recentWordIds);
  let candidates = pool.filter((e) => !excludeWordIds.has(e.word.id) && !recentSet.has(e.word.id));
  if (candidates.length === 0) {
    candidates = pool.filter((e) => !excludeWordIds.has(e.word.id));
  }
  if (candidates.length === 0) {
    candidates = pool;
  }

  const totalWeight = candidates.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * totalWeight;
  for (const entry of candidates) {
    r -= entry.weight;
    if (r <= 0) return entry;
  }
  return candidates[candidates.length - 1];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getChoiceText(word: LeapWord, senseIndex: number, direction: QuizDirection): string {
  if (direction === 'en-ja') {
    return word.meanings[senseIndex]?.short ?? word.primary;
  }
  return word.word;
}

export function createQuestion(
  entry: PoolEntry,
  allWords: LeapWord[],
  direction: QuizDirection,
  includePolysemy: boolean,
  blockedWordIds: Set<number>
): QuizQuestion {
  const { word, isReviewMix } = entry;

  // Select which sense to test
  let senseIndex = 0;
  if (includePolysemy && word.meanings.length > 1) {
    // 55% chance to test secondary sense ②/③ when polysemy mode is active
    if (Math.random() < 0.55) {
      senseIndex = 1 + Math.floor(Math.random() * Math.min(word.meanings.length - 1, 2));
    }
  }

  const correctText = getChoiceText(word, senseIndex, direction);
  const forbiddenTexts = new Set<string>([
    correctText,
    word.primary,
    word.word,
    ...word.meanings.map((m) => m.short),
  ]);

  // Nearby band ±180 with matching POS preferred
  const minBand = Math.max(1, word.id - 180);
  const maxBand = Math.min(2300, word.id + 180);

  const samePosNearby: LeapWord[] = [];
  const otherNearby: LeapWord[] = [];
  for (const candidate of allWords) {
    if (candidate.id === word.id || blockedWordIds.has(candidate.id)) continue;
    if (candidate.id < minBand || candidate.id > maxBand) continue;
    const text = direction === 'en-ja' ? candidate.primary : candidate.word;
    if (forbiddenTexts.has(text)) continue;

    if (candidate.pos === word.pos) {
      samePosNearby.push(candidate);
    } else {
      otherNearby.push(candidate);
    }
  }

  const distractorPool = [
    ...shuffle(samePosNearby),
    ...shuffle(otherNearby),
    ...shuffle(allWords),
  ];

  const distractors: QuizChoice[] = [];
  const usedTexts = new Set<string>([correctText]);

  for (const cand of distractorPool) {
    if (distractors.length >= 2) break;
    if (cand.id === word.id || blockedWordIds.has(cand.id)) continue;
    const text = direction === 'en-ja' ? cand.primary : cand.word;
    if (usedTexts.has(text) || forbiddenTexts.has(text)) continue;
    usedTexts.add(text);
    distractors.push({
      id: `d-${cand.id}`,
      text,
      isCorrect: false,
    });
  }

  const choices = shuffle<QuizChoice>([
    { id: `c-${word.id}-${senseIndex}`, text: correctText, isCorrect: true },
    ...distractors,
  ]);

  const prompt =
    direction === 'en-ja' ? word.word : word.meanings[senseIndex]?.short ?? word.primary;

  const subLabel =
    senseIndex > 0
      ? `別義 ${['①', '②', '③', '④', '⑤'][senseIndex] ?? ''}`
      : isReviewMix
        ? '復習'
        : undefined;

  return {
    word,
    prompt,
    subLabel,
    senseIndex,
    direction,
    choices,
    isReviewMix,
  };
}
