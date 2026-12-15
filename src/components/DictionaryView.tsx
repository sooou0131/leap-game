import { useMemo, useRef, useState } from 'react';
import { Cloud, Download, Search, Smartphone, Trash2, Upload, Volume2 } from 'lucide-react';
import type { LeapWord, MasteryTier, ProgressMap, StudyStats, SyncStatus, UserSettings } from '../types/leap';
import { exportBackupJson, parseAndValidateBackup } from '../core/storage';
import { getWordTier, summarizeTierCounts } from '../core/srs';
import { speakEnglish } from '../audio/speech';
import { Button, Card, Input, TierBadge, TierProgressBar, Toggle } from './ui';

interface DictionaryViewProps {
  words: LeapWord[];
  progress: ProgressMap;
  stats: StudyStats;
  settings: UserSettings;
  canInstallPwa: boolean;
  isInstalledPwa: boolean;
  syncKey: string;
  syncStatus: SyncStatus;
  onOpenSyncModal: () => void;
  onPromptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onImportBackup: (progress: ProgressMap, stats: StudyStats, settings: UserSettings) => void;
  onResetAll: () => void;
}

const TIER_FILTERS: Array<{ value: 'all' | MasteryTier; label: string }> = [
  { value: 'all', label: 'すべて' },
  { value: 'weak', label: '苦手' },
  { value: 'vague', label: 'うろ覚え' },
  { value: 'almost', label: 'ほぼ覚えた' },
  { value: 'mastered', label: '覚えた' },
  { value: 'unseen', label: '未学習' },
];

export function DictionaryView({
  words,
  progress,
  stats,
  settings,
  canInstallPwa,
  isInstalledPwa,
  syncKey,
  syncStatus,
  onOpenSyncModal,
  onPromptInstall,
  onUpdateSettings,
  onImportBackup,
  onResetAll,
}: DictionaryViewProps) {
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | MasteryTier>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => summarizeTierCounts(words, progress), [words, progress]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('en-US');
    return words.filter((w) => {
      if (tierFilter !== 'all' && getWordTier(progress[w.id]) !== tierFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(w.id) === q ||
        w.word.toLocaleLowerCase('en-US').includes(q) ||
        w.full.toLocaleLowerCase('ja-JP').includes(q)
      );
    });
  }, [words, progress, query, tierFilter]);

  const handleExport = () => {
    const json = exportBackupJson(progress, stats, settings);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leap-master-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('学習データをJSONファイルとして保存しました。');
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackup(text);
      onImportBackup(parsed.progress, parsed.stats, parsed.settings);
      setStatusMsg(`${Object.keys(parsed.progress).length}語分の学習データを復元しました。`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '復元に失敗しました。');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Analytics & Audio Preferences */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>全体の習得状況</h2>
            <TierProgressBar
              mastered={summary.mastered}
              almost={summary.almost}
              vague={summary.vague}
              weak={summary.weak}
              total={summary.total}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, fontSize: 13 }}>
              <div>覚えた：<strong className="tabular">{summary.mastered}語</strong></div>
              <div>ほぼ覚えた：<strong className="tabular">{summary.almost}語</strong></div>
              <div>うろ覚え：<strong className="tabular">{summary.vague}語</strong></div>
              <div>苦手：<strong className="tabular" style={{ color: 'var(--weak)' }}>{summary.weak}語</strong></div>
              <div>未学習：<strong className="tabular">{summary.unseen}語</strong></div>
              <div>復習待ち：<strong className="tabular">{summary.dueCount}語</strong></div>
            </div>
          </div>
        </Card>

        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>サウンド・アプリ設定</h2>
            <Toggle
              checked={settings.bgmEnabled}
              onChange={(v) => onUpdateSettings({ bgmEnabled: v })}
              label="ゲーム中BGM"
              description="集中しやすいリズムループを再生します"
            />
            <Toggle
              checked={settings.sfxEnabled}
              onChange={(v) => onUpdateSettings({ sfxEnabled: v })}
              label="効果音（正解・コンボ・カウント）"
            />
            <Toggle
              checked={settings.speechEnabled}
              onChange={(v) => onUpdateSettings({ speechEnabled: v })}
              label="正解時の英語発音"
            />
          </div>
        </Card>
      </div>

      {/* Cloud Sync Card */}
      <Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Cloud size={17} color="var(--brand)" />
              <span>スマホ・PC クラウド自動同期</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {syncKey
                ? `連携中（${syncStatus === 'pending' ? '未送信あり' : syncStatus === 'syncing' ? '同期中…' : '同期済み'}）— QRコードや同期コードで別端末と自動統合`
                : '同じ同期コードでスマホとPCの学習進捗・苦手単語・ハイスコアを自動同期できます'}
            </div>
          </div>
          <Button variant={syncKey ? 'secondary' : 'primary'} onClick={onOpenSyncModal}>
            <Cloud size={16} />
            <span>{syncKey ? '同期設定・QRコード' : '同期を設定する'}</span>
          </Button>
        </div>
      </Card>

      {/* PWA Install & Backup */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={17} />
                <span>Chromeアプリとしてインストール・データ管理</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {isInstalledPwa
                  ? 'インストール済み（オフラインでも全2,300語を利用できます）'
                  : 'Chromeのアドレスバー右「インストール」またはメニュー「アプリをインストール / ホーム画面に追加」からオフライン対応アプリとして使えます。'}
              </div>
            </div>

            {canInstallPwa && (
              <Button onClick={() => void onPromptInstall()}>
                <Download size={16} />
                <span>アプリをインストール</span>
              </Button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="secondary" size="sm" onClick={handleExport}>
              <Download size={14} />
              <span>学習データを書き出す (JSON)</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              <span>バックアップから復元</span>
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
            {!confirmReset ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                <Trash2 size={14} />
                <span>学習履歴を初期化</span>
              </Button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    setStatusMsg('すべての学習履歴を初期化しました。');
                  }}
                >
                  本当に初期化する
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  キャンセル
                </Button>
              </div>
            )}
          </div>

          {statusMsg && (
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--brand)' }}>{statusMsg}</div>
          )}
        </div>
      </Card>

      {/* Searchable 2,300-word LEAP Dictionary */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={17}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="番号・英単語・日本語訳で検索（例：1400, agree, 賛成）"
              style={{ paddingLeft: 38 }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TIER_FILTERS.map((f) => (
              <Button
                key={f.value}
                variant="chip"
                active={tierFilter === f.value}
                onClick={() => setTierFilter(f.value)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-muted)' }} className="tabular">
            {filtered.length}語が該当（先頭150語を表示）
          </div>

          <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                一致する単語が見つかりません。
              </div>
            ) : (
              filtered.slice(0, 150).map((w) => {
                const wp = progress[w.id];
                const tier = getWordTier(wp);
                const expanded = expandedId === w.id;
                return (
                  <div
                    key={w.id}
                    className="word-row"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setExpandedId(expanded ? null : w.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`${w.word}を発音`}
                        style={{ width: 30, height: 30, padding: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          speakEnglish(w.word);
                        }}
                      >
                        <Volume2 size={15} />
                      </Button>
                      <span className="tabular" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {w.id}
                      </span>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: 15 }}>{w.word}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>[{w.posLabel}]</span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {expanded ? w.full : w.primary}
                      </div>
                      {expanded && wp && wp.seen > 0 && (
                        <div className="tabular" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                          正答 {wp.correct}回 ・ 誤答 {wp.wrong}回 ・ 記憶スコア {wp.score}/100
                        </div>
                      )}
                    </div>

                    <TierBadge tier={tier} />
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
