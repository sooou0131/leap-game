import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ChevronLeft, RotateCcw, Target, Volume2 } from 'lucide-react';
import type { MasteryTier, RoundWordDelta, SessionSummary } from '../types/leap';
import { getTierLabel } from '../core/srs';
import { speakEnglish } from '../audio/speech';
import { BrandBadge, Button, Card, TierBadge } from './ui';

interface ResultScreenProps {
  summary: SessionSummary;
  onReplay: () => void;
  onDrillMissed: (wordIds: number[]) => void;
  onNextStage: (nextStage: number) => void;
  onBackHome: () => void;
}

const TIER_ORDER: MasteryTier[] = ['mastered', 'almost', 'vague', 'weak'];

export function ResultScreen({
  summary,
  onReplay,
  onDrillMissed,
  onNextStage,
  onBackHome,
}: ResultScreenProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const upCount = useMemo(
    () => summary.deltas.filter((d) => d.afterScore > d.beforeScore).length,
    [summary.deltas]
  );
  const downCount = useMemo(
    () => summary.deltas.filter((d) => d.afterScore < d.beforeScore).length,
    [summary.deltas]
  );

  const missedIds = useMemo(
    () => summary.deltas.filter((d) => d.misses > 0).map((d) => d.word.id),
    [summary.deltas]
  );

  const totalAnswers = summary.correctCount + summary.missCount;
  const accuracy = totalAnswers > 0 ? Math.round((summary.correctCount / totalAnswers) * 100) : 0;

  const grouped = useMemo(() => {
    const map: Record<MasteryTier, RoundWordDelta[]> = {
      mastered: [],
      almost: [],
      vague: [],
      weak: [],
      unseen: [],
    };
    for (const d of summary.deltas) {
      map[d.afterTier].push(d);
    }
    return map;
  }, [summary.deltas]);

  const nextStageNum =
    summary.config.sourceType === 'stage' &&
    summary.config.stageNumber &&
    summary.config.stageNumber < 115
      ? summary.config.stageNumber + 1
      : null;

  return (
    <div style={{ maxWidth: 780, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Summary Header Card */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                {summary.config.title} ・ {summary.config.subtitle}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 2 }}>
                <span className="tabular" style={{ fontSize: 34, fontWeight: 700, color: 'var(--brand)' }}>
                  {summary.score}
                </span>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>pts</span>
                {summary.isNewRecord && <BrandBadge>自己ベスト更新</BrandBadge>}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {upCount > 0 && (
                <span className="ui-badge badge-mastered tabular">
                  <ArrowUp size={13} />
                  UP {upCount}語
                </span>
              )}
              {downCount > 0 && (
                <span className="ui-badge badge-weak tabular">
                  <ArrowDown size={13} />
                  DOWN {downCount}語
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 8,
              background: 'var(--surface-subtle)',
              borderRadius: 12,
              padding: 12,
              textAlign: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>正答数</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 700 }}>
                {summary.correctCount}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>正答率</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 700 }}>
                {accuracy}%
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>最大コンボ</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 700 }}>
                {summary.maxCombo}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>平均速度</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 700 }}>
                {summary.avgResponseMs > 0
                  ? `${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(summary.avgResponseMs / 1000)}s`
                  : '-'}
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Button size="lg" onClick={onReplay} style={{ flex: '1 1 160px' }}>
              <RotateCcw size={16} />
              <span>続けてプレイ</span>
            </Button>

            {missedIds.length > 0 && (
              <Button
                variant="danger"
                size="lg"
                onClick={() => onDrillMissed(missedIds)}
                style={{ flex: '1 1 180px' }}
              >
                <Target size={16} />
                <span>苦手だけ復習（{missedIds.length}語）</span>
              </Button>
            )}

            {nextStageNum && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => onNextStage(nextStageNum)}
                style={{ flex: '1 1 180px' }}
              >
                <span>Stage {nextStageNum}へ</span>
                <ArrowRight size={16} />
              </Button>
            )}

            <Button variant="ghost" size="lg" onClick={onBackHome}>
              <ChevronLeft size={16} />
              <span>一覧へ</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* MotiTan-style Grouped Learned Words */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>学んだ単語（{summary.deltas.length}語）</h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              タップするとLEAPの全意味・語法を表示します
            </p>
          </div>

          {summary.deltas.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
              回答した単語がありません。
            </div>
          ) : (
            TIER_ORDER.map((tier) => {
              const items = grouped[tier];
              if (items.length === 0) return null;
              return (
                <div key={tier} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <TierBadge tier={tier} />
                    <span className="tabular" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                      {getTierLabel(tier)} {items.length}語
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {items.map((d) => {
                      const diff = d.afterScore - d.beforeScore;
                      const expanded = expandedId === d.word.id;
                      return (
                        <div
                          key={d.word.id}
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 12,
                            padding: 10,
                            background: 'var(--surface)',
                            cursor: 'pointer',
                          }}
                          onClick={() => setExpandedId(expanded ? null : d.word.id)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`${d.word.word}を発音`}
                                style={{ width: 28, height: 28, padding: 0 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  speakEnglish(d.word.word);
                                }}
                              >
                                <Volume2 size={15} />
                              </Button>
                              <span style={{ fontWeight: 700, fontSize: 15 }}>{d.word.word}</span>
                              <span className="tabular" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                #{d.word.id}
                              </span>
                            </div>

                            {diff > 0 ? (
                              <span className="ui-badge badge-mastered">UP</span>
                            ) : diff < 0 ? (
                              <span className="ui-badge badge-weak">DOWN</span>
                            ) : null}
                          </div>

                          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4, paddingLeft: 34 }}>
                            {expanded ? d.word.full : d.word.primary}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
