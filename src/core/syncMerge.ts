import type {
  CustomRangePreset,
  ProgressMap,
  StudyStats,
  SyncPayload,
  UserSettings,
  WordProgress,
} from '../types/leap';

const DEFAULT_SETTINGS: UserSettings = {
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

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeSettings(raw: unknown): UserSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserSettings>;
  const dur = s.defaultDuration === 30 || s.defaultDuration === 50 || s.defaultDuration === 90
    ? s.defaultDuration
    : DEFAULT_SETTINGS.defaultDuration;
  const dir = s.defaultDirection === 'en-ja' || s.defaultDirection === 'ja-en'
    ? s.defaultDirection
    : DEFAULT_SETTINGS.defaultDirection;

  return {
    bgmEnabled: typeof s.bgmEnabled === 'boolean' ? s.bgmEnabled : DEFAULT_SETTINGS.bgmEnabled,
    sfxEnabled: typeof s.sfxEnabled === 'boolean' ? s.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
    speechEnabled: typeof s.speechEnabled === 'boolean' ? s.speechEnabled : DEFAULT_SETTINGS.speechEnabled,
    bgmVolume: clampNum(s.bgmVolume, 0, 1, DEFAULT_SETTINGS.bgmVolume),
    sfxVolume: clampNum(s.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    defaultDuration: dur,
    defaultDirection: dir,
    includePolysemy: typeof s.includePolysemy === 'boolean' ? s.includePolysemy : DEFAULT_SETTINGS.includePolysemy,
    mixReview: typeof s.mixReview === 'boolean' ? s.mixReview : DEFAULT_SETTINGS.mixReview,
  };
}

function sanitizeStats(raw: unknown): StudyStats {
  const st = (raw && typeof raw === 'object' ? raw : {}) as Partial<StudyStats>;
  const stageHighScores: Record<number, number> = {};
  if (st.stageHighScores && typeof st.stageHighScores === 'object') {
    for (const [k, v] of Object.entries(st.stageHighScores)) {
      const stage = Number(k);
      if (Number.isInteger(stage) && stage >= 1 && stage <= 115) {
        const sc = Math.round(clampNum(v, 0, 999_999, 0));
        if (sc > 0) stageHighScores[stage] = sc;
      }
    }
  }

  const recentRanges: CustomRangePreset[] = [];
  if (Array.isArray(st.recentRanges)) {
    for (const r of st.recentRanges) {
      if (!r || typeof r !== 'object') continue;
      const start = Math.round(clampNum((r as CustomRangePreset).start, 1, 2300, 0));
      const end = Math.round(clampNum((r as CustomRangePreset).end, 1, 2300, 0));
      const savedAt = Math.round(clampNum((r as CustomRangePreset).savedAt, 0, 9e15, 0));
      if (start >= 1 && end >= start) {
        recentRanges.push({ start, end, savedAt });
      }
    }
  }

  return {
    totalSessions: Math.round(clampNum(st.totalSessions, 0, 1_000_000, 0)),
    dailyDate: typeof st.dailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(st.dailyDate)
      ? st.dailyDate
      : '',
    dailyWordsReviewed: Math.round(clampNum(st.dailyWordsReviewed, 0, 100_000, 0)),
    streakDays: Math.round(clampNum(st.streakDays, 0, 100_000, 0)),
    lastStudyDate: typeof st.lastStudyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(st.lastStudyDate)
      ? st.lastStudyDate
      : '',
    stageHighScores,
    lastPlayedStage: Math.round(clampNum(st.lastPlayedStage, 1, 115, 1)),
    recentRanges: recentRanges.slice(0, 6),
  };
}

function sanitizeProgress(raw: unknown, effectiveResetAt: number): ProgressMap {
  const clean: ProgressMap = {};
  if (!raw || typeof raw !== 'object') return clean;

  for (const [k, v] of Object.entries(raw)) {
    const id = Number(k);
    if (!Number.isInteger(id) || id < 1 || id > 2300) continue;
    if (!v || typeof v !== 'object') continue;
    const wp = v as Partial<WordProgress>;
    const lastSeenAt = Math.round(clampNum(wp.lastSeenAt, 0, 9e15, 0));
    if (lastSeenAt < effectiveResetAt) continue;

    clean[id] = {
      score: Math.round(clampNum(wp.score, 0, 100, 0)),
      seen: Math.round(clampNum(wp.seen, 0, 1_000_000, 0)),
      correct: Math.round(clampNum(wp.correct, 0, 1_000_000, 0)),
      wrong: Math.round(clampNum(wp.wrong, 0, 1_000_000, 0)),
      streak: Math.round(clampNum(wp.streak, 0, 100_000, 0)),
      lastSeenAt,
      nextReviewAt: Math.round(clampNum(wp.nextReviewAt, 0, 9e15, 0)),
      avgResponseMs: Math.round(clampNum(wp.avgResponseMs, 0, 120_000, 0)),
    };
  }
  return clean;
}

export function validateAndNormalizeSyncPayload(raw: unknown): SyncPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Sync payload must be an object');
  }
  const obj = raw as Partial<SyncPayload>;
  if (obj.version !== 1) {
    throw new Error('Unsupported sync payload version');
  }

  const resetAt = Math.round(clampNum(obj.resetAt, 0, 9e15, 0));
  const settingsUpdatedAt = Math.round(clampNum(obj.settingsUpdatedAt, 0, 9e15, 0));
  const updatedAt = Math.round(clampNum(obj.updatedAt, 0, 9e15, Date.now()));

  return {
    version: 1,
    progress: sanitizeProgress(obj.progress, resetAt),
    stats: sanitizeStats(obj.stats),
    settings: sanitizeSettings(obj.settings),
    settingsUpdatedAt,
    resetAt,
    updatedAt,
  };
}

