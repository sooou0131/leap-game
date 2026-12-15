import type { ProgressMap, StudyStats, SyncMeta, UserSettings, WordProgress } from '../types/leap';

const PROGRESS_KEY = 'leap_master_progress_v1';
const SETTINGS_KEY = 'leap_master_settings_v1';
const STATS_KEY = 'leap_master_stats_v1';
const SYNC_KEY_STORAGE = 'leap_master_sync_key_v1';
const SYNC_META_STORAGE = 'leap_master_sync_meta_v1';

export function getLocalDateString(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_SETTINGS: UserSettings = {
  bgmEnabled: true,
  sfxEnabled: true,
  speechEnabled: true,
  bgmVolume: 0.45,
  sfxVolume: 0.75,
  defaultDuration: 50,
  defaultDirection: 'en-ja',
  includePolysemy: false,
  mixReview: true,
};

export function createDefaultStats(): StudyStats {
  return {
    totalSessions: 0,
    dailyDate: getLocalDateString(),
    dailyWordsReviewed: 0,
    streakDays: 0,
    lastStudyDate: '',
    stageHighScores: {},
    lastPlayedStage: 1,
    recentRanges: [
      { start: 1, end: 100, savedAt: 0 },
      { start: 1, end: 400, savedAt: 0 },
    ],
  };
}

export function loadProgress(): ProgressMap {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ProgressMap) : {};
  } catch {
    return {};
  }
}

export function saveProgress(progress: ProgressMap): void {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
}

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadStats(): StudyStats {
  const today = getLocalDateString();
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return createDefaultStats();
    const parsed = { ...createDefaultStats(), ...JSON.parse(raw) } as StudyStats;
    if (parsed.dailyDate !== today) {
      parsed.dailyDate = today;
      parsed.dailyWordsReviewed = 0;
    }
    return parsed;
  } catch {
    return createDefaultStats();
  }
}

export function saveStats(stats: StudyStats): void {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

export function updateStudyStreak(stats: StudyStats, reviewedWordCount: number): StudyStats {
  const today = getLocalDateString();
  const yesterday = getLocalDateString(new Date(Date.now() - 86_400_000));

  let streakDays = stats.streakDays;
  if (stats.lastStudyDate === today) {
    streakDays = Math.max(1, streakDays);
  } else if (stats.lastStudyDate === yesterday) {
    streakDays = streakDays + 1;
  } else {
    streakDays = 1;
  }

  const dailyWordsReviewed =
    stats.dailyDate === today ? stats.dailyWordsReviewed + reviewedWordCount : reviewedWordCount;

  return {
    ...stats,
    totalSessions: stats.totalSessions + 1,
    dailyDate: today,
    dailyWordsReviewed,
    streakDays,
    lastStudyDate: today,
  };
}

export function recordCustomRange(stats: StudyStats, start: number, end: number): StudyStats {
  const filtered = stats.recentRanges.filter((r) => !(r.start === start && r.end === end));
  return {
    ...stats,
    recentRanges: [{ start, end, savedAt: Date.now() }, ...filtered].slice(0, 6),
  };
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  progress: ProgressMap;
  stats: StudyStats;
  settings: UserSettings;
}

export function exportBackupJson(
  progress: ProgressMap,
  stats: StudyStats,
  settings: UserSettings
): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    progress,
    stats,
    settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackup(jsonText: string): BackupPayload {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
    throw new Error('バックアップ形式が正しくありません (version 1 以外は非対応です)。');
  }
  if (!parsed.progress || typeof parsed.progress !== 'object') {
    throw new Error('学習履歴データが見つかりません。');
  }

  const cleanProgress: ProgressMap = {};
  for (const [key, val] of Object.entries(parsed.progress)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > 2300) continue;
    if (!val || typeof val !== 'object') continue;
    const vp = val as Partial<WordProgress>;
    cleanProgress[id] = {
      score: Math.max(0, Math.min(100, Number(vp.score) || 0)),
      seen: Math.max(0, Number(vp.seen) || 0),
      correct: Math.max(0, Number(vp.correct) || 0),
      wrong: Math.max(0, Number(vp.wrong) || 0),
      streak: Math.max(0, Number(vp.streak) || 0),
      lastSeenAt: Number(vp.lastSeenAt) || 0,
      nextReviewAt: Number(vp.nextReviewAt) || 0,
      avgResponseMs: Math.max(0, Number(vp.avgResponseMs) || 0),
    };
  }

  return {
    version: 1,
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    progress: cleanProgress,
    stats: { ...createDefaultStats(), ...(parsed.stats ?? {}) },
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
  };
}

export function clearAllData(): void {
  localStorage.removeItem(PROGRESS_KEY);
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem(STATS_KEY);
}

export function loadSyncKey(): string {
  try {
    return localStorage.getItem(SYNC_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveSyncKey(key: string): void {
  if (!key) {
    localStorage.removeItem(SYNC_KEY_STORAGE);
  } else {
    localStorage.setItem(SYNC_KEY_STORAGE, key);
  }
}

export function createDefaultSyncMeta(): SyncMeta {
  return {
    settingsUpdatedAt: 0,
    resetAt: 0,
    lastSyncedAt: 0,
    hasPendingChanges: false,
  };
}

export function loadSyncMeta(): SyncMeta {
  try {
    const raw = localStorage.getItem(SYNC_META_STORAGE);
    if (!raw) return createDefaultSyncMeta();
    return { ...createDefaultSyncMeta(), ...JSON.parse(raw) };
  } catch {
    return createDefaultSyncMeta();
  }
}

export function saveSyncMeta(meta: SyncMeta): void {
  localStorage.setItem(SYNC_META_STORAGE, JSON.stringify(meta));
}
