import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Check,
  Download,
  Info,
  Keyboard,
  Maximize,
  Minimize,
  Monitor,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type HlsType from 'hls.js';
import type { Media, PlaybackPlan, SubtitleFile, SubtitleInventory } from '../shared/types';
import { api, browserCapabilities, post, progress } from './api';
import {
  WEB_SUBTITLE_PRESETS,
  WEB_SUBTITLE_SIZES,
  loadWebSubtitleStyle,
  saveWebSubtitleStyle,
  type WebSubtitleStyle,
} from './webSubtitleAppearance';

type Playback = {
  plan: PlaybackPlan;
  url: string | null;
  sessionId?: string;
  offset: number;
  resumeAt: number;
  mimeType: string;
};

type Panel = 'audio' | 'subtitles' | 'info' | 'keys' | null;

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function videoQualityLabel(media: Media): string {
  const v = media.streams.find(s => s.type === 'video');
  const res = (v?.height || 0) >= 4000 ? '8K' : (v?.height || 0) >= 2000 ? '4K' : (v?.height || 0) >= 1000 ? '1080p' : `${v?.height || '—'}p`;
  return v?.hdr ? `${res} · ${v.hdr.toUpperCase()}` : res;
}

export function Player({
  media,
  isAdmin,
  onPlayMedia,
  close,
}: {
  media: Media;
  isAdmin: boolean;
  onPlayMedia: (next: Media) => void;
  close: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const sessionRef = useRef<string | undefined>(undefined);
  const positionRef = useRef(media.position);
  const hideTimerRef = useRef<number | undefined>(undefined);

  const [playback, setPlayback] = useState<Playback | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [audioIndex, setAudioIndex] = useState<number | undefined>(undefined);
  const [subtitle, setSubtitle] = useState('off');
  const [attempt, setAttempt] = useState(0);
  const [compatibility, setCompatibility] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [hudVisible, setHudVisible] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(media.position || 0);
  const [duration, setDuration] = useState(media.duration || 0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [nextEpisode, setNextEpisode] = useState<Media | null>(null);
  const [ended, setEnded] = useState(false);
  const [subStyle, setSubStyle] = useState<WebSubtitleStyle>(() => loadWebSubtitleStyle());
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [subFetchState, setSubFetchState] = useState('');
  const [subtitleFiles, setSubtitleFiles] = useState<SubtitleFile[]>(() =>
    media.streams
      .filter(s => s.type === 'subtitle')
      .map(s => ({
        id: `embedded-${s.index}`,
        language: s.language || 'und',
        label: [s.title, s.language, `Track ${s.index}`].filter(Boolean).join(' · '),
        source: 'embedded',
        embeddedIndex: s.index,
        nativeOnly: !['subrip', 'ass', 'ssa', 'webvtt', 'mov_text', 'text'].includes(s.codec),
        url: `/api/media/${media.id}/subtitles/${s.index}`,
      }))
  );

  // Reset per-title state cleanly when switching episodes directly in player
  useEffect(() => {
    positionRef.current = media.position || 0;
    setCurrentTime(media.position || 0);
    setDuration(media.duration || 0);
    setAudioIndex(undefined);
    setSubtitle('off');
    setCompatibility(false);
    setPanel(null);
    setEnded(false);
    setSubFetchState('');
    setNextEpisode(null);
  }, [media.id]);

  // Fetch subtitle inventory & next episode in parallel
  useEffect(() => {
    let active = true;
    void api<SubtitleInventory>(`/api/media/${media.id}/subtitles`)
      .then(data => {
        if (!active) return;
        setSubtitleFiles(data.tracks);
        setProviderConfigured(data.providerConfigured);
      })
      .catch(() => {});
    if (media.series) {
      void api<{ next: Media | null }>(`/api/media/${media.id}/next`)
        .then(data => {
          if (active) setNextEpisode(data.next);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [media.id, media.series]);

  // Negotiate playback path
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    setPlayback(null);
    void (async () => {
      try {
        if (sessionRef.current) {
          await api('/api/playback/' + sessionRef.current, { method: 'DELETE' });
          sessionRef.current = undefined;
        }
        const caps = await browserCapabilities(media);
        const result = await post<Playback>(`/api/media/${media.id}/playback`, {
          capabilities: caps,
          allowCompatibility: compatibility,
          audioIndex,
          startAt: positionRef.current,
        });
        if (!active) {
          if (result.sessionId) void api('/api/playback/' + result.sessionId, { method: 'DELETE' });
          return;
        }
        sessionRef.current = result.sessionId;
        setPlayback(result);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [media.id, audioIndex, attempt, compatibility]);

  // Attach media source & events
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !playback?.url) return;
    let hls: HlsType | undefined;
    let saved = 0;
    let active = true;

    if (playback.mimeType === 'application/x-mpegURL') {
      void import('hls.js').then(({ default: Hls }) => {
        if (!active) return;
        if (Hls.isSupported()) {
          hls = new Hls();
          hls.loadSource(playback.url!);
          hls.attachMedia(v);
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) setError('Compatibility playback failed: ' + data.details);
          });
        } else {
          v.src = playback.url!;
        }
      });
    } else {
      v.src = playback.url;
    }

    const onLoaded = () => {
      if (playback.resumeAt) v.currentTime = playback.resumeAt;
      if (Number.isFinite(v.duration) && v.duration > 0) setDuration(media.duration || v.duration + (playback.offset || 0));
      v.playbackRate = rate;
      void v.play().catch(() => {});
    };
    const onPlay = () => {
      setPlaying(true);
      setEnded(false);
    };
    const onPause = () => {
      setPlaying(false);
      setHudVisible(true);
      positionRef.current = v.currentTime + (playback.offset || 0);
      void progress(media.id, { position: positionRef.current }).catch(() => {});
    };
    const onEnded = () => {
      setPlaying(false);
      setEnded(true);
      setHudVisible(true);
      positionRef.current = media.duration || v.currentTime + (playback.offset || 0);
      void progress(media.id, { position: positionRef.current, completed: true }).catch(() => {});
    };
    const onTime = () => {
      const abs = v.currentTime + (playback.offset || 0);
      positionRef.current = abs;
      setCurrentTime(abs);
      if (Date.now() - saved > 10_000) {
        saved = Date.now();
        void progress(media.id, { position: abs }).catch(() => {});
      }
    };
    const onVolume = () => {
      setMuted(v.muted);
      setVolume(v.volume);
    };
    const onFail = () =>
      setError(
        v.error?.message ||
          'This browser could not decode the original stream. Try the Android app or allow compatibility playback.'
      );

    v.addEventListener('loadedmetadata', onLoaded);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('volumechange', onVolume);
    v.addEventListener('error', onFail);
    return () => {
      active = false;
      positionRef.current = v.currentTime + (playback.offset || 0);
      void progress(media.id, { position: positionRef.current }).catch(() => {});
      v.removeEventListener('loadedmetadata', onLoaded);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('volumechange', onVolume);
      v.removeEventListener('error', onFail);
      v.pause();
      hls?.destroy();
      v.removeAttribute('src');
      v.load();
    };
  }, [playback]);

  useEffect(() => {
    return () => {
      if (sessionRef.current) void api('/api/playback/' + sessionRef.current, { method: 'DELETE' });
    };
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const revealHud = () => {
    setHudVisible(true);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !panel) {
        setHudVisible(false);
      }
    }, 3200);
  };

  useEffect(() => {
    if (!playing || panel) {
      setHudVisible(true);
      window.clearTimeout(hideTimerRef.current);
    } else {
      revealHud();
    }
    return () => window.clearTimeout(hideTimerRef.current);
  }, [playing, panel]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
    revealHud();
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    const max = Number.isFinite(v.duration) ? v.duration : Math.max(0, duration - (playback?.offset || 0));
    v.currentTime = Math.max(0, Math.min(max, v.currentTime + delta));
    setCurrentTime(v.currentTime + (playback?.offset || 0));
    revealHud();
  };

  const seekToRatio = (ratio: number) => {
    const v = videoRef.current;
    if (!v || !playback) return;
    const targetAbs = Math.max(playback.offset || 0, Math.min(duration, ratio * duration));
    const localTarget = Math.max(0, targetAbs - (playback.offset || 0));
    const maxLocal = Number.isFinite(v.duration) ? v.duration : localTarget;
    v.currentTime = Math.min(maxLocal, localTarget);
    setCurrentTime(v.currentTime + (playback.offset || 0));
    revealHud();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    revealHud();
  };

  const toggleFullscreen = () => {
    const root = stageRef.current;
    if (!root) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void root.requestFullscreen().catch(() => {});
    revealHud();
  };

  const cycleRate = () => {
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const next = speeds[(speeds.indexOf(rate) + 1) % speeds.length];
    setRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
    revealHud();
  };

  const usableSubtitles = subtitleFiles.filter(track => !track.nativeOnly);
  const selectedSubtitle = usableSubtitles.find(track => track.id === subtitle);

  const cycleSubtitles = () => {
    if (!usableSubtitles.length) return;
    if (subtitle === 'off') setSubtitle(usableSubtitles[0].id);
    else setSubtitle('off');
    revealHud();
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        if (panel) setPanel(null);
        else close();
        return;
      }
      if (!playback?.url) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        cycleSubtitles();
      } else if (e.key === '?') {
        e.preventDefault();
        setPanel(p => (p === 'keys' ? null : 'keys'));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [panel, playback, subtitle, usableSubtitles.length, duration]);

  function updateSubStyle(patch: Partial<WebSubtitleStyle>) {
    const next = { ...subStyle, ...patch };
    setSubStyle(next);
    saveWebSubtitleStyle(next);
  }

  async function fetchSubtitles() {
    setSubFetchState('Searching SubDL…');
    try {
      await post(`/api/media/${media.id}/subtitles/fetch`, {});
      setSubFetchState('Search started. Reopen tracks in a moment to select the downloaded file.');
      setTimeout(() => {
        void api<SubtitleInventory>(`/api/media/${media.id}/subtitles`)
          .then(data => setSubtitleFiles(data.tracks))
          .catch(() => {});
      }, 3000);
    } catch (e) {
      setSubFetchState((e as Error).message);
    }
  }

  const remaining = Math.max(0, duration - currentTime);
  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const showUpNext = Boolean(nextEpisode && playback?.url && (ended || (duration > 60 && remaining <= 45)));
  const planModeLabel =
    playback?.plan.mode === 'direct'
      ? 'Original Direct Play'
      : playback?.plan.mode === 'audio'
        ? 'Original Video · Converted Audio'
        : playback?.plan.mode === 'remux'
          ? 'Original Streams · Remuxed'
          : playback?.plan.mode === 'transcode'
            ? 'Compatibility Conversion'
            : 'Negotiating stream…';

  return (
    <div
      ref={stageRef}
      className={`m3-player-root ${hudVisible ? 'hud-visible' : 'hud-hidden'}`}
      role="dialog"
      aria-modal="true"
      aria-label={'Playing ' + media.title}
      onMouseMove={revealHud}
    >
      <div className={`m3-player-stage sub-preset-${subStyle.preset} sub-size-${subStyle.size}`}>
        {playback?.url ? (
          <video
            ref={videoRef}
            playsInline
            crossOrigin="use-credentials"
            onClick={togglePlay}
            onDoubleClick={toggleFullscreen}
          >
            {selectedSubtitle && (
              <track
                key={`${subtitle}:${playback.offset}`}
                kind="subtitles"
                src={selectedSubtitle.url + (selectedSubtitle.url.includes('?') ? '&' : '?') + 'offset=' + (playback.offset || 0)}
                label={selectedSubtitle.label}
                default
              />
            )}
          </video>
        ) : (
          <div className="m3-player-fallback">
            {busy ? (
              <>
                <RefreshCw size={34} className="spin" />
                <h2>Preparing original playback…</h2>
                <p>Checking browser decoder support before streaming.</p>
              </>
            ) : (
              <>
                <div className="m3-fallback-icon">
                  <Monitor size={34} />
                </div>
                <h2>This browser needs compatibility playback</h2>
                {playback?.plan.reasons.map((r, i) => (
                  <p key={i}>{r}</p>
                ))}
                {playback?.plan.warnings.map((w, i) => (
                  <div className="m3-banner" key={i}>
                    {w}
                  </div>
                ))}
                <p className="m3-muted">
                  The Android & Android TV apps open more formats untouched. You can also allow compatibility conversion for this browser session.
                </p>
                <div className="m3-btn-row centered">
                  <button
                    className="m3-btn m3-btn-filled"
                    onClick={() => {
                      setCompatibility(true);
                      setAttempt(v => v + 1);
                    }}
                  >
                    Allow compatibility playback
                    <ArrowRight size={17} />
                  </button>
                  <button className="m3-btn m3-btn-tonal" onClick={close}>
                    Back to library
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Top floating M3 Expressive bar */}
      <header className="m3-player-top">
        <button className="m3-btn m3-btn-glass" onClick={close} autoFocus>
          <ArrowLeft size={18} />
          Back
        </button>
        <div className="m3-player-heading">
          {media.series && (
            <span className="m3-player-eyebrow">
              {media.series} · S{String(media.season ?? 0).padStart(2, '0')}E{String(media.episode ?? 0).padStart(2, '0')}
            </span>
          )}
          <strong>{media.title}</strong>
        </div>
        <div className="m3-player-badges">
          <span className="m3-pill-badge accent">{videoQualityLabel(media)}</span>
          <button
            className={`m3-icon-btn glass ${panel === 'info' ? 'is-active' : ''}`}
            aria-label="Playback information"
            onClick={() => setPanel(p => (p === 'info' ? null : 'info'))}
          >
            <Info size={18} />
          </button>
          <button
            className={`m3-icon-btn glass ${panel === 'keys' ? 'is-active' : ''}`}
            aria-label="Keyboard shortcuts"
            onClick={() => setPanel(p => (p === 'keys' ? null : 'keys'))}
          >
            <Keyboard size={18} />
          </button>
        </div>
      </header>

      {error && (
        <div className="m3-player-toast is-error" role="alert">
          {error}
        </div>
      )}

      {/* Up Next Expressive Card */}
      {showUpNext && nextEpisode && (
        <aside className="m3-upnext-card">
          <span className="m3-eyebrow">UP NEXT</span>
          <strong>
            S{String(nextEpisode.season ?? 0).padStart(2, '0')}E{String(nextEpisode.episode ?? 0).padStart(2, '0')} · {nextEpisode.title}
          </strong>
          {nextEpisode.overview && <p>{nextEpisode.overview}</p>}
          <button className="m3-btn m3-btn-filled" onClick={() => onPlayMedia({ ...nextEpisode, position: 0 })}>
            <SkipForward size={17} />
            Play next episode
          </button>
        </aside>
      )}

      {/* Popovers for Audio, Subtitles, Playback Info, Keyboard Shortcuts */}
      {panel && (
        <aside className="m3-player-popover" onClick={e => e.stopPropagation()}>
          {panel === 'audio' && (
            <>
              <h3>Audio track</h3>
              <div className="m3-popover-list">
                <button
                  className={`m3-popover-item ${audioIndex === undefined ? 'is-selected' : ''}`}
                  onClick={() => {
                    setAudioIndex(undefined);
                    setPanel(null);
                  }}
                >
                  <span>Default track</span>
                  {audioIndex === undefined && <Check size={16} />}
                </button>
                {media.streams
                  .filter(s => s.type === 'audio')
                  .map(s => (
                    <button
                      key={s.index}
                      className={`m3-popover-item ${audioIndex === s.index ? 'is-selected' : ''}`}
                      onClick={() => {
                        setAudioIndex(s.index);
                        setPanel(null);
                      }}
                    >
                      <span>
                        {(s.language || 'und').toUpperCase()} · {s.codec.toUpperCase()} · {s.channels}ch {s.title || ''}
                      </span>
                      {audioIndex === s.index && <Check size={16} />}
                    </button>
                  ))}
              </div>
            </>
          )}

          {panel === 'subtitles' && (
            <>
              <h3>Subtitles</h3>
              <div className="m3-popover-list">
                <button
                  className={`m3-popover-item ${subtitle === 'off' ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSubtitle('off');
                    setPanel(null);
                  }}
                >
                  <span>Off</span>
                  {subtitle === 'off' && <Check size={16} />}
                </button>
                {usableSubtitles.map(track => (
                  <button
                    key={track.id}
                    className={`m3-popover-item ${subtitle === track.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSubtitle(track.id);
                      setPanel(null);
                    }}
                  >
                    <span>{track.label}</span>
                    {subtitle === track.id && <Check size={16} />}
                  </button>
                ))}
                {usableSubtitles.length === 0 && <p className="m3-muted">No text subtitle tracks available for browser playback.</p>}
              </div>

              <div className="m3-popover-divider" />
              <div className="m3-pref-group">
                <span className="m3-pref-label">Appearance</span>
                <div className="m3-chip-row">
                  {WEB_SUBTITLE_PRESETS.map(p => (
                    <button
                      key={p.id}
                      className={`m3-chip small ${subStyle.preset === p.id ? 'is-selected' : ''}`}
                      onClick={() => updateSubStyle({ preset: p.id })}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="m3-chip-row">
                  {WEB_SUBTITLE_SIZES.map(s => (
                    <button
                      key={s.id}
                      className={`m3-chip small ${subStyle.size === s.id ? 'is-selected' : ''}`}
                      onClick={() => updateSubStyle({ size: s.id })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {isAdmin && providerConfigured && (
                <div className="m3-popover-footer">
                  <button className="m3-btn m3-btn-tonal small" onClick={() => void fetchSubtitles()}>
                    <Download size={15} />
                    Find English subtitles
                  </button>
                  {subFetchState && <small className="m3-muted">{subFetchState}</small>}
                </div>
              )}
            </>
          )}

          {panel === 'info' && (
            <>
              <h3>Playback stream</h3>
              <div className="m3-info-pill">
                <ShieldCheck size={16} />
                <strong>{planModeLabel}</strong>
              </div>
              <p className="m3-muted">
                {playback?.plan.videoPreserved ? 'Original video stream preserved untouched.' : 'Browser compatibility conversion active.'}{' '}
                Source bitrate: {(media.bitrate / 1e6).toFixed(1)} Mb/s · {media.container.toUpperCase()}.
              </p>
              {playback?.plan.warnings.map((w, i) => (
                <div className="m3-banner" key={i}>
                  {w}
                </div>
              ))}
              {playback?.sessionId && (
                <p className="m3-muted">Compatibility segments prepare in the background; seeking stays within prepared segments.</p>
              )}
            </>
          )}

          {panel === 'keys' && (
            <>
              <h3>Keyboard shortcuts</h3>
              <div className="m3-key-grid">
                <div><kbd>Space</kbd> / <kbd>K</kbd><span>Play / Pause</span></div>
                <div><kbd>←</kbd> / <kbd>→</kbd><span>Seek ±10s</span></div>
                <div><kbd>J</kbd> / <kbd>L</kbd><span>Seek ±10s</span></div>
                <div><kbd>F</kbd><span>Fullscreen</span></div>
                <div><kbd>M</kbd><span>Mute</span></div>
                <div><kbd>C</kbd><span>Toggle captions</span></div>
                <div><kbd>Esc</kbd><span>Close panel / Exit</span></div>
              </div>
            </>
          )}
        </aside>
      )}

      {/* Bottom M3 Expressive floating cinema control dock */}
      {playback?.url && (
        <footer className="m3-player-dock">
          <div className="m3-scrubber-row">
            <span className="m3-time">{formatClock(currentTime)}</span>
            <div
              className="m3-scrubber"
              role="slider"
              aria-label="Playback position"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              onClick={e => {
                const rect = e.currentTarget.getBoundingClientRect();
                seekToRatio((e.clientX - rect.left) / rect.width);
              }}
            >
              <div className="m3-scrubber-track">
                <div className="m3-scrubber-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="m3-scrubber-thumb" style={{ left: `${progressPct}%` }} />
            </div>
            <span className="m3-time">-{formatClock(remaining)}</span>
          </div>

          <div className="m3-dock-actions">
            <div className="m3-dock-group">
              <button className="m3-btn m3-btn-filled play-pill" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <Pause size={20} /> : <Play size={20} />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button className="m3-icon-btn glass" onClick={() => seekBy(-10)} aria-label="Rewind 10 seconds">
                <RotateCcw size={18} />
              </button>
              <button className="m3-icon-btn glass" onClick={() => seekBy(10)} aria-label="Forward 10 seconds">
                <RotateCw size={18} />
              </button>
              <div className="m3-volume-wrap">
                <button className="m3-icon-btn glass" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
                  {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label="Volume"
                  onChange={e => {
                    const next = Number(e.target.value);
                    if (videoRef.current) {
                      videoRef.current.muted = next === 0;
                      videoRef.current.volume = next;
                    }
                  }}
                />
              </div>
            </div>

            <div className="m3-dock-status">
              <span className="live-dot" />
              <span>{planModeLabel}</span>
            </div>

            <div className="m3-dock-group">
              {nextEpisode && (
                <button
                  className="m3-btn m3-btn-tonal small"
                  onClick={() => onPlayMedia({ ...nextEpisode, position: 0 })}
                  title={`Next: ${nextEpisode.title}`}
                >
                  <SkipForward size={16} />
                  <span>Next</span>
                </button>
              )}
              <button className="m3-btn m3-btn-glass small" onClick={cycleRate} aria-label="Playback speed">
                {rate}×
              </button>
              <button
                className={`m3-btn m3-btn-glass small ${panel === 'audio' ? 'is-active' : ''}`}
                onClick={() => setPanel(p => (p === 'audio' ? null : 'audio'))}
              >
                <Music2 size={16} />
                <span>Audio</span>
              </button>
              <button
                className={`m3-btn m3-btn-glass small ${panel === 'subtitles' || subtitle !== 'off' ? 'is-active' : ''}`}
                onClick={() => setPanel(p => (p === 'subtitles' ? null : 'subtitles'))}
              >
                <Captions size={16} />
                <span>Subtitles</span>
              </button>
              <button className="m3-icon-btn glass" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
                {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
