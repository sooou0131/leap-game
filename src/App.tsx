import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Cloud, Download, Layers, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  SessionSummary,
  StudyStats,
  SyncMeta,
  SyncPayload,
  SyncStatus,
  UserSettings,
} from './types/leap';
import {
  clearAllData,
  createDefaultStats,
  DEFAULT_SETTINGS,
  loadProgress,
  loadSettings,
  loadStats,
  loadSyncKey,
  loadSyncMeta,
  recordCustomRange,
  saveProgress,
  saveSettings,
  saveStats,
  saveSyncKey,
  saveSyncMeta,
  updateStudyStreak,
} from './core/storage';
import { mergeSyncPayloads } from './core/syncMerge';
import {
  checkCloudProfile,
  generateSyncCode,
  isValidSyncCode,
  normalizeSyncCode,
  syncWithCloud,
} from './core/syncClient';
import { soundEngine } from './audio/soundEngine';
import { usePwaInstall } from './hooks/usePwaInstall';
import { Button, SegmentedControl } from './components/ui';
import { StageHub } from './components/StageHub';
import { RangeBuilder } from './components/RangeBuilder';
import { DictionaryView } from './components/DictionaryView';
import { ArcadeGame } from './components/ArcadeGame';
import { WeakDrill } from './components/WeakDrill';
import { FlashcardMode } from './components/FlashcardMode';
import { ResultScreen } from './components/ResultScreen';
import { SyncModal } from './components/SyncModal';

type AppTab = 'stages' | 'range' | 'dictionary';

