import { useEffect, useState } from 'react';
import { BookOpen, Download, Layers, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  SessionSummary,
  StudyStats,
  UserSettings,
} from './types/leap';
import {
  clearAllData,
  createDefaultStats,
  DEFAULT_SETTINGS,
  loadProgress,
  loadSettings,
  loadStats,
  recordCustomRange,
  saveProgress,
  saveSettings,
  saveStats,
  updateStudyStreak,
} from './core/storage';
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

type AppTab = 'stages' | 'range' | 'dictionary';

export function App() {
  const [words, setWords] = useState<LeapWord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tab, setTab] = useState<AppTab>('stages');
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [stats, setStats] = useState<StudyStats>(() => loadStats());

  const [activeConfig, setActiveConfig] = useState<GameConfig | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [lastSummary, setLastSummary] = useState<SessionSummary | null>(null);

  const { canPrompt, isInstalled, promptInstall } = usePwaInstall();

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

  const updateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      soundEngine.configure({
        sfxEnabled: next.sfxEnabled,
        bgmEnabled: next.bgmEnabled,
        sfxVolume: next.sfxVolume,
        bgmVolume: next.bgmVolume,
      });
      return next;
    });
  };

  const handleStartGame = (config: GameConfig) => {
    setLastSummary(null);
    setActiveConfig(config);
    setRunNonce((n) => n + 1);
  };

  const handleCommitProgress = (nextProgress: ProgressMap, summary: SessionSummary) => {
    const cloned = { ...nextProgress };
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
      saveStats(updated);
      return updated;
    });

    setActiveConfig(null);
    setLastSummary(summary);
  };

  const handleSaveRange = (start: number, end: number) => {
    setStats((prev) => {
      const next = recordCustomRange(prev, start, end);
      saveStats(next);
      return next;
    });
  };

  const handleImportBackup = (
    importedProgress: ProgressMap,
    importedStats: StudyStats,
    importedSettings: UserSettings
  ) => {
    setProgress(importedProgress);
    setStats(importedStats);
    setSettings(importedSettings);
    saveProgress(importedProgress);
    saveStats(importedStats);
    saveSettings(importedSettings);
  };

  const handleResetAll = () => {
    clearAllData();
    setProgress({});
    setStats(createDefaultStats());
    setSettings(DEFAULT_SETTINGS);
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
    </div>
  );
}

export default App;
