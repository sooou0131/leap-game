import { useEffect, useRef, useState } from 'react';
import { EyeOff, Play, Square, Volume2 } from 'lucide-react';
import type {
  GameConfig,
  GameMode,
  LeapWord,
  ProgressMap,
  QuizDirection,
  RangeStatusFilter,
  UserSettings,
} from '../types/leap';
import { getWordTier } from '../core/srs';
import { speakEnglish, speakJapanese, stopSpeech } from '../audio/speech';
import { Button, SegmentedControl, TierBadge, Toggle } from './ui';

interface WordPreviewSheetProps {
  title: string;
  subtitle: string;
  words: LeapWord[];
  progress: ProgressMap;
  settings: UserSettings;
  sourceType: 'stage' | 'range' | 'review';
  stageNumber?: number;
  rangeStart: number;
  rangeEnd: number;
  statusFilter: RangeStatusFilter;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStart: (config: GameConfig) => void;
}

export function WordPreviewSheet({
  title,
  subtitle,
  words,
  progress,
  settings,
  sourceType,
  stageNumber,
  rangeStart,
  rangeEnd,
  statusFilter,
  onUpdateSettings,
  onStart,
}: WordPreviewSheetProps) {
  const [mode, setMode] = useState<GameMode>('arcade');
  const [hideEn, setHideEn] = useState(false);
  const [hideJa, setHideJa] = useState(false);
  const [peekedIds, setPeekedIds] = useState<Set<number>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [speakingWordId, setSpeakingWordId] = useState<number | null>(null);
  const autoPlayAbortRef = useRef(false);

  useEffect(() => {
    return () => {
      autoPlayAbortRef.current = true;
      stopSpeech();
    };
  }, []);

  const stopAutoPlay = () => {
    autoPlayAbortRef.current = true;
    setIsAutoPlaying(false);
    setSpeakingWordId(null);
    stopSpeech();
  };

  const startAutoPlay = () => {
    if (words.length === 0) return;
    if (isAutoPlaying) {
      stopAutoPlay();
      return;
    }

    autoPlayAbortRef.current = false;
    setIsAutoPlaying(true);

    const playIndex = (idx: number) => {
      if (autoPlayAbortRef.current || idx >= words.length) {
        setIsAutoPlaying(false);
        setSpeakingWordId(null);
        return;
      }
      const w = words[idx];
      setSpeakingWordId(w.id);
      speakEnglish(w.word, {
        onEnd: () => {
          if (autoPlayAbortRef.current) return;
          window.setTimeout(() => {
            if (autoPlayAbortRef.current) return;
            speakJapanese(w.primary, {
              onEnd: () => {
                if (autoPlayAbortRef.current) return;
                window.setTimeout(() => playIndex(idx + 1), 350);
              },
            });
          }, 260);
        },
      });
    };

    playIndex(0);
  };

  const togglePeek = (id: number) => {
    setPeekedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleLaunch = () => {
    stopAutoPlay();
    onStart({
      title,
      subtitle,
      sourceType,
      stageNumber,
      rangeStart,
      rangeEnd,
      mode,
      durationSeconds: settings.defaultDuration,
      direction: settings.defaultDirection,
      includePolysemy: settings.includePolysemy,
      mixReview: sourceType === 'stage' ? settings.mixReview : false,
      statusFilter,
    });
  };

  const displayedWords = words.slice(0, 120);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Game Launch Config */}
      <div
        style={{
          background: 'var(--surface-subtle)',
          borderRadius: 12,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <SegmentedControl<GameMode>
            ariaLabel="学習モード"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'arcade', label: '2レーン・スピード' },
              { value: 'weakDrill', label: '集中ドリル' },
              { value: 'flashcard', label: 'カード＆聞き流し' },
            ]}
          />
          <SegmentedControl<QuizDirection>
            ariaLabel="出題方向"
            value={settings.defaultDirection}
            onChange={(dir) => onUpdateSettings({ defaultDirection: dir })}
            options={[
              { value: 'en-ja', label: '英 → 日' },
              { value: 'ja-en', label: '日 → 英' },
            ]}
          />
        </div>

        {mode === 'arcade' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
              制限時間
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {([30, 50, 90] as const).map((sec) => (
                <Button
                  key={sec}
                  variant="chip"
                  active={settings.defaultDuration === sec}
                  onClick={() => onUpdateSettings({ defaultDuration: sec })}
                >
                  {sec}秒
                </Button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Toggle
            checked={settings.includePolysemy}
            onChange={(v) => onUpdateSettings({ includePolysemy: v })}
            label="多義語のほかの意味も出題"
            description="②・③の意味も混ぜて完璧に仕上げます"
          />
          {sourceType === 'stage' && (
            <Toggle
              checked={settings.mixReview}
              onChange={(v) => onUpdateSettings({ mixReview: v })}
              label="忘れかけの単語を自動で復習ミックス"
              description="過去に覚えた単語を忘却タイミングに合わせて約20%出題します"
            />
          )}
        </div>

        <Button
          size="lg"
          disabled={words.length === 0}
          onClick={handleLaunch}
          style={{ width: '100%' }}
        >
          <Play size={18} />
          <span>スタート（対象 {words.length}語）</span>
        </Button>
      </div>

      {/* MotiTan-style Pre-Study Controls: Hide EN / Hide JA / Continuous Play */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <Button
            variant="chip"
            active={hideEn}
            onClick={() => {
              setHideEn(!hideEn);
              setPeekedIds(new Set());
            }}
          >
            <EyeOff size={13} />
            <span>英語を隠す</span>
          </Button>
          <Button
            variant="chip"
            active={hideJa}
            onClick={() => {
              setHideJa(!hideJa);
              setPeekedIds(new Set());
            }}
          >
            <EyeOff size={13} />
            <span>和訳を隠す</span>
          </Button>
        </div>

        <Button
          variant={isAutoPlaying ? 'danger' : 'secondary'}
          size="sm"
          onClick={startAutoPlay}
          disabled={words.length === 0}
        >
          {isAutoPlaying ? <Square size={14} /> : <Volume2 size={14} />}
          <span>{isAutoPlaying ? '連続再生を停止' : '連続再生'}</span>
        </Button>
      </div>

      {/* Word List */}
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 12,
          overflow: 'hidden',
          background: 'var(--surface)',
        }}
      >
        {displayedWords.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            条件に一致する単語がありません。フィルターを変更してください。
          </div>
        ) : (
          displayedWords.map((w) => {
            const tier = getWordTier(progress[w.id]);
            const isPeeked = peekedIds.has(w.id);
            const isExpanded = expandedIds.has(w.id);
            const isSpeaking = speakingWordId === w.id;

            return (
              <div key={w.id} className={`word-row ${isSpeaking ? 'is-speaking' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${w.word}を発音`}
                    style={{ width: 32, height: 32, padding: 0 }}
                    onClick={() => {
                      stopAutoPlay();
                      speakEnglish(w.word);
                    }}
                  >
                    <Volume2 size={16} />
                  </Button>
                  <span className="tabular" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {w.id}
                  </span>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span
                      onClick={() => hideEn && togglePeek(w.id)}
                      className={hideEn ? `red-sheet-hidden ${isPeeked ? 'is-peeked' : ''}` : ''}
                      style={{ fontWeight: 700, fontSize: 15 }}
                    >
                      {w.word}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>[{w.posLabel}]</span>
                  </div>

                  <div
                    onClick={() => {
                      if (hideJa) togglePeek(w.id);
                      else toggleExpand(w.id);
                    }}
                    className={hideJa ? `red-sheet-hidden ${isPeeked ? 'is-peeked' : ''}` : ''}
                    style={{
                      fontSize: 13,
                      color: hideJa && !isPeeked ? 'transparent' : 'var(--text-secondary)',
                      marginTop: 2,
                      cursor: 'pointer',
                    }}
                  >
                    {isExpanded ? w.full : w.primary}
                  </div>
                </div>

                <TierBadge tier={tier} />
              </div>
            );
          })
        )}
        {words.length > 120 && (
          <div style={{ padding: 10, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', background: 'var(--surface-subtle)' }}>
            プレビューは先頭120語を表示中（ゲームには全{words.length}語が出題されます）
          </div>
        )}
      </div>
    </div>
  );
}
