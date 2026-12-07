import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Captions,
  Check,
  Film,
  HardDrive,
  LibraryBig,
  Monitor,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tv,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { Library, User } from '../shared/types';
import { api, post } from './api';
import { SubtitleSettings } from './SubtitleSettings';
import {
  WEB_SUBTITLE_PRESETS,
  WEB_SUBTITLE_SIZES,
  loadWebSubtitleStyle,
  saveWebSubtitleStyle,
  type WebSubtitleStyle,
} from './webSubtitleAppearance';

export type ServerStatus = {
  hostname: string;
  cpu: string;
  cores: number;
  load: number;
  memory: { total: number; free: number };
  mediaCount: number;
  videoTranscodeEnabled: boolean;
  scan: { running: boolean; scanned: number; added: number; errors: string[] };
  conversions: { id: string; mode: string; done: boolean; error: boolean }[];
};

type SettingsTab = 'libraries' | 'subtitles' | 'devices' | 'access';

export function Settings({
  user,
  status,
  libraries,
  refresh,
}: {
  user: User;
  status: ServerStatus | null;
  libraries: Library[];
  refresh: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>('libraries');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [network, setNetwork] = useState('');
  const [busy, setBusy] = useState(false);
  const [subStyle, setSubStyle] = useState<WebSubtitleStyle>(() => loadWebSubtitleStyle());

  function updateSubStyle(patch: Partial<WebSubtitleStyle>) {
    const next = { ...subStyle, ...patch };
    setSubStyle(next);
    saveWebSubtitleStyle(next);
  }

  async function action(work: () => Promise<unknown>, successMessage: string) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await work();
      setMessage(successMessage);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const freeMemGb = ((status?.memory.free || 0) / 1024 ** 3).toFixed(1);
  const totalMemGb = ((status?.memory.total || 0) / 1024 ** 3).toFixed(0);
  const activeConversions = status?.conversions.filter(c => !c.done).length || 0;

  return (
    <div className="m3-settings">
      <header className="m3-page-head">
        <div>
          <span className="m3-eyebrow">SETTINGS & SERVER</span>
          <h1 className="m3-display-sm">Make it yours.</h1>
          <p className="m3-lead">Manage libraries, subtitles, connected devices, and playback preferences.</p>
        </div>
        <div className="m3-status-pill is-live">
          <span className="live-dot" />
          {status?.hostname || 'Connecting…'}
        </div>
      </header>

      <div className="m3-segmented" role="tablist" aria-label="Settings sections">
        {(
          [
            ['libraries', HardDrive, 'Server & Libraries'],
            ['subtitles', Captions, 'Subtitles'],
            ['devices', Smartphone, 'Devices & Pairing'],
            ['access', Users, 'Access & Network'],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`m3-seg-btn ${tab === id ? 'is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="m3-banner is-error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="m3-banner is-success" role="status">
          <Check size={17} />
          <span>{message}</span>
        </div>
      )}

      {tab === 'libraries' && (
        <div className="m3-settings-stack">
          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <Radio size={20} />
                  Your server
                </h2>
                <p className="m3-card-sub">
                  {status?.hostname || 'Connecting…'} · {status?.cpu || 'Inspecting hardware'}
                </p>
              </div>
              <span className="m3-status-pill is-live">
                <span className="live-dot" />
                {status?.scan.running ? `Scanning · ${status.scan.scanned}` : 'Online'}
              </span>
            </div>

            <div className="m3-metric-grid">
              <div className="m3-metric">
                <span>Collection</span>
                <strong>
                  {status?.mediaCount || 0}
                  <small>files</small>
                </strong>
              </div>
              <div className="m3-metric">
                <span>Available RAM</span>
                <strong>
                  {freeMemGb}
                  <small>/ {totalMemGb} GB</small>
                </strong>
              </div>
              <div className="m3-metric">
                <span>Active conversions</span>
                <strong>
                  {activeConversions}
                  <small>streams</small>
                </strong>
              </div>
            </div>

            <p className="m3-muted">
              Original playback uses your device’s decoder directly.{' '}
              {status?.videoTranscodeEnabled
                ? 'Optional video conversion is enabled.'
                : 'Video conversion is disabled to preserve original picture quality and keep the server responsive.'}
            </p>
          </section>

          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <LibraryBig size={20} />
                  Libraries
                </h2>
                <p className="m3-card-sub">Media stays untouched in its existing folders. Automatic scans run every 30 minutes.</p>
              </div>
              {user.admin && (
                <button
                  className="m3-btn m3-btn-tonal"
                  disabled={busy || status?.scan.running}
                  onClick={() => void action(() => post('/api/scan'), 'Library scan started.')}
                >
                  <RefreshCw size={16} className={status?.scan.running ? 'spin' : ''} />
                  {status?.scan.running ? `Scanning · ${status.scan.scanned}` : 'Scan now'}
                </button>
              )}
            </div>

            <div className="m3-list">
              {libraries.length === 0 ? (
                <p className="m3-muted">No libraries added yet. Add a movies or TV folder below to start scanning.</p>
              ) : (
                libraries.map(l => (
                  <div className="m3-list-row" key={l.id}>
                    <div className="m3-list-icon">{l.kind === 'shows' ? <Tv size={20} /> : <Film size={20} />}</div>
                    <div className="m3-list-copy">
                      <strong>{l.name}</strong>
                      {user.admin && <code>{l.path}</code>}
                    </div>
                    <span className="m3-badge">{l.count} files</span>
                    {user.admin && (
                      <button
                        className="m3-icon-btn"
                        aria-label={'Remove library ' + l.name}
                        onClick={() => {
                          if (confirm('Remove this library from Kathrine? Your media files stay in place.')) {
                            void action(() => api('/api/libraries/' + l.id, { method: 'DELETE' }), 'Library removed.');
                          }
                        }}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {user.admin && (
              <form
                className="m3-inline-form"
                onSubmit={e => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  const body = Object.fromEntries(new FormData(f));
                  void action(
                    () => post('/api/libraries', body).then(() => f.reset()),
                    'Library added. Scanning your files…'
                  );
                }}
              >
                <label className="m3-field">
                  <span>Name</span>
                  <input name="name" placeholder="Movies" required />
                </label>
                <label className="m3-field grow">
                  <span>Folder on server</span>
                  <input name="path" placeholder="/home/nosa/jellyfin/movies" required />
                </label>
                <label className="m3-field">
                  <span>Type</span>
                  <select name="kind">
                    <option value="movies">Movies</option>
                    <option value="shows">TV shows</option>
                    <option value="mixed">Mixed</option>
                  </select>
                </label>
                <button className="m3-btn m3-btn-filled" disabled={busy}>
                  <Plus size={17} />
                  Add library
                </button>
              </form>
            )}

            {user.admin && !!status?.scan.errors.length && (
              <div className="m3-banner is-error">
                {status.scan.errors.slice(0, 5).map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            )}
          </section>

          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <Film size={20} />
                  Artwork & metadata
                </h2>
                <p className="m3-card-sub">Local NFO files and sidecar artwork always come first; missing details are cached automatically.</p>
              </div>
            </div>
            <p className="m3-credit">
              Metadata sources:{' '}
              <a href="https://www.tvmaze.com/api" target="_blank" rel="noreferrer">
                TVmaze (CC BY-SA)
              </a>{' '}
              ·{' '}
              <a href="https://www.stremio.com/" target="_blank" rel="noreferrer">
                Cinemeta
              </a>
            </p>
          </section>
        </div>
      )}

      {tab === 'subtitles' && (
        <div className="m3-settings-stack">
          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <Captions size={20} />
                  Browser subtitle appearance
                </h2>
                <p className="m3-card-sub">Matches your cinematic presets on Android. Saved locally in this browser.</p>
              </div>
            </div>

            <div className={`m3-sub-preview preset-${subStyle.preset} size-${subStyle.size}`}>
              <span className="m3-sub-preview-label">LIVE PREVIEW</span>
              <div className="m3-sub-sample">
                One more episode?
                <br />
                I was hoping you’d say that.
              </div>
            </div>

            <div className="m3-pref-group">
              <span className="m3-pref-label">Preset</span>
              <div className="m3-chip-row">
                {WEB_SUBTITLE_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={`m3-chip ${subStyle.preset === p.id ? 'is-selected' : ''}`}
                    onClick={() => updateSubStyle({ preset: p.id })}
                  >
                    {subStyle.preset === p.id && <Check size={14} />}
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="m3-pref-group">
              <span className="m3-pref-label">Text size</span>
              <div className="m3-chip-row">
                {WEB_SUBTITLE_SIZES.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className={`m3-chip ${subStyle.size === s.id ? 'is-selected' : ''}`}
                    onClick={() => updateSubStyle({ size: s.id })}
                  >
                    {subStyle.size === s.id && <Check size={14} />}
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {user.admin && <SubtitleSettings />}
        </div>
      )}

      {tab === 'devices' && (
        <div className="m3-settings-stack">
          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <Monitor size={20} />
                  Android & Android TV apps
                </h2>
                <p className="m3-card-sub">Bring original-quality playback to your phone and living room.</p>
              </div>
            </div>

            <div className="m3-download-grid">
              <a className="m3-download-card" href="/downloads/kathrine-phone.apk">
                <div className="m3-list-icon">
                  <Smartphone size={22} />
                </div>
                <div className="m3-list-copy">
                  <strong>Kathrine for Android</strong>
                  <small>Direct play · Touch controls · PiP</small>
                </div>
                <ArrowDownToLine size={18} />
              </a>
              <a className="m3-download-card" href="/downloads/kathrine-tv.apk">
                <div className="m3-list-icon">
                  <Tv size={22} />
                </div>
                <div className="m3-list-copy">
                  <strong>Kathrine for Android TV</strong>
                  <small>Direct play · D-pad remote focus</small>
                </div>
                <ArrowDownToLine size={18} />
              </a>
            </div>

            <form
              className="m3-inline-form"
              onSubmit={e => {
                e.preventDefault();
                const f = e.currentTarget;
                void action(
                  () => post('/api/pairing/approve', Object.fromEntries(new FormData(f))).then(() => f.reset()),
                  'Device paired. It will sign in within a few seconds.'
                );
              }}
            >
              <label className="m3-field grow">
                <span>Pair a TV or phone</span>
                <input name="code" placeholder="Enter the 10-character pairing code" required maxLength={14} />
              </label>
              <button className="m3-btn m3-btn-filled" disabled={busy}>
                <ShieldCheck size={17} />
                Approve device
              </button>
            </form>

            <p className="m3-muted">
              Away from home, connect your device to your Tailscale network and sign in using your server’s Tailscale HTTPS address.
            </p>
          </section>
        </div>
      )}

      {tab === 'access' && (
        <div className="m3-settings-stack">
          <section className="m3-card">
            <div className="m3-card-head">
              <div>
                <h2 className="m3-card-title">
                  <Wifi size={20} />
                  Connection check
                </h2>
                <p className="m3-card-sub">Measure an 8 MB transfer directly from this server to your browser.</p>
              </div>
              <button
                className="m3-btn m3-btn-tonal"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setNetwork('Measuring…');
                  try {
                    const start = performance.now();
                    const response = await fetch('/api/network-test');
                    if (!response.ok) throw new Error('Connection test failed.');
                    const bytes = (await response.arrayBuffer()).byteLength;
                    const mbps = ((bytes * 8) / ((performance.now() - start) / 1000) / 1e6).toFixed(1);
                    setNetwork(`${mbps} Mb/s measured · keep headroom above your file’s source bitrate.`);
                  } catch (e) {
                    setNetwork((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Test connection
                <ArrowRight size={16} />
              </button>
            </div>
            {network && <div className="m3-banner is-success">{network}</div>}
          </section>

          {user.admin && (
            <section className="m3-card">
              <div className="m3-card-head">
                <div>
                  <h2 className="m3-card-title">
                    <ShieldCheck size={20} />
                    Share your cinema
                  </h2>
                  <p className="m3-card-sub">Create a viewer account with its own private watch history and favorites.</p>
                </div>
              </div>
              <form
                className="m3-inline-form"
                onSubmit={e => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  void action(
                    () => post('/api/users', Object.fromEntries(new FormData(f))).then(() => f.reset()),
                    'Viewer account created.'
                  );
                }}
              >
                <label className="m3-field grow">
                  <span>Username</span>
                  <input name="username" required autoComplete="off" />
                </label>
                <label className="m3-field grow">
                  <span>Password (12+ chars)</span>
                  <input name="password" type="password" minLength={12} required autoComplete="new-password" />
                </label>
                <button className="m3-btn m3-btn-filled" disabled={busy}>
                  <Plus size={17} />
                  Create viewer
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
