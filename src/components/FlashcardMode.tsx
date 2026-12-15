import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Headphones, RotateCw, Square, Volume2, X } from 'lucide-react';
import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  RoundWordDelta,
  SessionSummary,
  UserSettings,
} from '../types/leap';
import { filterWordsByConfig } from '../core/quizEngine';
import { applyAnswer, getWordTier } from '../core/srs';
import { soundEngine } from '../audio/soundEngine';
import { speakEnglish, speakJapanese, stopSpeech } from '../audio/speech';
import { Button, Card, TierBadge } from './ui';

interface FlashcardModeProps {
  allWords: LeapWord[];
  initialProgress: ProgressMap;
  config: GameConfig;
  settings: UserSettings;
  onCommitProgress: (nextProgress: ProgressMap, summary: SessionSummary) => void;
  onExit: () => void;
}

export function FlashcardMode({
  allWords,
  initialProgress,
  config,
  settings,
  onCommitProgress,
  onExit,
}: FlashcardModeProps) {
  const deck = useMemo(
    () => filterWordsByConfig(allWords, initialProgress, config),
    [allWords, initialProgress, config]
  );

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [listeningMode, setListeningMode] = useState(false);

  const progressRef = useRef<ProgressMap>({ ...initialProgress });
  const deltasRef = useRef<Map<number, RoundWordDelta>>(new Map());
  const countsRef = useRef({ ok: 0, miss: 0 });
  const listeningAbortRef = useRef(false);

  const current = deck[index];

  useEffect(() => {
    return () => {
      listeningAbortRef.current = true;
      stopSpeech();
    };
  }, []);

  useEffect(() => {
    if (!listeningMode || !current) return;
    listeningAbortRef.current = false;
    setFlipped(false);

    speakEnglish(current.word, {
      onEnd: () => {
        if (listeningAbortRef.current) return;
        window.setTimeout(() => {
          if (listeningAbortRef.current) return;
          setFlipped(true);
          speakJapanese(current.primary, {
            onEnd: () => {
              if (listeningAbortRef.current) return;
              window.setTimeout(() => {
                if (listeningAbortRef.current) return;
                if (index + 1 < deck.length) {
                  setIndex((i) => i + 1);
                } else {
                  setListeningMode(false);
                }
              }, 600);
            },
          });
        }, 420);
      },
    });

    return () => {
      listeningAbortRef.current = true;
      stopSpeech();
    };
  }, [listeningMode, index, current, deck.length]);

  const finishDeck = () => {
    listeningAbortRef.current = true;
    stopSpeech();
    soundEngine.playFinish();
    onCommitProgress(progressRef.current, {
      config,
      score: countsRef.current.ok * 20,
      isNewRecord: false,
      correctCount: countsRef.current.ok,
      missCount: countsRef.current.miss,
      maxCombo: countsRef.current.ok,
      avgResponseMs: 0,
      deltas: [...deltasRef.current.values()],
      completedAt: Date.now(),
    });
  };

  const gradeCard = (known: boolean) => {
    if (!current) return;
    soundEngine.unlock();
    const prev = progressRef.current[current.id];
    const next = applyAnswer(prev, known, known ? 1600 : 3500);
    progressRef.current[current.id] = next;

    if (known) {
      countsRef.current.ok += 1;
      soundEngine.playCorrect(countsRef.current.ok);
    } else {
      countsRef.current.miss += 1;
      soundEngine.playWrong();
    }

    deltasRef.current.set(current.id, {
      word: current,
      beforeTier: getWordTier(initialProgress[current.id]),
      afterTier: getWordTier(next),
      beforeScore: initialProgress[current.id]?.score ?? 0,
      afterScore: next.score,
      attempts: 1,
      firstTryHits: known ? 1 : 0,
      misses: known ? 0 : 1,
      bestMs: 0,
    });

    setFlipped(false);
    if (index + 1 >= deck.length) {
      finishDeck();
    } else {
      setIndex((i) => i + 1);
    }
  };

  if (!current) {
    return (
      <Card>
        <div style={{ textAlign: 'center', padding: 24 }}>
          <p>対象の単語がありません。</p>
          <Button onClick={onExit}>戻る</Button>
        </div>
      </Card>
    );
  }

  return (
    <div style={{ maxWidth: 620, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Button variant="ghost" size="sm" onClick={onExit}>
          <ArrowLeft size={16} />
          <span>終了</span>
        </Button>

        <div className="tabular" style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)' }}>
          {index + 1} / {deck.length}語
        </div>

        <Button
          variant={listeningMode ? 'danger' : 'secondary'}
          size="sm"
          onClick={() => setListeningMode((v) => !v)}
        >
          {listeningMode ? <Square size={14} /> : <Headphones size={14} />}
          <span>{listeningMode ? '聞き流し停止' : '聞き流し自動再生'}</span>
        </Button>
      </div>

      <Card>
        <div
          role="button"
          tabIndex={0}
          aria-label="カードをめくる"
          onClick={() => {
            setFlipped((f) => {
              const next = !f;
              if (next && settings.speechEnabled) speakEnglish(current.word);
              return next;
            });
          }}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
          style={{
            minHeight: 260,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            cursor: 'pointer',
            padding: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="tabular" style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>
              #{current.id} [{current.posLabel}]
            </span>
            <TierBadge tier={getWordTier(progressRef.current[current.id])} />
          </div>

          <div style={{ textAlign: 'center', padding: '20px 8px' }}>
            {config.direction === 'en-ja' ? (
              <>
                <div style={{ fontSize: 32, fontWeight: 700 }}>{current.word}</div>
                {flipped ? (
                  <div style={{ marginTop: 16, fontSize: 18, fontWeight: 600, color: 'var(--brand)' }}>
                    {current.full}
                  </div>
                ) : (
                  <div style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
                    タップして意味を表示
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{current.primary}</div>
                {flipped ? (
                  <div style={{ marginTop: 16, fontSize: 30, fontWeight: 700, color: 'var(--brand)' }}>
                    {current.word}
                  </div>
                ) : (
                  <div style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
                    タップして英単語を表示
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                speakEnglish(current.word);
              }}
            >
              <Volume2 size={16} />
              <span>発音を聞く</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setFlipped((f) => !f);
              }}
            >
              <RotateCw size={15} />
              <span>めくる</span>
            </Button>
          </div>
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Button variant="danger" size="lg" onClick={() => gradeCard(false)}>
          <X size={18} />
          <span>まだ（要復習）</span>
        </Button>
        <Button variant="primary" size="lg" onClick={() => gradeCard(true)}>
          <Check size={18} />
          <span>覚えた</span>
        </Button>
      </div>
    </div>
  );
}
