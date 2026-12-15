import { useCallback, useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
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
import { buildQuestionPool, createQuestion, pickNextPoolEntry, type PoolEntry } from '../core/quizEngine';
import { applyAnswer, getWordTier } from '../core/srs';
import { soundEngine } from '../audio/soundEngine';
import { speakEnglish, stopSpeech } from '../audio/speech';
import { Button } from './ui';

interface ArcadeGameProps {
  allWords: LeapWord[];
  initialProgress: ProgressMap;
  config: GameConfig;
  settings: UserSettings;
  highScore: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onCommitProgress: (nextProgress: ProgressMap, summary: SessionSummary) => void;
  onExit: () => void;
}

interface LaneState {
  question: QuizQuestion;
  spawnedAt: number;
  eliminatedIds: string[];
  hadMiss: boolean;
  hitChoiceId: string | null;
  shake: boolean;
  burst: { key: number; text: string; isGood: boolean } | null;
}

interface WordTracker {
  word: LeapWord;
  beforeScore: number;
  attempts: number;
  firstTryHits: number;
  misses: number;
  bestMs: number;
}

const LEFT_KEYS = ['Q', 'A', 'Z'];
const RIGHT_KEYS = ['U', 'J', 'M'];

export function ArcadeGame({
  allWords,
  initialProgress,
  config,
  settings,
  highScore,
  onUpdateSettings,
  onCommitProgress,
  onExit,
}: ArcadeGameProps) {
  const [phase, setPhase] = useState<'countdown' | 'playing' | 'paused' | 'finished'>('countdown');
  const [countdownText, setCountdownText] = useState<'3' | '2' | '1' | 'START'>('3');
  const [timeLeft, setTimeLeft] = useState<number>(config.durationSeconds);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lanes, setLanes] = useState<[LaneState, LaneState] | null>(null);

  const poolRef = useRef<PoolEntry[]>([]);
  const recentIdsRef = useRef<number[]>([]);
  const progressRef = useRef<ProgressMap>({ ...initialProgress });
  const trackersRef = useRef<Map<number, WordTracker>>(new Map());
  const statsRef = useRef({
    score: 0,
    combo: 0,
    maxCombo: 0,
    correctCount: 0,
    missCount: 0,
    totalResponseMs: 0,
    answeredTurns: 0,
  });

  const lanesRef = useRef<[LaneState, LaneState] | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const leftFallAreaRef = useRef<HTMLDivElement | null>(null);
  const rightFallAreaRef = useRef<HTMLDivElement | null>(null);
  const leftPromptRef = useRef<HTMLDivElement | null>(null);
  const rightPromptRef = useRef<HTMLDivElement | null>(null);
  const burstSeqRef = useRef(1);
  const transitionLockRef = useRef<[boolean, boolean]>([false, false]);
  const pausedAtRef = useRef<number | null>(null);
  const remainingMsRef = useRef<number>(config.durationSeconds * 1000);
  const lastWholeSecRef = useRef<number>(config.durationSeconds);
  const finishedOnceRef = useRef(false);

  const spawnQuestionForLane = useCallback(
    (otherLaneWordId: number | null): QuizQuestion => {
      const blocked = new Set<number>();
      if (otherLaneWordId !== null) blocked.add(otherLaneWordId);
      const entry = pickNextPoolEntry(poolRef.current, blocked, recentIdsRef.current);
      recentIdsRef.current = [entry.word.id, ...recentIdsRef.current].slice(0, 6);
      return createQuestion(
        entry,
        allWords,
        config.direction,
        config.includePolysemy,
        blocked
      );
    },
    [allWords, config.direction, config.includePolysemy]
  );

  // Initialize pool + initial 2 lanes on mount
  useEffect(() => {
    soundEngine.unlock();
    soundEngine.configure({
      sfxEnabled: settings.sfxEnabled,
      bgmEnabled: settings.bgmEnabled,
      sfxVolume: settings.sfxVolume,
      bgmVolume: settings.bgmVolume,
    });

    const pool = buildQuestionPool(allWords, initialProgress, config);
    poolRef.current = pool;

    const q0 = spawnQuestionForLane(null);
    const q1 = spawnQuestionForLane(q0.word.id);

    const now = performance.now();
    const initialLanes: [LaneState, LaneState] = [
      {
        question: q0,
        spawnedAt: now,
        eliminatedIds: [],
        hadMiss: false,
        hitChoiceId: null,
        shake: false,
        burst: null,
      },
      {
        question: q1,
        spawnedAt: now,
        eliminatedIds: [],
        hadMiss: false,
        hitChoiceId: null,
        shake: false,
        burst: null,
      },
    ];
    lanesRef.current = initialLanes;
    setLanes(initialLanes);

    return () => {
      soundEngine.stopBgm();
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown sequence: 3 -> 2 -> 1 -> Start!
  useEffect(() => {
    if (phase !== 'countdown') return;
    setCountdownText('3');
    soundEngine.playCountdown(false);

    const t1 = window.setTimeout(() => {
      setCountdownText('2');
      soundEngine.playCountdown(false);
    }, 600);
    const t2 = window.setTimeout(() => {
      setCountdownText('1');
      soundEngine.playCountdown(false);
    }, 1200);
    const t3 = window.setTimeout(() => {
      setCountdownText('START');
      soundEngine.playCountdown(true);
    }, 1800);
    const t4 = window.setTimeout(() => {
      const now = performance.now();
      if (lanesRef.current) {
        const synced: [LaneState, LaneState] = [
          { ...lanesRef.current[0], spawnedAt: now },
          { ...lanesRef.current[1], spawnedAt: now },
        ];
        lanesRef.current = synced;
        setLanes(synced);
      }
      remainingMsRef.current = config.durationSeconds * 1000;
      lastWholeSecRef.current = config.durationSeconds;
      setPhase('playing');
      soundEngine.startBgm(false);
    }, 2250);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [phase, config.durationSeconds]);

  const finishGame = useCallback(() => {
    if (finishedOnceRef.current) return;
    finishedOnceRef.current = true;
    setPhase('finished');
    soundEngine.stopBgm();
    soundEngine.playFinish();

    const s = statsRef.current;
    const deltas: RoundWordDelta[] = [];
    for (const tr of trackersRef.current.values()) {
      const afterWp = progressRef.current[tr.word.id];
      const beforeWp = initialProgress[tr.word.id];
      deltas.push({
        word: tr.word,
        beforeTier: getWordTier(beforeWp),
        afterTier: getWordTier(afterWp),
        beforeScore: tr.beforeScore,
        afterScore: afterWp?.score ?? tr.beforeScore,
        attempts: tr.attempts,
        firstTryHits: tr.firstTryHits,
        misses: tr.misses,
        bestMs: tr.bestMs === Infinity ? 0 : tr.bestMs,
      });
    }

    const avgResponseMs =
      s.answeredTurns > 0 ? Math.round(s.totalResponseMs / s.answeredTurns) : 0;

    const summary: SessionSummary = {
      config,
      score: s.score,
      isNewRecord: s.score > 0 && s.score > highScore,
      correctCount: s.correctCount,
      missCount: s.missCount,
      maxCombo: s.maxCombo,
      avgResponseMs,
      deltas,
      completedAt: Date.now(),
    };

    window.setTimeout(() => {
      onCommitProgress(progressRef.current, summary);
    }, 1050);
  }, [config, highScore, initialProgress, onCommitProgress]);

  // Main 60fps animation + countdown timer loop
  useEffect(() => {
    if (phase !== 'playing') return;
    let rafId = 0;
    let lastFrame = performance.now();

    const step = (now: number) => {
      const dt = Math.min(80, now - lastFrame);
      lastFrame = now;

      remainingMsRef.current = Math.max(0, remainingMsRef.current - dt);
      const secLeft = Math.ceil(remainingMsRef.current / 1000);

      if (secLeft !== lastWholeSecRef.current) {
        lastWholeSecRef.current = secLeft;
        setTimeLeft(secLeft);
        if (secLeft <= 10 && secLeft > 0) {
          soundEngine.setBgmFastMode(true);
        }
        if (secLeft <= 5 && secLeft >= 1) {
          soundEngine.playUrgentTick();
        }
      }

      // Update falling prompt positions directly via DOM transform for smooth 60-120fps
      const currentLanes = lanesRef.current;
      if (currentLanes) {
        const pairs: Array<[LaneState, HTMLDivElement | null, HTMLDivElement | null]> = [
          [currentLanes[0], leftFallAreaRef.current, leftPromptRef.current],
          [currentLanes[1], rightFallAreaRef.current, rightPromptRef.current],
        ];
        for (const [lane, areaEl, promptEl] of pairs) {
          if (!areaEl || !promptEl) continue;
          const maxTravel = Math.max(24, areaEl.clientHeight - promptEl.offsetHeight - 10);
          const elapsed = Math.max(0, now - lane.spawnedAt);
          const t = Math.min(1, elapsed / 4200);
          // Gentle ease-out descent so word settles smoothly above choices
          const eased = 1 - Math.pow(1 - t, 1.45);
          const yPx = Math.round(eased * maxTravel * 10) / 10;
          promptEl.style.transform = `translate3d(0, ${yPx}px, 0)`;
        }
      }

      if (remainingMsRef.current <= 0) {
        finishGame();
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, finishGame]);

  // Pause automatically if browser tab becomes hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && phaseRef.current === 'playing') {
        pausedAtRef.current = performance.now();
        soundEngine.stopBgm();
        setPhase('paused');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const recordAnswerToProgress = (word: LeapWord, firstTryClean: boolean, elapsedMs: number) => {
    const prev = progressRef.current[word.id];
    const next = applyAnswer(prev, firstTryClean, elapsedMs);
    progressRef.current[word.id] = next;

    let tr = trackersRef.current.get(word.id);
    if (!tr) {
      tr = {
        word,
        beforeScore: prev?.score ?? 0,
        attempts: 0,
        firstTryHits: 0,
        misses: 0,
        bestMs: Infinity,
      };
      trackersRef.current.set(word.id, tr);
    }
    tr.attempts += 1;
    if (firstTryClean) {
      tr.firstTryHits += 1;
      tr.bestMs = Math.min(tr.bestMs, elapsedMs);
    } else {
      tr.misses += 1;
    }
  };

  const handleChoiceTap = useCallback(
    (laneIndex: 0 | 1, choice: QuizChoice) => {
      if (phaseRef.current !== 'playing') return;
      if (transitionLockRef.current[laneIndex]) return;
      const current = lanesRef.current;
      if (!current) return;

      const lane = current[laneIndex];
      if (lane.eliminatedIds.includes(choice.id)) return;

      const now = performance.now();
      const elapsedMs = Math.max(180, now - lane.spawnedAt);

      if (choice.isCorrect) {
        transitionLockRef.current[laneIndex] = true;
        const firstTryClean = !lane.hadMiss;
        const s = statsRef.current;
        s.correctCount += 1;
        s.answeredTurns += 1;
        s.totalResponseMs += elapsedMs;

        if (firstTryClean) {
          s.combo += 1;
          s.maxCombo = Math.max(s.maxCombo, s.combo);
        } else {
          s.combo = 0;
        }

        const speedBonus = elapsedMs <= 1600 ? 20 : elapsedMs <= 2600 ? 10 : 0;
        const comboBonus = Math.min(40, s.combo * 3);
        const pts = (firstTryClean ? 20 : 10) + speedBonus + comboBonus;
        s.score += pts;

        setScore(s.score);
        setCombo(s.combo);
        setCorrectCount(s.correctCount);

        soundEngine.playCorrect(s.combo);
        if (settingsRef.current.speechEnabled && config.direction === 'en-ja') {
          speakEnglish(lane.question.word.word, { rate: 1.05 });
        }

        recordAnswerToProgress(lane.question.word, firstTryClean, elapsedMs);

        const burstKey = burstSeqRef.current++;
        const label = elapsedMs <= 1400 && firstTryClean ? `FAST +${pts}` : `+${pts}`;
        const hitUpdated: [LaneState, LaneState] = [...current] as [LaneState, LaneState];
        hitUpdated[laneIndex] = {
          ...lane,
          hitChoiceId: choice.id,
          burst: { key: burstKey, text: label, isGood: true },
        };
        lanesRef.current = hitUpdated;
        setLanes(hitUpdated);

        window.setTimeout(() => {
          transitionLockRef.current[laneIndex] = false;
          if (phaseRef.current === 'finished') return;
          const latest = lanesRef.current;
          if (!latest) return;
          const otherIdx = laneIndex === 0 ? 1 : 0;
          const nextQ = spawnQuestionForLane(latest[otherIdx].question.word.id);
          const nextLanes: [LaneState, LaneState] = [...latest] as [LaneState, LaneState];
          nextLanes[laneIndex] = {
            question: nextQ,
            spawnedAt: performance.now(),
            eliminatedIds: [],
            hadMiss: false,
            hitChoiceId: null,
            shake: false,
            burst: null,
          };
          lanesRef.current = nextLanes;
          setLanes(nextLanes);
        }, 150);
      } else {
        // Wrong tap: eliminate choice, penalize score, reset combo, keep question active
        const s = statsRef.current;
        s.combo = 0;
        s.missCount += 1;
        s.score = Math.max(0, s.score - 10);

        setScore(s.score);
        setCombo(0);
        soundEngine.playWrong();

        const burstKey = burstSeqRef.current++;
        const updated: [LaneState, LaneState] = [...current] as [LaneState, LaneState];
        updated[laneIndex] = {
          ...lane,
          hadMiss: true,
          eliminatedIds: [...lane.eliminatedIds, choice.id],
          shake: true,
          burst: { key: burstKey, text: '-10', isGood: false },
        };
        lanesRef.current = updated;
        setLanes(updated);

        window.setTimeout(() => {
          const latest = lanesRef.current;
          if (!latest) return;
          const cleared: [LaneState, LaneState] = [...latest] as [LaneState, LaneState];
          cleared[laneIndex] = { ...cleared[laneIndex], shake: false };
          lanesRef.current = cleared;
          setLanes(cleared);
        }, 250);
      }
    },
    [config.direction, spawnQuestionForLane]
  );

  // Desktop keyboard shortcuts (Q/A/Z, U/J/M, plus 1/2/3 & 7/8/9, Space/Escape pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLocaleUpperCase('en-US');

      if (key === 'ESCAPE' || key === ' ') {
        if (phaseRef.current === 'playing') {
          e.preventDefault();
          pausedAtRef.current = performance.now();
          soundEngine.stopBgm();
          setPhase('paused');
        } else if (phaseRef.current === 'paused') {
          e.preventDefault();
          const pauseDur = pausedAtRef.current ? performance.now() - pausedAtRef.current : 0;
          if (lanesRef.current) {
            lanesRef.current = [
              { ...lanesRef.current[0], spawnedAt: lanesRef.current[0].spawnedAt + pauseDur },
              { ...lanesRef.current[1], spawnedAt: lanesRef.current[1].spawnedAt + pauseDur },
            ];
            setLanes(lanesRef.current);
          }
          setPhase('playing');
          soundEngine.startBgm(lastWholeSecRef.current <= 10);
        }
        return;
      }

      if (phaseRef.current !== 'playing' || !lanesRef.current) return;

      const leftMap: Record<string, number> = { Q: 0, A: 1, Z: 2, '1': 0, '2': 1, '3': 2 };
      const rightMap: Record<string, number> = { U: 0, J: 1, M: 2, '7': 0, '8': 1, '9': 2 };

      if (key in leftMap) {
        const ch = lanesRef.current[0].question.choices[leftMap[key]];
        if (ch) handleChoiceTap(0, ch);
      } else if (key in rightMap) {
        const ch = lanesRef.current[1].question.choices[rightMap[key]];
        if (ch) handleChoiceTap(1, ch);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChoiceTap]);

  const togglePause = () => {
    if (phase === 'playing') {
      pausedAtRef.current = performance.now();
      soundEngine.stopBgm();
      setPhase('paused');
    } else if (phase === 'paused') {
      const pauseDur = pausedAtRef.current ? performance.now() - pausedAtRef.current : 0;
      if (lanesRef.current) {
        lanesRef.current = [
          { ...lanesRef.current[0], spawnedAt: lanesRef.current[0].spawnedAt + pauseDur },
          { ...lanesRef.current[1], spawnedAt: lanesRef.current[1].spawnedAt + pauseDur },
        ];
        setLanes(lanesRef.current);
      }
      setPhase('playing');
      soundEngine.startBgm(timeLeft <= 10);
    }
  };

  return (
    <div className="arcade-root">
      {/* Top HUD */}
      <header className="arcade-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button variant="arcadeHud" aria-label="一時停止" onClick={togglePause}>
            <Pause size={16} />
          </Button>
          <div>
            <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.2 }}>{config.title}</div>
            <div style={{ fontSize: 11, color: 'var(--chalk-muted)' }}>{config.subtitle}</div>
          </div>
        </div>

        <div className="arcade-hud-metrics">
          <div className="hud-stat">
            <span className="hud-stat-label">SCORE</span>
            <span className="hud-stat-val">{score}</span>
          </div>
          <div className="hud-stat">
            <span className="hud-stat-label">正解</span>
            <span className="hud-stat-val">{correctCount}</span>
          </div>
          <div className={`hud-timer ${timeLeft <= 10 ? 'is-urgent' : ''}`}>{timeLeft}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Button
            variant="arcadeHud"
            className={settings.bgmEnabled ? '' : 'is-muted'}
            aria-label={settings.bgmEnabled ? 'BGMをオフ' : 'BGMをオン'}
            onClick={() => onUpdateSettings({ bgmEnabled: !settings.bgmEnabled })}
            style={{ color: settings.bgmEnabled ? '#fde047' : undefined }}
          >
            <Music size={15} />
          </Button>
          <Button
            variant="arcadeHud"
            className={settings.sfxEnabled ? '' : 'is-muted'}
            aria-label={settings.sfxEnabled ? '効果音をオフ' : '効果音をオン'}
            onClick={() => onUpdateSettings({ sfxEnabled: !settings.sfxEnabled })}
          >
            {settings.sfxEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </Button>
        </div>
      </header>

      {/* Dual-Lane Arena */}
      <main className="arcade-stage">
        {phase === 'playing' && timeLeft <= 5 && timeLeft >= 1 && (
          <div className="final-countdown-backdrop tabular" aria-hidden="true">
            {timeLeft}
          </div>
        )}

        {combo >= 2 && (
          <div className="center-combo-pill" aria-live="polite">
            <div className="center-combo-num">{combo}</div>
            <div className="center-combo-label">COMBO</div>
          </div>
        )}

        {lanes &&
          ([0, 1] as const).map((laneIdx) => {
            const lane = lanes[laneIdx];
            const keyHints = laneIdx === 0 ? LEFT_KEYS : RIGHT_KEYS;
            const fallRef = laneIdx === 0 ? leftFallAreaRef : rightFallAreaRef;
            const promptRef = laneIdx === 0 ? leftPromptRef : rightPromptRef;
            const isEnPrompt = lane.question.direction === 'en-ja';

            return (
              <section
                key={laneIdx}
                className={`arcade-lane ${lane.shake ? 'is-shake' : ''}`}
                aria-label={laneIdx === 0 ? '左レーン' : '右レーン'}
              >
                {lane.burst && (
                  <div
                    key={lane.burst.key}
                    className={`lane-burst ${lane.burst.isGood ? 'is-good' : 'is-bad'}`}
                  >
                    {lane.burst.text}
                  </div>
                )}

                <div ref={fallRef} className="lane-fall-area">
                  <div ref={promptRef} className="falling-prompt">
                    <div className={isEnPrompt ? 'falling-word-en' : 'falling-word-ja'}>
                      {lane.question.prompt}
                    </div>
                    {lane.question.subLabel && (
                      <span className="falling-sub">{lane.question.subLabel}</span>
                    )}
                  </div>
                </div>

                <div className="lane-choices">
                  {lane.question.choices.map((ch, idx) => {
                    const isEliminated = lane.eliminatedIds.includes(ch.id);
                    const isHit = lane.hitChoiceId === ch.id;
                    return (
                      <Button
                        key={ch.id}
                        variant="arcadeChoice"
                        disabled={isEliminated || phase !== 'playing'}
                        className={`${isEliminated ? 'is-eliminated' : ''} ${isHit ? 'is-hit' : ''}`.trim()}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleChoiceTap(laneIdx, ch);
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) handleChoiceTap(laneIdx, ch);
                        }}
                      >
                        <span className="choice-key-hint" aria-hidden="true">
                          {keyHints[idx]}
                        </span>
                        <span>{ch.text}</span>
                      </Button>
                    );
                  })}
                </div>
              </section>
            );
          })}
      </main>

      <div className="arcade-chalk-tray" aria-hidden="true" />

      {/* Countdown Overlay */}
      {phase === 'countdown' && (
        <div className="arcade-overlay">
          <div style={{ textAlign: 'center' }}>
            <div className="countdown-big tabular">{countdownText}</div>
            <div style={{ marginTop: 12, fontSize: 13, color: 'var(--chalk-muted)' }}>
              PCショートカット：左レーン Q / A / Z ・ 右レーン U / J / M
            </div>
          </div>
        </div>
      )}

      {/* Finish Banner */}
      {phase === 'finished' && (
        <div className="arcade-overlay">
          <div className="countdown-big" style={{ color: '#f472b6' }}>
            FINISH
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <div className="arcade-overlay" role="dialog" aria-modal="true" aria-label="一時停止中">
          <div
            style={{
              background: '#ffffff',
              color: 'var(--text-primary)',
              borderRadius: 16,
              padding: 24,
              width: '100%',
              maxWidth: 340,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              textAlign: 'center',
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>一時停止中</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              残り {timeLeft}秒・現在のスコア {score}
            </p>
            <Button size="lg" onClick={togglePause}>
              <Play size={16} />
              <span>再開する</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => onUpdateSettings({ speechEnabled: !settings.speechEnabled })}
            >
              発音読み上げ：{settings.speechEnabled ? 'オン' : 'オフ'}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                soundEngine.stopBgm();
                onExit();
              }}
            >
              <X size={16} />
              <span>中断して戻る</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
