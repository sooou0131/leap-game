export type PosCode = 'v' | 'n' | 'adj' | 'adv' | 'other';

export interface MeaningSense {
  posLabel: string;
  short: string;
  full: string;
}

export interface LeapWord {
  id: number;
  word: string;
  pos: PosCode;
  posLabel: string;
  primary: string;
  meanings: MeaningSense[];
  full: string;
  part: 1 | 2 | 3 | 4 | 5;
  stage: number;
}

export type MasteryTier = 'unseen' | 'weak' | 'vague' | 'almost' | 'mastered';

export interface WordProgress {
  score: number; // 0..100
  seen: number;
  correct: number;
  wrong: number;
  streak: number;
  lastSeenAt: number; // epoch ms
  nextReviewAt: number; // epoch ms
  avgResponseMs: number;
}

export type ProgressMap = Record<number, WordProgress>;

export type GameMode = 'arcade' | 'weakDrill' | 'flashcard';
export type QuizDirection = 'en-ja' | 'ja-en';
export type RangeStatusFilter = 'all' | 'weak' | 'weakAndVague' | 'unseen' | 'due';

export interface GameConfig {
  title: string;
  subtitle: string;
  sourceType: 'stage' | 'range' | 'review';
  stageNumber?: number;
  rangeStart: number;
  rangeEnd: number;
  mode: GameMode;
  durationSeconds: 30 | 50 | 90;
  direction: QuizDirection;
  includePolysemy: boolean;
  mixReview: boolean;
  statusFilter: RangeStatusFilter;
  /** Optional explicit word IDs (e.g. post-game "missed words only" drill) */
  explicitWordIds?: number[];
}

export interface CustomRangePreset {
  start: number;
  end: number;
  savedAt: number;
}

export interface UserSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  speechEnabled: boolean;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  defaultDuration: 30 | 50 | 90;
  defaultDirection: QuizDirection;
  includePolysemy: boolean;
  mixReview: boolean;
}

export interface StudyStats {
  totalSessions: number;
  dailyDate: string; // YYYY-MM-DD local
  dailyWordsReviewed: number;
  streakDays: number;
  lastStudyDate: string;
  stageHighScores: Record<number, number>;
  lastPlayedStage: number;
  recentRanges: CustomRangePreset[];
}

export interface QuizChoice {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  word: LeapWord;
  prompt: string;
  subLabel?: string; // e.g. "別義 ②" or POS hint
  senseIndex: number;
  direction: QuizDirection;
  choices: QuizChoice[];
  isReviewMix: boolean;
}

export interface RoundWordDelta {
  word: LeapWord;
  beforeTier: MasteryTier;
  afterTier: MasteryTier;
  beforeScore: number;
  afterScore: number;
  attempts: number;
  firstTryHits: number;
  misses: number;
  bestMs: number;
}

export interface SessionSummary {
  config: GameConfig;
  score: number;
  isNewRecord: boolean;
  correctCount: number;
  missCount: number;
  maxCombo: number;
  avgResponseMs: number;
  deltas: RoundWordDelta[];
  completedAt: number;
}

export interface SyncPayload {
  version: 1;
  progress: ProgressMap;
  stats: StudyStats;
  settings: UserSettings;
  settingsUpdatedAt: number;
  resetAt: number;
  updatedAt: number;
}

export interface SyncMeta {
  settingsUpdatedAt: number;
  resetAt: number;
  lastSyncedAt: number;
  hasPendingChanges: boolean;
}

export type SyncStatus = 'unpaired' | 'idle' | 'syncing' | 'pending' | 'error';