export function App() {
  const [words, setWords] = useState<LeapWord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tab, setTab] = useState<AppTab>('stages');
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [stats, setStats] = useState<StudyStats>(() => loadStats());

  const [syncKey, setSyncKey] = useState<string>(() => loadSyncKey());
  const [syncMeta, setSyncMeta] = useState<SyncMeta>(() => loadSyncMeta());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    loadSyncKey() ? (loadSyncMeta().hasPendingChanges ? 'pending' : 'idle') : 'unpaired'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const [activeConfig, setActiveConfig] = useState<GameConfig | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [lastSummary, setLastSummary] = useState<SessionSummary | null>(null);

  const { canPrompt, isInstalled, promptInstall } = usePwaInstall();

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const syncKeyRef = useRef(syncKey);
  syncKeyRef.current = syncKey;
  const syncMetaRef = useRef(syncMeta);
  syncMetaRef.current = syncMeta;

  const syncInFlightRef = useRef(false);
  const queuedSyncRef = useRef(false);
  const localMutationSeqRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);

  const buildCurrentSyncPayload = useCallback((): SyncPayload => {
    const meta = syncMetaRef.current;
    return {
      version: 1,
      progress: progressRef.current,
      stats: statsRef.current,
      settings: settingsRef.current,
      settingsUpdatedAt: meta.settingsUpdatedAt,
      resetAt: meta.resetAt,
      updatedAt: Date.now(),
    };
  }, []);

  const syncNow = useCallback(
    async (explicitKey?: string): Promise<void> => {
      const key = explicitKey ?? syncKeyRef.current;
      if (!key) return;

      if (syncInFlightRef.current) {
        queuedSyncRef.current = true;
        return;
      }

      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);
      const seqBefore = localMutationSeqRef.current;

      try {
        const localPayload = buildCurrentSyncPayload();
        const { payload: remoteMerged, updatedAt } = await syncWithCloud(key, localPayload);

        // Merge with latest local state in case user studied while request was in flight
        const latestLocal = buildCurrentSyncPayload();
        const finalMerged =
          seqBefore === localMutationSeqRef.current
            ? remoteMerged
            : mergeSyncPayloads(latestLocal, remoteMerged);

        progressRef.current = finalMerged.progress;
        statsRef.current = finalMerged.stats;
        settingsRef.current = finalMerged.settings;

        setProgress(finalMerged.progress);
        setStats(finalMerged.stats);
        setSettings(finalMerged.settings);

        saveProgress(finalMerged.progress);
        saveStats(finalMerged.stats);
        saveSettings(finalMerged.settings);

        soundEngine.configure({
          sfxEnabled: finalMerged.settings.sfxEnabled,
          bgmEnabled: finalMerged.settings.bgmEnabled,
          sfxVolume: finalMerged.settings.sfxVolume,
          bgmVolume: finalMerged.settings.bgmVolume,
        });

        const hasNewLocalChanges = seqBefore !== localMutationSeqRef.current;
        const nextMeta: SyncMeta = {
          settingsUpdatedAt: finalMerged.settingsUpdatedAt,
          resetAt: finalMerged.resetAt,
          lastSyncedAt: updatedAt || Date.now(),
          hasPendingChanges: hasNewLocalChanges,
        };
        syncMetaRef.current = nextMeta;
        setSyncMeta(nextMeta);
        saveSyncMeta(nextMeta);
        setSyncStatus(hasNewLocalChanges ? 'pending' : 'idle');
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'クラウド同期に失敗しました。');
        setSyncStatus('error');
      } finally {
        syncInFlightRef.current = false;
        if (queuedSyncRef.current) {
          queuedSyncRef.current = false;
          void syncNow();
        }
      }
    },
    [buildCurrentSyncPayload]
  );

  const markLocalDirtyAndScheduleSync = useCallback(
    (opts?: { immediate?: boolean; patchMeta?: Partial<SyncMeta> }) => {
      localMutationSeqRef.current += 1;
      const nextMeta: SyncMeta = {
        ...syncMetaRef.current,
        ...opts?.patchMeta,
        hasPendingChanges: true,
      };
      syncMetaRef.current = nextMeta;
      setSyncMeta(nextMeta);
      saveSyncMeta(nextMeta);

      if (!syncKeyRef.current) return;
      setSyncStatus('pending');

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (opts?.immediate) {
        void syncNow();
      } else {
        debounceTimerRef.current = window.setTimeout(() => {
          debounceTimerRef.current = null;
          void syncNow();
        }, 900);
      }
    },
    [syncNow]
  );

  // Load dataset
  useEffect(() => {
    let active = true;
    fetch('./data/leap-words.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<LeapWord[]>;
      })
      .then((data) => {
        if (active) setWords(data);
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'データ読み込み失敗');
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-pair via #sync=<CODE> hash or sync existing key on mount + foreground/online
  useEffect(() => {
    const hash = window.location.hash;
    const match = hash.match(/^#sync=([^&]+)/);
    if (match) {
      const candidate = normalizeSyncCode(decodeURIComponent(match[1]));
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (isValidSyncCode(candidate)) {
        syncKeyRef.current = candidate;
        setSyncKey(candidate);
        saveSyncKey(candidate);
        void syncNow(candidate);
      }
    } else if (syncKeyRef.current) {
      void syncNow();
    }

    const onVisibility = () => {
      if (!document.hidden && syncKeyRef.current) {
        void syncNow();
      }
    };
    const onOnline = () => {
      if (syncKeyRef.current) {
        void syncNow();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [syncNow]);

  const handleStartNewSync = async () => {
    const newCode = generateSyncCode();
    syncKeyRef.current = newCode;
    setSyncKey(newCode);
    saveSyncKey(newCode);
    await syncNow(newCode);
  };

  const handleConnectCode = async (rawCode: string) => {
    const normalized = normalizeSyncCode(rawCode);
    await checkCloudProfile(normalized);
    syncKeyRef.current = normalized;
    setSyncKey(normalized);
    saveSyncKey(normalized);
    await syncNow(normalized);
  };

  const handleDisconnectSync = () => {
    syncKeyRef.current = '';
    setSyncKey('');
    saveSyncKey('');
    setSyncStatus('unpaired');
    setSyncError(null);
  };

  const updateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      saveSettings(next);
      soundEngine.configure({
        sfxEnabled: next.sfxEnabled,
        bgmEnabled: next.bgmEnabled,
        sfxVolume: next.sfxVolume,
        bgmVolume: next.bgmVolume,
      });
      return next;
    });
    markLocalDirtyAndScheduleSync({ patchMeta: { settingsUpdatedAt: Date.now() } });
  };

  const handleStartGame = (config: GameConfig) => {
    setLastSummary(null);
    setActiveConfig(config);
    setRunNonce((n) => n + 1);
  };

  const handleCommitProgress = (nextProgress: ProgressMap, summary: SessionSummary) => {
    const cloned = { ...nextProgress };
    progressRef.current = cloned;
    setProgress(cloned);
    saveProgress(cloned);

    setStats((prev) => {
      let updated = updateStudyStreak(prev, summary.correctCount + summary.missCount);
      if (summary.config.sourceType === 'stage' && summary.config.stageNumber) {
        const st = summary.config.stageNumber;
        const prevBest = updated.stageHighScores[st] ?? 0;
        updated = {
          ...updated,
          lastPlayedStage: st,
          stageHighScores: {
            ...updated.stageHighScores,
            [st]: Math.max(prevBest, summary.score),
          },
        };
      }
      statsRef.current = updated;
      saveStats(updated);
      return updated;
    });

    setActiveConfig(null);
    setLastSummary(summary);
    markLocalDirtyAndScheduleSync({ immediate: true });
  };

  const handleSaveRange = (start: number, end: number) => {
    setStats((prev) => {
      const next = recordCustomRange(prev, start, end);
      statsRef.current = next;
      saveStats(next);
      return next;
    });
    markLocalDirtyAndScheduleSync();
  };

  const handleImportBackup = (
    importedProgress: ProgressMap,
    importedStats: StudyStats,
    importedSettings: UserSettings
  ) => {
    progressRef.current = importedProgress;
    statsRef.current = importedStats;
    settingsRef.current = importedSettings;
    setProgress(importedProgress);
    setStats(importedStats);
    setSettings(importedSettings);
    saveProgress(importedProgress);
    saveStats(importedStats);
    saveSettings(importedSettings);
    markLocalDirtyAndScheduleSync({
      immediate: true,
      patchMeta: { settingsUpdatedAt: Date.now() },
    });
  };

  const handleResetAll = () => {
    clearAllData();
    const emptyProgress: ProgressMap = {};
    const freshStats = createDefaultStats();
    progressRef.current = emptyProgress;
    statsRef.current = freshStats;
    settingsRef.current = DEFAULT_SETTINGS;
    setProgress(emptyProgress);
    setStats(freshStats);
    setSettings(DEFAULT_SETTINGS);
    const now = Date.now();
    markLocalDirtyAndScheduleSync({
      immediate: true,
      patchMeta: { resetAt: now, settingsUpdatedAt: now },
    });
  };

  if (loadError) {
    return (
      <div className="app-main" style={{ textAlign: 'center', paddingTop: 64 }}>
        <h2>単語データの読み込みに失敗しました</h2>
        <p style={{ color: 'var(--text-muted)' }}>{loadError}</p>
        <Button onClick={() => window.location.reload()}>再読み込み</Button>
      </div>
    );
  }

  if (!words) {
    return (
      <div className="app-main" style={{ textAlign: 'center', paddingTop: 64 }}>
        <p style={{ color: 'var(--text-muted)' }}>LEAP 2,300語を読み込み中…</p>
      </div>
    );
  }

  // Fullscreen Arcade Mode
  if (activeConfig && activeConfig.mode === 'arcade') {
    const stageHigh = activeConfig.stageNumber
      ? stats.stageHighScores[activeConfig.stageNumber] ?? 0
      : 0;
    return (
      <ArcadeGame
        key={runNonce}
        allWords={words}
        initialProgress={progress}
        config={activeConfig}
        settings={settings}
        highScore={stageHigh}
        onUpdateSettings={updateSettings}
        onCommitProgress={handleCommitProgress}
        onExit={() => setActiveConfig(null)}
      />
    );
  }

  const allAudioOn = settings.bgmEnabled || settings.sfxEnabled;
  const syncLabel = !syncKey
    ? '同期'
    : syncStatus === 'syncing'
      ? '同期中…'
      : syncStatus === 'pending'
        ? '未送信'
        : syncStatus === 'error'
          ? '再同期'
          : '同期済み';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <a
            href="#/"
            className="brand-mark"
            onClick={(e) => {
              e.preventDefault();
              setActiveConfig(null);
              setLastSummary(null);
              setTab('stages');
            }}
          >
            <span className="brand-badge">LEAP</span>
            <div>
              <div className="brand-title">LEAP Master</div>
              <div className="brand-sub">全2,300語 スピード暗記</div>
            </div>
          </a>

          {!activeConfig && !lastSummary && (
            <div className="desktop-nav">
              <SegmentedControl<AppTab>
                ariaLabel="メイン画面切り替え"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'stages', label: 'ステージ学習', icon: <Layers size={15} /> },
                  { value: 'range', label: '範囲指定', icon: <SlidersHorizontal size={15} /> },
                  { value: 'dictionary', label: '単語帳・進捗', icon: <BookOpen size={15} /> },
                ]}
              />
            </div>
          )}

          <div className="header-actions">
            <Button
              size="sm"
              variant={syncKey ? 'secondary' : 'ghost'}
              aria-label="スマホ・PC同期設定を開く"
              onClick={() => setSyncModalOpen(true)}
            >
              <Cloud size={15} color={syncStatus === 'error' ? 'var(--weak)' : syncKey ? 'var(--brand)' : undefined} />
              <span>{syncLabel}</span>
            </Button>
            {canPrompt && (
              <Button size="sm" variant="secondary" onClick={() => void promptInstall()}>
                <Download size={14} />
                <span>アプリ化</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={allAudioOn ? 'サウンドをミュート' : 'サウンドをオン'}
              onClick={() =>
                updateSettings({
                  bgmEnabled: !allAudioOn,
                  sfxEnabled: !allAudioOn,
                })
              }
            >
              {allAudioOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </Button>
          </div>
        </div>
      </header>

      <main className="app-main">
        {activeConfig && activeConfig.mode === 'weakDrill' ? (
          <WeakDrill
            key={runNonce}
            allWords={words}
            initialProgress={progress}
            config={activeConfig}
            settings={settings}
            onCommitProgress={handleCommitProgress}
            onExit={() => setActiveConfig(null)}
          />
        ) : activeConfig && activeConfig.mode === 'flashcard' ? (
          <FlashcardMode
            key={runNonce}
            allWords={words}
            initialProgress={progress}
            config={activeConfig}
            settings={settings}
            onCommitProgress={handleCommitProgress}
            onExit={() => setActiveConfig(null)}
          />
        ) : lastSummary ? (
          <ResultScreen
            summary={lastSummary}
            onReplay={() => handleStartGame(lastSummary.config)}
            onDrillMissed={(missedIds) =>
              handleStartGame({
                ...lastSummary.config,
                title: `${lastSummary.config.title} 苦手復習`,
                subtitle: `ミスした${missedIds.length}語を2回連続正解で克服`,
                mode: 'weakDrill',
                explicitWordIds: missedIds,
              })
            }
            onNextStage={(nextStage) => {
              const startId = (nextStage - 1) * 20 + 1;
              const endId = Math.min(2300, nextStage * 20);
              handleStartGame({
                ...lastSummary.config,
                title: `Stage ${nextStage}`,
                subtitle: `#${startId}–${endId}`,
                sourceType: 'stage',
                stageNumber: nextStage,
                rangeStart: startId,
                rangeEnd: endId,
                explicitWordIds: undefined,
              });
            }}
            onBackHome={() => setLastSummary(null)}
          />
        ) : tab === 'stages' ? (
          <StageHub
            words={words}
            progress={progress}
            stats={stats}
            settings={settings}
            onUpdateSettings={updateSettings}
            onStartGame={handleStartGame}
          />
        ) : tab === 'range' ? (
          <RangeBuilder
            words={words}
            progress={progress}
            stats={stats}
            settings={settings}
            onUpdateSettings={updateSettings}
            onSaveRange={handleSaveRange}
            onStartGame={handleStartGame}
          />
        ) : (
          <DictionaryView
            words={words}
            progress={progress}
            stats={stats}
            settings={settings}
            canInstallPwa={canPrompt}
            isInstalledPwa={isInstalled}
            syncKey={syncKey}
            syncStatus={syncStatus}
            onOpenSyncModal={() => setSyncModalOpen(true)}
            onPromptInstall={promptInstall}
            onUpdateSettings={updateSettings}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
          />
        )}
      </main>

      {!activeConfig && !lastSummary && (
        <nav className="mobile-tabbar" aria-label="モバイルナビゲーション">
          <Button variant="tab" active={tab === 'stages'} onClick={() => setTab('stages')}>
            <Layers size={19} />
            <span>ステージ学習</span>
          </Button>
          <Button variant="tab" active={tab === 'range'} onClick={() => setTab('range')}>
            <SlidersHorizontal size={19} />
            <span>範囲指定</span>
          </Button>
          <Button variant="tab" active={tab === 'dictionary'} onClick={() => setTab('dictionary')}>
            <BookOpen size={19} />
            <span>単語帳・進捗</span>
          </Button>
        </nav>
      )}

      <SyncModal
        isOpen={syncModalOpen}
        syncKey={syncKey}
        syncStatus={syncStatus}
        lastSyncedAt={syncMeta.lastSyncedAt}
        syncError={syncError}
        onClose={() => setSyncModalOpen(false)}
        onStartNewSync={handleStartNewSync}
        onConnectCode={handleConnectCode}
        onSyncNow={() => syncNow()}
        onDisconnect={handleDisconnectSync}
      />
    </div>
  );
}

export default App;
