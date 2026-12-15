import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Volume2 } from 'lucide-react';
import type {
  GameConfig,
  LeapWord,
  ProgressMap,
  QuizChoice,
  QuizQuestion,
  RoundWordDelta,
  SessionSummary,
  UserSettings,
} from '../types/leap';
import { buildQuestionPool, createQuestion } from '../core/quizEngine';
import { applyAnswer, getWordTier } from '../core/srs';
import { soundEngine } from '../audio/soundEngine';
import { speakEnglish } from '../audio/speech';
import { Button, Card } from './ui';

interface WeakDrillProps {
  allWords: LeapWord[];
  initialProgress: ProgressMap;
  config: GameConfig;
  settings: UserSettings;
  onCommitProgress: (nextProgress: ProgressMap, summary: SessionSummary) => void;
  onExit: () => void;
}

interface QueueItem {
  word: LeapWord;
  hitsNeeded: number;
}

export function WeakDrill({
  allWords,
  initialProgress,
  config,
  settings,
  onCommitProgress,
  onExit,
}: WeakDrillProps) {
  const initialQueue = useMemo(() => {
    const pool = buildQuestionPool(allWords, initialProgress, config);
    // Cap focused drill queue to 20 words at a time so each drill feels brisk & completable
    return pool.slice(0, 20).map((e) => ({ word: e.word, hitsNeeded: 2 }));
  }, [allWords, initialProgress, config]);

  const [queue, setQueue] = useState<QueueItem[]>(initialQueue);
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([]);
  const [hadMiss, setHadMiss] = useState(false);
  const [graduatedCount, setGraduatedCount] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const progressRef = useRef<ProgressMap>({ ...initialProgress });
  const trackersRef = useRef<Map<number, { beforeScore: number; attempts: number; hits: number; misses: number; bestMs: number }>>(
    new Map()
  );
  const statsRef = useRef({ correct: 0, miss: 0, totalMs: 0, turns: 0, maxCombo: 0, combo: 0 });
  const shownAtRef = useRef<number>(performance.now());
  const totalWords = initialQueue.length;

  const currentItem = queue[0];

  const question: QuizQuestion | null = useMemo(() => {
    if (!currentItem) return null;
    shownAtRef.current = performance.now();
    return createQuestion(
      { word: currentItem.word, isReviewMix: false, weight: 1 },
      allWords,
      config.direction,
      config.includePolysemy,
      new Set()
    );
  }, [currentItem, allWords, config.direction, config.includePolysemy]);

  const finishDrill = () => {
    const deltas: RoundWordDelta[] = [];
    for (const [id, tr] of trackersRef.current.entries()) {
      const word = allWords[id - 1];
      const beforeWp = initialProgress[id];
      const afterWp = progressRef.current[id];
      deltas.push({
        word,
        beforeTier: getWordTier(beforeWp),
        afterTier: getWordTier(afterWp),
        beforeScore: tr.beforeScore,
        afterScore: afterWp?.score ?? tr.beforeScore,
        attempts: tr.attempts,
        firstTryHits: tr.hits,
        misses: tr.misses,
        bestMs: tr.bestMs === Infinity ? 0 : tr.bestMs,
      });
    }
    const s = statsRef.current;
    soundEngine.playFinish();
    onCommitProgress(progressRef.current, {
      config,
      score: s.correct * 25,
      isNewRecord: false,
      correctCount: s.correct,
      missCount: s.miss,
      maxCombo: s.maxCombo,
      avgResponseMs: s.turns > 0 ? Math.round(s.totalMs / s.turns) : 0,
      deltas,
      completedAt: Date.now(),
    });
  };

  const handleChoice = (choice: QuizChoice) => {
    if (!currentItem || !question || eliminatedIds.includes(choice.id)) return;
    soundEngine.unlock();
    const elapsed = Math.max(200, performance.now() - shownAtRef.current);

    if (choice.isCorrect) {
      const clean = !hadMiss;
      const prevWp = progressRef.current[currentItem.word.id];
      progressRef.current[currentItem.word.id] = applyAnswer(prevWp, clean, elapsed);

      let tr = trackersRef.current.get(currentItem.word.id);
      if (!tr) {
        tr = {
          beforeScore: prevWp?.score ?? 0,
          attempts: 0,
          hits: 0,
          misses: 0,
          bestMs: Infinity,
        };
        trackersRef.current.set(currentItem.word.id, tr);
      }
      tr.attempts += 1;
      if (clean) {
        tr.hits += 1;
        tr.bestMs = Math.min(tr.bestMs, elapsed);
        statsRef.current.combo += 1;
        statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, statsRef.current.combo);
      } else {
        tr.misses += 1;
        statsRef.current.combo = 0;
      }
      statsRef.current.correct += 1;
      statsRef.current.turns += 1;
      statsRef.current.totalMs += elapsed;

      soundEngine.playCorrect(statsRef.current.combo);
      if (settings.speechEnabled) {
        speakEnglish(currentItem.word.word);
      }

      const nextNeeded = clean ? currentItem.hitsNeeded - 1 : 2;
      const rest = queue.slice(1);
      let nextQueue: QueueItem[];
      if (nextNeeded <= 0) {
        setGraduatedCount((c) => c + 1);
        nextQueue = rest;
        setFeedback('完全クリア');
      } else {
        const insertAt = Math.min(rest.length, 2);
        nextQueue = [...rest.slice(0, insertAt), { word: currentItem.word, hitsNeeded: nextNeeded }, ...rest.slice(insertAt)];
        setFeedback(clean ? 'あと1回連続正解で卒業' : 'やり直し（あと2回）');
      }

      setEliminatedIds([]);
      setHadMiss(false);

      if (nextQueue.length === 0) {
        setQueue([]);
        finishDrill();
      } else {
        setQueue(nextQueue);
      }
    } else {
      statsRef.current.miss += 1;
      statsRef.current.combo = 0;
      soundEngine.playWrong();
      setHadMiss(true);
      setEliminatedIds((prev) => [...prev, choice.id]);
    }
  };

  if (!currentItem || !question) {
    return (
      <Card>
        <div style={{ textAlign: 'center', padding: 24 }}>
          <CheckCircle2 size={36} color="var(--mastered)" />
          <p>対象の単語がありません。</p>
          <Button onClick={onExit}>戻る</Button>
        </div>
      </Card>
    );
  }

  return (
    <div style={{ maxWidth: 620, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button variant="ghost" size="sm" onClick={onExit}>
          <ArrowLeft size={16} />
          <span>終了する</span>
        </Button>
        <div className="tabular" style={{ fontSize: 13, fontWeight: 700, color: 'var(--brand)' }}>
          卒業 {graduatedCount} / {totalWords}語（各2回連続正解でクリア）
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="ui-badge badge-brand tabular">
              #{currentItem.word.id} ・ 残り{currentItem.hitsNeeded}回
            </span>
            {feedback && (
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                {feedback}
              </span>
            )}
          </div>

          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: 'var(--text-primary)' }}>
              {question.prompt}
            </div>
            {question.subLabel && (
              <span className="ui-badge badge-vague" style={{ marginTop: 6 }}>
                {question.subLabel}
              </span>
            )}
            <div style={{ marginTop: 10 }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => speakEnglish(currentItem.word.word)}
              >
                <Volume2 size={16} />
                <span>発音</span>
              </Button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {question.choices.map((ch) => {
              const elim = eliminatedIds.includes(ch.id);
              return (
                <Button
                  key={ch.id}
                  variant={elim ? 'danger' : 'secondary'}
                  size="lg"
                  disabled={elim}
                  onClick={() => handleChoice(ch)}
                  style={{
                    justifyContent: 'center',
                    height: 'auto',
                    minHeight: 52,
                    padding: '10px 16px',
                    textDecoration: elim ? 'line-through' : 'none',
                  }}
                >
                  {ch.text}
                </Button>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
