import { useMemo, useState } from 'react';
import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  RangeStatusFilter,
  StudyStats,
  UserSettings,
} from '../types/leap';
import { applyStatusFilter } from '../core/quizEngine';
import { Card, Input, Button } from './ui';
import { WordPreviewSheet } from './WordPreviewSheet';

interface RangeBuilderProps {
  words: LeapWord[];
  progress: ProgressMap;
  stats: StudyStats;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSaveRange: (start: number, end: number) => void;
  onStartGame: (config: GameConfig) => void;
}

const PRESET_RANGES = [
  { label: '1–100', start: 1, end: 100 },
  { label: 'Part 1 (1–400)', start: 1, end: 400 },
  { label: 'Part 2 (401–1000)', start: 401, end: 1000 },
  { label: 'Part 3 (1001–1400)', start: 1001, end: 1400 },
  { label: 'Part 4 (1401–1935)', start: 1401, end: 1935 },
  { label: 'Part 5 (1936–2300)', start: 1936, end: 2300 },
  { label: '全範囲 (1–2300)', start: 1, end: 2300 },
];

const STATUS_FILTERS: Array<{ value: RangeStatusFilter; label: string }> = [
  { value: 'all', label: 'すべて' },
  { value: 'weak', label: '苦手のみ' },
  { value: 'weakAndVague', label: '苦手・うろ覚え' },
  { value: 'unseen', label: '未学習のみ' },
  { value: 'due', label: '復習期限' },
];

export function RangeBuilder({
  words,
  progress,
  stats,
  settings,
  onUpdateSettings,
  onSaveRange,
  onStartGame,
}: RangeBuilderProps) {
  const [startInput, setStartInput] = useState('1');
  const [endInput, setEndInput] = useState('100');
  const [statusFilter, setStatusFilter] = useState<RangeStatusFilter>('all');

  const { startNum, endNum } = useMemo(() => {
    const rawS = Math.max(1, Math.min(2300, parseInt(startInput, 10) || 1));
    const rawE = Math.max(1, Math.min(2300, parseInt(endInput, 10) || 1));
    return {
      startNum: Math.min(rawS, rawE),
      endNum: Math.max(rawS, rawE),
    };
  }, [startInput, endInput]);

  const filteredWords = useMemo(() => {
    const slice = words.slice(startNum - 1, endNum);
    return applyStatusFilter(slice, progress, statusFilter);
  }, [words, progress, startNum, endNum, statusFilter]);

  const applyRange = (s: number, e: number) => {
    setStartInput(String(s));
    setEndInput(String(e));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>範囲を指定して学習</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              テスト範囲や苦手箇所に合わせて、好きな番号（1〜2300）と習熟度フィルターを組み合わせられます。
            </p>
          </div>

          {/* Numeric Inputs (>= 16px on mobile) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'end', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                開始番号
              </span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={2300}
                value={startInput}
                onChange={(e) => setStartInput(e.target.value)}
                className="tabular"
              />
            </label>
            <span style={{ paddingBottom: 10, fontWeight: 700, color: 'var(--text-muted)' }}>〜</span>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                終了番号
              </span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={2300}
                value={endInput}
                onChange={(e) => setEndInput(e.target.value)}
                className="tabular"
              />
            </label>
          </div>

          {/* Presets */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              クイック範囲プリセット
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {PRESET_RANGES.map((p) => {
                const active = startNum === p.start && endNum === p.end;
                return (
                  <Button
                    key={p.label}
                    variant="chip"
                    active={active}
                    onClick={() => applyRange(p.start, p.end)}
                  >
                    {p.label}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Recent Ranges */}
          {stats.recentRanges.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                最近使った範囲
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {stats.recentRanges.map((r) => (
                  <Button
                    key={`${r.start}-${r.end}`}
                    variant="chip"
                    onClick={() => applyRange(r.start, r.end)}
                  >
                    #{r.start}–{r.end}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Status Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              絞り込み条件（現在の該当：{filteredWords.length}語）
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {STATUS_FILTERS.map((f) => (
                <Button
                  key={f.value}
                  variant="chip"
                  active={statusFilter === f.value}
                  onClick={() => setStatusFilter(f.value)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <WordPreviewSheet
          title={`範囲 #${startNum}–${endNum}`}
          subtitle={`${STATUS_FILTERS.find((f) => f.value === statusFilter)?.label ?? 'すべて'}・${filteredWords.length}語`}
          words={filteredWords}
          progress={progress}
          settings={settings}
          sourceType="range"
          rangeStart={startNum}
          rangeEnd={endNum}
          statusFilter={statusFilter}
          onUpdateSettings={onUpdateSettings}
          onStart={(cfg) => {
            onSaveRange(startNum, endNum);
            onStartGame(cfg);
          }}
        />
      </Card>
    </div>
  );
}