export function mergeSyncPayloads(aRaw: SyncPayload, bRaw: SyncPayload): SyncPayload {
  const effectiveResetAt = Math.max(aRaw.resetAt, bRaw.resetAt);

  // If one payload was reset and has no newer activity, clear its stale stats before merging
  const aValid = aRaw.updatedAt >= effectiveResetAt;
  const bValid = bRaw.updatedAt >= effectiveResetAt;

  // Merge per-word progress
  const mergedProgress: ProgressMap = {};
  const allIds = new Set<number>([
    ...Object.keys(aRaw.progress).map(Number),
    ...Object.keys(bRaw.progress).map(Number),
  ]);

  for (const id of allIds) {
    const wa = aRaw.progress[id];
    const wb = bRaw.progress[id];
    const okA = wa && wa.seen > 0 && wa.lastSeenAt >= effectiveResetAt ? wa : undefined;
    const okB = wb && wb.seen > 0 && wb.lastSeenAt >= effectiveResetAt ? wb : undefined;

    if (!okA && !okB) continue;
    if (okA && !okB) {
      mergedProgress[id] = okA;
      continue;
    }
    if (!okA && okB) {
      mergedProgress[id] = okB;
      continue;
    }

    // Both exist: pick newer lastSeenAt (tie-break by higher seen, then higher score)
    const aWins =
      okA!.lastSeenAt !== okB!.lastSeenAt
        ? okA!.lastSeenAt > okB!.lastSeenAt
        : okA!.seen !== okB!.seen
          ? okA!.seen > okB!.seen
          : okA!.score >= okB!.score;

    const winner = aWins ? okA! : okB!;
    mergedProgress[id] = {
      ...winner,
      seen: Math.max(okA!.seen, okB!.seen),
    };
  }

  // Merge stage high scores
  const stageHighScores: Record<number, number> = {};
  const scoresA = aValid ? aRaw.stats.stageHighScores : {};
  const scoresB = bValid ? bRaw.stats.stageHighScores : {};
  for (const k of new Set([...Object.keys(scoresA), ...Object.keys(scoresB)])) {
    const st = Number(k);
    const maxVal = Math.max(scoresA[st] ?? 0, scoresB[st] ?? 0);
    if (maxVal > 0) stageHighScores[st] = maxVal;
  }

  // Merge recent custom ranges (union by start-end, keep newer savedAt)
  const rangeMap = new Map<string, CustomRangePreset>();
  for (const r of [...aRaw.stats.recentRanges, ...bRaw.stats.recentRanges]) {
    const key = `${r.start}-${r.end}`;
    const prev = rangeMap.get(key);
    if (!prev || r.savedAt > prev.savedAt) {
      rangeMap.set(key, r);
    }
  }
  const mergedRanges = [...rangeMap.values()]
    .sort((x, y) => y.savedAt - x.savedAt)
    .slice(0, 6);

  // Merge dates & streaks
  const stA = aValid ? aRaw.stats : { ...aRaw.stats, totalSessions: 0, dailyWordsReviewed: 0, streakDays: 0, lastStudyDate: '' };
  const stB = bValid ? bRaw.stats : { ...bRaw.stats, totalSessions: 0, dailyWordsReviewed: 0, streakDays: 0, lastStudyDate: '' };

  let lastStudyDate = stA.lastStudyDate;
  let streakDays = stA.streakDays;
  if (stB.lastStudyDate > stA.lastStudyDate) {
    lastStudyDate = stB.lastStudyDate;
    streakDays = stB.streakDays;
  } else if (stB.lastStudyDate === stA.lastStudyDate) {
    streakDays = Math.max(stA.streakDays, stB.streakDays);
  }

  let dailyDate = stA.dailyDate;
  let dailyWordsReviewed = stA.dailyWordsReviewed;
  if (stB.dailyDate > stA.dailyDate) {
    dailyDate = stB.dailyDate;
    dailyWordsReviewed = stB.dailyWordsReviewed;
  } else if (stB.dailyDate === stA.dailyDate) {
    dailyWordsReviewed = Math.max(stA.dailyWordsReviewed, stB.dailyWordsReviewed);
  }

  const aUpdatedWins = aRaw.updatedAt >= bRaw.updatedAt;
  const settings =
    aRaw.settingsUpdatedAt >= bRaw.settingsUpdatedAt ? aRaw.settings : bRaw.settings;

  return {
    version: 1,
    progress: mergedProgress,
    stats: {
      totalSessions: Math.max(stA.totalSessions, stB.totalSessions),
      dailyDate,
      dailyWordsReviewed,
      streakDays,
      lastStudyDate,
      stageHighScores,
      lastPlayedStage: aUpdatedWins ? stA.lastPlayedStage : stB.lastPlayedStage,
      recentRanges: mergedRanges,
    },
    settings,
    settingsUpdatedAt: Math.max(aRaw.settingsUpdatedAt, bRaw.settingsUpdatedAt),
    resetAt: effectiveResetAt,
    updatedAt: Math.max(aRaw.updatedAt, bRaw.updatedAt),
  };
}
