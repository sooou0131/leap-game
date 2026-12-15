import { useMemo, useState } from 'react';
import { Flame, Play, RotateCcw, X } from 'lucide-react';
import type { GameConfig, LeapWord, ProgressMap, StudyStats, UserSettings } from '../types/leap';
import { getDueReviewWords, summarizeTierCounts } from '../core/srs';
import { BrandBadge, Button, Card, TierProgressBar } from './ui';
import { WordPreviewSheet } from './WordPreviewSheet';

interface StageHubProps {
  words: LeapWord[];
  progress: ProgressMap;
  stats: StudyStats;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStartGame: (config: GameConfig) => void;
}

const PARTS = [
  { part: 1 as const, label: 'Part 1', range: '1–400', startStage: 1, endStage: 20 },
  { part: 2 as const, label: 'Part 2', range: '401–1000', startStage: 21, endStage: 50 },
  { part: 3 as const, label: 'Part 3', range: '1001–1400', startStage: 51, endStage: 70 },
  { part: 4 as const, label: 'Part 4', range: '1401–1935', startStage: 71, endStage: 97 },
  { part: 5 as const, label: 'Part 5', range: '1936–2300', startStage: 98, endStage: 115 },
];

export function StageHub({
  words,
  progress,
  stats,
  settings,
  onUpdateSettings,
  onStartGame,
}: StageHubProps) {
  const defaultPart = useMemo(() => {
    const s = stats.lastPlayedStage || 1;
    const found = PARTS.find((p) => s >= p.startStage && s <= p.endStage);
    return found?.part ?? 1;
  }, [stats.lastPlayedStage]);

  const [activePart, setActivePart] = useState<1 | 2 | 3 | 4 | 5>(defaultPart);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);

  const globalSummary = useMemo(() => summarizeTierCounts(words, progress), [words, progress]);

  const dueWords = useMemo(
    () => getDueReviewWords(words, progress, new Set(), 40),
    [words, progress]
  );

  // Recommend next sequential stage: first stage < 18 mastered, or lastPlayedStage
  const nextStage = useMemo(() => {
    if (stats.lastPlayedStage >= 1 && stats.lastPlayedStage <= 115) {
      return stats.lastPlayedStage;
    }
    return 1;
  }, [stats.lastPlayedStage]);

  const stagesInPart = useMemo(() => {
    const meta = PARTS.find((p) => p.part === activePart)!;
    const list = [];
    for (let st = meta.startStage; st <= meta.endStage; st++) {
      const startId = (st - 1) * 20 + 1;
      const endId = Math.min(2300, st * 20);
      const stageWords = words.slice(startId - 1, endId);
      const summary = summarizeTierCounts(stageWords, progress);
      list.push({
        stage: st,
        startId,
        endId,
        words: stageWords,
        summary,
        highScore: stats.stageHighScores[st] ?? 0,
      });
    }
    return list;
  }, [activePart, words, progress, stats.stageHighScores]);

  const modalStageWords = useMemo(() => {
    if (selectedStage === null) return [];
    const startId = (selectedStage - 1) * 20 + 1;
    const endId = Math.min(2300, selectedStage * 20);
    return words.slice(startId - 1, endId);
  }, [selectedStage, words]);

  const nextStartId = (nextStage - 1) * 20 + 1;
  const nextEndId = Math.min(2300, nextStage * 20);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Hero Summary & 1-Tap Sequential Continue */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                LEAP 全2,300語 マスター進捗
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 2 }}>
                <span className="tabular" style={{ fontSize: 28, fontWeight: 700 }}>
                  {globalSummary.mastered}
                </span>
                <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                  / 2,300語 覚えた（ほぼ覚えた {globalSummary.almost}語・苦手 {globalSummary.weak}語）
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <BrandBadge>
                <Flame size={13} />
                <span>{stats.streakDays}日連続</span>
              </BrandBadge>
              <span className="ui-badge badge-unseen tabular">
                今日 {stats.dailyWordsReviewed}回回答
              </span>
            </div>
          </div>

          <TierProgressBar
            mastered={globalSummary.mastered}
            almost={globalSummary.almost}
            vague={globalSummary.vague}
            weak={globalSummary.weak}
            total={globalSummary.total}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Button
              size="lg"
              onClick={() => setSelectedStage(nextStage)}
              style={{ flex: '1 1 240px' }}
            >
              <Play size={18} />
              <span>
                つづきから（Stage {nextStage}：#{nextStartId}–{nextEndId}）
              </span>
            </Button>

            {dueWords.length > 0 && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() =>
                  onStartGame({
                    title: '忘れかけ復習ミックス',
                    subtitle: `復習タイミングの${dueWords.length}語`,
                    sourceType: 'review',
                    rangeStart: 1,
                    rangeEnd: 2300,
                    mode: 'arcade',
                    durationSeconds: settings.defaultDuration,
                    direction: settings.defaultDirection,
                    includePolysemy: settings.includePolysemy,
                    mixReview: false,
                    statusFilter: 'due',
                    explicitWordIds: dueWords.map((w) => w.id),
                  })
                }
              >
                <RotateCcw size={17} />
                <span>復習テスト（{dueWords.length}語）</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Part Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>ステージ一覧（1から順に20語ずつ）</h2>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {PARTS.map((p) => (
            <Button
              key={p.part}
              variant="chip"
              active={activePart === p.part}
              onClick={() => setActivePart(p.part)}
            >
              {p.label} ({p.range})
            </Button>
          ))}
        </div>
      </div>

      {/* Stage Grid */}
      <div className="stage-grid">
        {stagesInPart.map((st) => {
          const isCurrent = st.stage === nextStage;
          return (
            <Button
              key={st.stage}
              variant="stageCard"
              active={isCurrent}
              onClick={() => setSelectedStage(st.stage)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>Stage {st.stage}</span>
                {st.highScore > 0 ? (
                  <span className="ui-badge badge-brand tabular">Best {st.highScore}</span>
                ) : isCurrent ? (
                  <span className="ui-badge badge-almost">Next</span>
                ) : null}
              </div>

              <div className="tabular" style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
                #{st.startId} – #{st.endId}
              </div>

              <TierProgressBar
                mastered={st.summary.mastered}
                almost={st.summary.almost}
                vague={st.summary.vague}
                weak={st.summary.weak}
                total={st.summary.total}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                <span className="tabular">覚えた {st.summary.mastered}/{st.summary.total}</span>
                {st.summary.weak > 0 && (
                  <span className="tabular" style={{ color: 'var(--weak)', fontWeight: 600 }}>
                    苦手 {st.summary.weak}
                  </span>
                )}
              </div>
            </Button>
          );
        })}
      </div>

      {/* Stage Preview & Launch Sheet Modal */}
      {selectedStage !== null && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Stage ${selectedStage} 準備画面`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedStage(null);
          }}
        >
          <div className="modal-panel">
            <div className="modal-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 17 }}>
                  Stage {selectedStage}（#{(selectedStage - 1) * 20 + 1} – #{Math.min(2300, selectedStage * 20)}）
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  単語の予習・音読をしてからスタートできます
                </div>
              </div>
              <Button variant="ghost" size="sm" aria-label="閉じる" onClick={() => setSelectedStage(null)}>
                <X size={18} />
              </Button>
            </div>
            <div className="modal-body">
              <WordPreviewSheet
                title={`Stage ${selectedStage}`}
                subtitle={`#${(selectedStage - 1) * 20 + 1}–${Math.min(2300, selectedStage * 20)}`}
                words={modalStageWords}
                progress={progress}
                settings={settings}
                sourceType="stage"
                stageNumber={selectedStage}
                rangeStart={(selectedStage - 1) * 20 + 1}
                rangeEnd={Math.min(2300, selectedStage * 20)}
                statusFilter="all"
                onUpdateSettings={onUpdateSettings}
                onStart={(cfg) => {
                  setSelectedStage(null);
                  onStartGame(cfg);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
