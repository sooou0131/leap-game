import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Cloud, CloudOff, Copy, Link2, RefreshCw, Smartphone, X } from 'lucide-react';
import type { SyncStatus } from '../types/leap';
import { buildPairUrl, isValidSyncCode, normalizeSyncCode } from '../core/syncClient';
import { Button, Input } from './ui';

interface SyncModalProps {
  isOpen: boolean;
  syncKey: string;
  syncStatus: SyncStatus;
  lastSyncedAt: number;
  syncError: string | null;
  onClose: () => void;
  onStartNewSync: () => Promise<void>;
  onConnectCode: (code: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onDisconnect: () => void;
}

export function SyncModal({
  isOpen,
  syncKey,
  syncStatus,
  lastSyncedAt,
  syncError,
  onClose,
  onStartNewSync,
  onConnectCode,
  onSyncNow,
  onDisconnect,
}: SyncModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const pairUrl = useMemo(() => (syncKey ? buildPairUrl(syncKey) : ''), [syncKey]);

  useEffect(() => {
    if (!isOpen || !pairUrl) {
      setQrSvg('');
      return;
    }
    let active = true;
    QRCode.toString(pairUrl, {
      type: 'svg',
      margin: 2,
      width: 180,
      color: { dark: '#14221b', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, pairUrl]);

  if (!isOpen) return null;

  const formattedLastSync = lastSyncedAt
    ? new Intl.DateTimeFormat('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastSyncedAt))
    : '未同期';

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setLocalError('クリップボードへのコピーに失敗しました。');
    }
  };

  const handleConnect = async () => {
    setLocalError(null);
    const normalized = normalizeSyncCode(codeInput);
    if (!isValidSyncCode(normalized)) {
      setLocalError('8文字以上の正しい同期コードを入力してください。');
      return;
    }
    try {
      await onConnectCode(normalized);
      setCodeInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '連携に失敗しました。');
    }
  };

  const busy = syncStatus === 'syncing';
  const displayedError = localError ?? syncError;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="スマホ・PC データ同期"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={18} color="var(--brand)" />
            <div style={{ fontWeight: 700, fontSize: 16 }}>スマホ・PC クラウド自動同期</div>
          </div>
          <Button variant="ghost" size="sm" aria-label="閉じる" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!syncKey ? (
            <>
              <div
                style={{
                  background: 'var(--brand-tint)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--brand)' }}>
                  1. この端末から新しく同期を始める
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                  アカウント登録なしで同期コードを発行します。発行されたQRコードをスマホで読み取るか、コードを入力するだけで両方の学習履歴が自動で統合されます。
                </p>
                <Button size="lg" disabled={busy} onClick={() => void onStartNewSync()} style={{ width: '100%' }}>
                  <Smartphone size={17} />
                  <span>{busy ? '発行中…' : '同期コードを発行して開始'}</span>
                </Button>
              </div>

              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  2. すでに別端末でコードを発行済みの場合
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  別の端末に表示されている同期コード（例：LEAP-XXXX-XXXX-XXXX）を入力してください。現在の端末の記録も消さずにマージします。
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="同期コードを入力 (LEAP-…)"
                    aria-label="同期コード"
                    style={{ flex: '1 1 180px', minWidth: 0 }}
                  />
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={busy || !codeInput.trim()}
                    onClick={() => void handleConnect()}
                  >
                    連携
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>同期ステータス</div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {syncStatus === 'syncing'
                      ? '同期中…'
                      : syncStatus === 'pending'
                        ? '未送信の変更あり（オンライン時に自動送信）'
                        : syncStatus === 'error'
                          ? '前回の同期に失敗（自動再試行します）'
                          : '自動同期オン（スマホ・PC共通）'}
                  </div>
                </div>
                <div className="tabular" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  最終同期：{formattedLastSync}
                </div>
              </div>

              {/* QR Code & Sync Code */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'center',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  スマホのカメラで読み取るだけで連携できます
                </div>
                {qrSvg && (
                  <div
                    style={{
                      padding: 8,
                      background: '#ffffff',
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      lineHeight: 0,
                    }}
                    // QRCode SVG generated locally from syncKey
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                )}
                <div
                  className="tabular"
                  style={{
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 16,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    padding: '8px 12px',
                    background: 'var(--surface-subtle)',
                    borderRadius: 8,
                    width: '100%',
                  }}
                >
                  {syncKey}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: '100%', justifyContent: 'center' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void copyText(syncKey, 'code')}
                  >
                    {copiedType === 'code' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedType === 'code' ? 'コピーしました' : 'コードをコピー'}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void copyText(pairUrl, 'link')}
                  >
                    {copiedType === 'link' ? <Check size={14} /> : <Link2 size={14} />}
                    <span>{copiedType === 'link' ? 'リンクをコピーしました' : '連携リンクをコピー'}</span>
                  </Button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <Button variant="primary" size="md" disabled={busy} onClick={() => void onSyncNow()}>
                  <RefreshCw size={15} />
                  <span>{busy ? '同期中…' : '今すぐ同期'}</span>
                </Button>

                {!confirmDisconnect ? (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(true)}>
                    <CloudOff size={15} />
                    <span>同期を解除</span>
                  </Button>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setConfirmDisconnect(false);
                        onDisconnect();
                      }}
                    >
                      この端末の同期を解除
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>
                      戻る
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}

          {displayedError && (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'var(--weak-bg)',
                color: 'var(--weak)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {displayedError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
