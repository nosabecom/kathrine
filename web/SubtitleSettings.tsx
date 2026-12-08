import { useEffect, useState } from 'react';
import { CheckCircle2, Captions, Download, RefreshCw, SearchCheck } from 'lucide-react';
import { api, post } from './api';

type Status = {
  configured: boolean;
  automatic: boolean;
  running: boolean;
  checked: number;
  downloaded: number;
  unmatched: number;
  errors: number;
  lastError: string;
  cooldownUntil: number;
};

type Audit = {
  total: number;
  missingEnglish: number;
  browserNeedsText: number;
  accuracyVerified: false;
  items: {
    id: string;
    title: string;
    series?: string;
    season?: number;
    episode?: number;
    needsEnglish: boolean;
    browserNeedsText: boolean;
    downloaded: boolean;
    error?: string;
  }[];
};

export function SubtitleSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => setStatus(await api<Status>('/api/subtitles/status'));

  useEffect(() => {
    let active = true;
    const update = async () => {
      try {
        const s = await api<Status>('/api/subtitles/status');
        if (active) setStatus(s);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    };
    void update();
    const timer = setInterval(() => void update(), 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const runAction = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const attentionItems = audit?.items.filter(item => item.needsEnglish || item.browserNeedsText || item.error) || [];

  return (
    <section className="m3-card">
      <div className="m3-card-head">
        <div>
          <h2 className="m3-card-title">
            <Captions size={20} />
            English Subtitles
          </h2>
          <p className="m3-card-sub">
            Release-matched subtitles stored separately from your original video files.
          </p>
        </div>
        <span className={`m3-status-pill ${status?.configured ? 'is-live' : ''}`}>
          <span className="live-dot" />
          {status?.configured ? (status.automatic ? 'Auto-sourcing on' : 'SubDL ready') : 'Not configured'}
        </span>
      </div>

      {!status?.configured && (
        <div className="m3-banner">
          Add <code>KATHRINE_SUBDL_API_KEY</code> to your server environment to enable automatic English subtitle sourcing.
        </div>
      )}

      <p className="m3-muted">
        Original embedded tracks always stay available. Release matches improve coverage without guaranteeing every line or timing.
      </p>

      <div className="m3-btn-row">
        <button
          className="m3-btn m3-btn-tonal"
          disabled={busy}
          onClick={() => void runAction(async () => setAudit(await api<Audit>('/api/subtitles/audit')))}
        >
          <SearchCheck size={17} />
          Audit library subtitles
        </button>
        <button
          className="m3-btn m3-btn-filled"
          disabled={busy || !status?.configured || status.running}
          onClick={() => void runAction(() => post('/api/subtitles/run'))}
        >
          {status?.running ? <RefreshCw size={17} className="spin" /> : <Download size={17} />}
          {status?.running ? 'Searching SubDL…' : 'Find English subtitles'}
        </button>
      </div>

      {status && status.checked > 0 && (
        <div className="m3-metric-grid compact">
          <div className="m3-metric">
            <span>Checked</span>
            <strong>{status.checked}</strong>
          </div>
          <div className="m3-metric">
            <span>Downloaded</span>
            <strong>{status.downloaded}</strong>
          </div>
          <div className="m3-metric">
            <span>Unmatched</span>
            <strong>{status.unmatched}</strong>
          </div>
          <div className="m3-metric">
            <span>Errors</span>
            <strong>{status.errors}</strong>
          </div>
        </div>
      )}

      {!!status?.cooldownUntil && status.cooldownUntil > Date.now() && (
        <div className="m3-banner">
          Provider cooldown active until {new Date(status.cooldownUntil).toLocaleString()}.
        </div>
      )}

      {(error || status?.lastError) && (
        <div className="m3-banner is-error" role="alert">
          {error || status?.lastError}
        </div>
      )}

      {audit && (
        <div className="m3-audit-box">
          <div className="m3-chip-row">
            <span className="m3-badge">{audit.total} checked</span>
            <span className="m3-badge">{audit.missingEnglish} missing English</span>
            <span className="m3-badge">{audit.browserNeedsText} image-only in browser</span>
          </div>
          <p className="m3-muted">
            Checks track coverage and file access. Dialogue accuracy and synchronization are not automatically verified.
          </p>
          {attentionItems.length === 0 ? (
            <div className="m3-success-row">
              <CheckCircle2 size={18} /> Every audited title has text English subtitles ready.
            </div>
          ) : (
            <details className="m3-details" open>
              <summary>Titles needing attention ({attentionItems.length})</summary>
              <div className="m3-list">
                {attentionItems.map(item => (
                  <div className="m3-list-row" key={item.id}>
                    <div className="m3-list-copy">
                      <strong>
                        {item.series ? `${item.series} S${item.season ?? '?'}E${item.episode ?? '?'} · ` : ''}
                        {item.title}
                      </strong>
                      <small>
                        {item.error || (item.needsEnglish ? 'No English subtitles found' : 'English available only as image tracks')}
                      </small>
                    </div>
                    {status?.configured && (
                      <button
                        className="m3-btn m3-btn-outlined small"
                        disabled={busy || status.running}
                        onClick={() => void runAction(() => post(`/api/media/${item.id}/subtitles/fetch`))}
                      >
                        Find English
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
