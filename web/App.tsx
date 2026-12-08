import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronRight,
  Clock3,
  Download,
  Film,
  Heart,
  Home,
  Info,
  LibraryBig,
  LogOut,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogQuality,
  CatalogResponse,
  CatalogSort,
  Library,
  Media,
  SeriesDetail,
  SeriesSummary,
  User,
} from '../shared/types';
import { api, post, progress } from './api';
import { Player } from './Player';
import { Settings, type ServerStatus } from './Settings';

const duration = (n: number) => `${Math.floor(n / 3600) ? Math.floor(n / 3600) + 'h ' : ''}${Math.max(1, Math.floor((n % 3600) / 60))}m`;
const imageUrl = (id: string, kind = 'poster', version?: string) =>
  `/api/media/${id}/image?kind=${kind}${version ? '&v=' + encodeURIComponent(version) : ''}`;
const fileSize = (n: number) => `${(n / 1024 ** 3).toFixed(1)} GB`;

function qualityLabel(m: Media): string {
  const v = m.streams.find(s => s.type === 'video');
  return (v?.height || 0) >= 4000 ? '8K' : (v?.height || 0) >= 2000 ? '4K' : (v?.height || 0) >= 1000 ? '1080p' : `${v?.height || '—'}p`;
}

function seriesQualityLabel(s: SeriesSummary): string | null {
  if ((s.maxHeight || 0) >= 4000) return '8K';
  if ((s.maxHeight || 0) >= 2000) return '4K';
  return null;
}

function hdrLabel(m: Media): string | undefined {
  return m.streams.find(s => s.type === 'video')?.hdr?.toUpperCase();
}

function episodeMeta(m: Media): string {
  return m.episode !== undefined ? `S${String(m.season ?? 0).padStart(2, '0')} · E${String(m.episode).padStart(2, '0')}` : String(m.year || 'Film');
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="m3-banner is-error" role="alert">
      {children}
    </div>
  );
}

function Mark() {
  return (
    <div className="m3-wordmark">
      <img src="/mark.svg" alt="" />
      <div>
        <strong>kathrine</strong>
        <span>PERSONAL CINEMA</span>
      </div>
    </div>
  );
}

type RouteState =
  | { kind: 'page'; page: string }
  | { kind: 'series'; id: string }
  | { kind: 'title'; id: string };

function parseHash(): RouteState {
  const raw = (window.location.hash || '#/').replace(/^#\/?/, '');
  if (!raw || raw === 'home') return { kind: 'page', page: 'home' };
  if (raw.startsWith('series/')) return { kind: 'series', id: decodeURIComponent(raw.slice(7)) };
  if (raw.startsWith('title/')) return { kind: 'title', id: decodeURIComponent(raw.slice(6)) };
  if (raw.startsWith('library/')) return { kind: 'page', page: 'library:' + decodeURIComponent(raw.slice(8)) };
  if (['movies', 'shows', 'continue', 'favorites', 'settings'].includes(raw)) return { kind: 'page', page: raw };
  return { kind: 'page', page: 'home' };
}

function routeToHash(route: RouteState): string {
  if (route.kind === 'series') return '#/series/' + encodeURIComponent(route.id);
  if (route.kind === 'title') return '#/title/' + encodeURIComponent(route.id);
  if (route.page === 'home') return '#/';
  if (route.page.startsWith('library:')) return '#/library/' + encodeURIComponent(route.page.slice(8));
  return '#/' + route.page;
}

function Login({ setup, onLogin }: { setup: boolean; onLogin: (u: User) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await post(setup ? '/api/auth/setup' : '/api/auth/login', Object.fromEntries(form));
      onLogin(result.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="m3-login">
      <div className="m3-login-canvas">
        <div className="m3-blob one" />
        <div className="m3-blob two" />
        <div className="m3-blob three" />
        <Mark />
        <div className="m3-login-hero">
          <span className="m3-pill-badge accent">
            <Sparkles size={13} /> ORIGINAL QUALITY STREAMING
          </span>
          <h1>
            Your cinema.
            <br />
            Expressively yours.
          </h1>
          <p>
            Every film and series in your collection, streamed directly in its original video and audio quality—at home and everywhere over Tailscale.
          </p>
        </div>
        <div className="m3-login-footnote">
          <ShieldCheck size={16} />
          <span>Private server · Zero tracking · Full control</span>
        </div>
      </div>

      <div className="m3-login-pane">
        <div className="m3-login-card">
          <span className="m3-eyebrow">{setup ? 'FIRST-TIME SETUP' : 'WELCOME BACK'}</span>
          <h2>{setup ? 'Create your cinema' : 'Sign in to Kathrine'}</h2>
          <p className="m3-muted">
            {setup ? 'Use the private bootstrap code from your server data folder to create the owner account.' : 'Pick up right where you left off.'}
          </p>

          <form onSubmit={submit} className="m3-auth-form">
            {setup && (
              <label className="m3-field">
                <span>Server setup code</span>
                <input name="code" required autoComplete="off" placeholder="From .data/bootstrap-code" />
              </label>
            )}
            <label className="m3-field">
              <span>Username</span>
              <input name="username" autoComplete="username" required maxLength={64} placeholder="Your username" />
            </label>
            <label className="m3-field">
              <span>Password</span>
              <input
                name="password"
                type="password"
                autoComplete={setup ? 'new-password' : 'current-password'}
                minLength={setup ? 12 : 1}
                required
                placeholder={setup ? 'At least 12 characters' : 'Your password'}
              />
            </label>
            {error && <Notice>{error}</Notice>}
            <button className="m3-btn m3-btn-filled full" disabled={busy}>
              <span>{busy ? 'Connecting…' : setup ? 'Create owner account' : 'Sign in'}</span>
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [setup, setSetup] = useState(false);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState('');

  const [route, setRoute] = useState<RouteState>(() => parseHash());
  const [lastPage, setLastPage] = useState('home');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<CatalogSort>('recent');
  const [genre, setGenre] = useState('');
  const [unwatched, setUnwatched] = useState(false);
  const [qualityFilter, setQualityFilter] = useState<CatalogQuality | ''>('');

  const [libraries, setLibraries] = useState<Library[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [availableGenres, setAvailableGenres] = useState<string[]>([]);
  const [continuing, setContinuing] = useState<Media[]>([]);
  const [recentlyAdded, setRecentlyAdded] = useState<CatalogItem[]>([]);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState<Media | null>(null);
  const [revision, setRevision] = useState(0);
  const [spotlightIndex, setSpotlightIndex] = useState(0);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const navigate = useCallback((next: RouteState) => {
    const hash = routeToHash(next);
    if (window.location.hash !== hash) window.location.hash = hash;
    setRoute(next);
    if (next.kind === 'page') setLastPage(next.page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => {
      const next = parseHash();
      setRoute(next);
      if (next.kind === 'page') setLastPage(next.page);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Auth bootstrap
  useEffect(() => {
    void (async () => {
      try {
        const info = await api('/api/auth/status');
        setSetup(info.setupRequired);
        if (!info.setupRequired) {
          try {
            setUser((await api('/api/auth/me')).user);
          } catch {
            // Show login screen.
          }
        }
      } catch (e) {
        setFatal((e as Error).message);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // Poll server status and libraries
  useEffect(() => {
    if (!user) return;
    let active = true;
    async function refresh() {
      try {
        const [s, l] = await Promise.all([api<ServerStatus>('/api/status'), api<Library[]>('/api/libraries')]);
        if (active) {
          setStatus(s);
          setLibraries(l);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, revision]);

  const activePage = route.kind === 'page' ? route.page : lastPage;

  // Fetch main catalog view
  useEffect(() => {
    if (!user || route.kind !== 'page' || route.page === 'settings') return;
    let active = true;
    const timeout = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          q: query,
          view: ['movies', 'shows', 'favorites', 'continue'].includes(route.page) ? route.page : 'all',
          sort,
        });
        if (route.page.startsWith('library:')) params.set('library', route.page.slice(8));
        if (genre) params.set('genre', genre);
        if (unwatched) params.set('unwatched', 'true');
        if (qualityFilter) params.set('quality', qualityFilter);

        const fetches: [Promise<CatalogResponse>, Promise<CatalogResponse | null>, Promise<CatalogResponse | null>] = [
          api<CatalogResponse>('/api/catalog?' + params),
          route.page === 'home' && !query
            ? api<CatalogResponse>('/api/catalog?view=continue&limit=12').catch(() => null)
            : Promise.resolve(null),
          route.page === 'home' && !query
            ? api<CatalogResponse>('/api/catalog?view=all&sort=recent&limit=12').catch(() => null)
            : Promise.resolve(null),
        ];

        const [main, cont, recent] = await Promise.all(fetches);
        if (!active) return;
        setItems(main.items);
        setTotal(main.total);
        if (main.genres) setAvailableGenres(main.genres);
        if (cont) setContinuing(cont.items.flatMap(i => (i.kind === 'media' ? [i.media] : [])));
        if (recent) setRecentlyAdded(recent.items);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [user, route, query, sort, genre, unwatched, qualityFilter, revision]);

  // Global keyboard shortcuts: "/" focuses search, "Escape" navigates back
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playing) return;
      const inInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;
      if (e.key === '/' && !inInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (route.kind !== 'page' || route.page === 'settings') navigate({ kind: 'page', page: 'home' });
        setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (e.key === 'Escape') {
        if (inInput && document.activeElement === searchInputRef.current) {
          setQuery('');
          searchInputRef.current?.blur();
        } else if (route.kind !== 'page') {
          navigate({ kind: 'page', page: lastPage });
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [playing, route, lastPage, navigate]);

  const spotlightItems = useMemo<CatalogItem[]>(() => {
    const list: CatalogItem[] = [];
    const seen = new Set<string>();
    for (const m of continuing.slice(0, 2)) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        list.push({ kind: 'media', id: m.id, media: m });
      }
    }
    for (const item of recentlyAdded.length ? recentlyAdded : items) {
      if (list.length >= 5) break;
      if (!seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  }, [continuing, recentlyAdded, items]);

  useEffect(() => {
    if (spotlightIndex >= spotlightItems.length) setSpotlightIndex(0);
  }, [spotlightItems.length, spotlightIndex]);

  if (!ready) {
    return (
      <div className="m3-splash">
        <Mark />
        <p>Opening your personal cinema…</p>
      </div>
    );
  }
  if (fatal) {
    return (
      <div className="m3-splash">
        <Mark />
        <Notice>{fatal}</Notice>
        <button className="m3-btn m3-btn-filled" onClick={() => location.reload()}>
          Reconnect
        </button>
      </div>
    );
  }
  if (!user) {
    return (
      <Login
        setup={setup}
        onLogin={u => {
          setUser(u);
          setSetup(false);
        }}
      />
    );
  }

  const pageLabels: Record<string, string> = {
    home: 'Discover',
    movies: 'Movies',
    shows: 'TV Shows',
    continue: 'Continue Watching',
    favorites: 'Favorites',
    settings: 'Settings',
  };
  const pageTitle =
    pageLabels[activePage] || libraries.find(l => 'library:' + l.id === activePage)?.name || 'Your Collection';

  const selectItem = (item: CatalogItem) => {
    if (item.kind === 'series') navigate({ kind: 'series', id: item.series.id });
    else navigate({ kind: 'title', id: item.media.id });
  };

  const goPage = (p: string) => {
    setQuery('');
    setGenre('');
    setUnwatched(false);
    setQualityFilter('');
    navigate({ kind: 'page', page: p });
  };

  const primaryNav = [
    ['home', Home, 'Discover'],
    ['movies', Film, 'Movies'],
    ['shows', Tv, 'TV Shows'],
    ['continue', Clock3, 'Continue'],
    ['favorites', Heart, 'Favorites'],
  ] as const;

  const hasFilters = Boolean(genre || unwatched || qualityFilter || query);
  const quickResume = continuing[0];

  return (
    <div className="m3-shell">
      {/* Desktop / Tablet Material 3 Expressive Navigation Drawer / Rail */}
      <aside className="m3-rail" aria-label="Main navigation">
        <div className="m3-rail-top">
          <button className="m3-brand-btn" onClick={() => goPage('home')} aria-label="Kathrine Home">
            <Mark />
          </button>

          {quickResume && (
            <button
              className="m3-fab-resume"
              onClick={() => setPlaying(quickResume)}
              title={`Resume ${quickResume.series ? quickResume.series + ' · ' : ''}${quickResume.title}`}
            >
              <Play size={18} fill="currentColor" />
              <div className="m3-fab-copy">
                <small>RESUME</small>
                <strong>{quickResume.series || quickResume.title}</strong>
              </div>
            </button>
          )}
        </div>

        <nav className="m3-nav-group">
          <span className="m3-nav-label">BROWSE</span>
          {primaryNav.map(([id, Icon, label]) => {
            const active = route.kind === 'page' && route.page === id;
            return (
              <button key={id} className={`m3-nav-item ${active ? 'is-active' : ''}`} onClick={() => goPage(id)}>
                <span className="m3-nav-pill">
                  <Icon size={20} />
                </span>
                <span className="m3-nav-text">{label}</span>
              </button>
            );
          })}
        </nav>

        {libraries.length > 0 && (
          <nav className="m3-nav-group">
            <span className="m3-nav-label">LIBRARIES</span>
            {libraries.map(l => {
              const id = 'library:' + l.id;
              const active = route.kind === 'page' && route.page === id;
              return (
                <button key={l.id} className={`m3-nav-item ${active ? 'is-active' : ''}`} onClick={() => goPage(id)}>
                  <span className="m3-nav-pill">{l.kind === 'shows' ? <Tv size={19} /> : <Film size={19} />}</span>
                  <span className="m3-nav-text">{l.name}</span>
                  <span className="m3-nav-count">{l.count}</span>
                </button>
              );
            })}
          </nav>
        )}

        <div className="m3-rail-bottom">
          <div className="m3-server-chip">
            <span className="live-dot" />
            <div>
              <strong>{status?.hostname || 'Connecting…'}</strong>
              <small>{status?.scan.running ? `Scanning ${status.scan.scanned}` : `${status?.mediaCount || 0} media files`}</small>
            </div>
            <Wifi size={15} />
          </div>
          <button
            className={`m3-nav-item ${route.kind === 'page' && route.page === 'settings' ? 'is-active' : ''}`}
            onClick={() => goPage('settings')}
          >
            <span className="m3-nav-pill">
              <Settings2 size={19} />
            </span>
            <span className="m3-nav-text">Settings</span>
          </button>
          <button
            className="m3-nav-item"
            onClick={async () => {
              await post('/api/auth/logout');
              setUser(null);
            }}
          >
            <span className="m3-nav-pill">
              <LogOut size={19} />
            </span>
            <span className="m3-nav-text">Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="m3-main">
        <header className="m3-topbar">
          <div className="m3-topbar-left">
            {route.kind !== 'page' ? (
              <button className="m3-btn m3-btn-tonal small" onClick={() => navigate({ kind: 'page', page: lastPage })}>
                <ArrowLeft size={16} />
                Back to {pageTitle}
              </button>
            ) : (
              <div className="m3-breadcrumbs">
                <span>Kathrine</span>
                <ChevronRight size={14} />
                <strong>{pageTitle}</strong>
              </div>
            )}
          </div>

          <div className="m3-topbar-right">
            <label className="m3-searchbar">
              <Search size={18} />
              <input
                ref={searchInputRef}
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  if (route.kind !== 'page' || route.page === 'settings') navigate({ kind: 'page', page: 'home' });
                }}
                placeholder="Search titles, shows, genres, year…"
                aria-label="Search your collection"
              />
              {query ? (
                <button type="button" className="m3-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={15} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </label>
            <button
              className="m3-avatar"
              title={`${user.username} (${user.admin ? 'Owner' : 'Viewer'})`}
              onClick={() => goPage('settings')}
            >
              {user.username.slice(0, 1).toUpperCase()}
            </button>
          </div>
        </header>

        <main className="m3-content">
          {route.kind === 'title' ? (
            <TitleDetailView
              id={route.id}
              isAdmin={user.admin}
              revision={revision}
              onBack={() => navigate({ kind: 'page', page: lastPage })}
              onPlay={setPlaying}
              onRefresh={() => setRevision(v => v + 1)}
            />
          ) : route.kind === 'series' ? (
            <SeriesDetailView
              id={route.id}
              revision={revision}
              onBack={() => navigate({ kind: 'page', page: lastPage })}
              onSelectEpisode={m => navigate({ kind: 'title', id: m.id })}
              onPlay={setPlaying}
              onRefresh={() => setRevision(v => v + 1)}
            />
          ) : route.page === 'settings' ? (
            <Settings user={user} status={status} libraries={libraries} refresh={() => setRevision(v => v + 1)} />
          ) : (
            <>
              {/* Smart Spotlight Hero on Discover */}
              {route.page === 'home' && !hasFilters && spotlightItems.length > 0 && (
                <SpotlightHero
                  items={spotlightItems}
                  activeIndex={spotlightIndex}
                  onSelectIndex={setSpotlightIndex}
                  onDetails={selectItem}
                  onPlay={setPlaying}
                />
              )}

              {/* Continue Watching Horizontal Rail */}
              {route.page === 'home' && !hasFilters && continuing.length > 0 && (
                <section className="m3-shelf">
                  <div className="m3-section-head">
                    <div>
                      <span className="m3-eyebrow">PICK UP WHERE YOU LEFT OFF</span>
                      <h2>Continue Watching</h2>
                    </div>
                    <button className="m3-btn m3-btn-text" onClick={() => goPage('continue')}>
                      View all <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="m3-rail-scroll">
                    {continuing.map(m => (
                      <ContinueCard
                        key={m.id}
                        media={m}
                        onPlay={() => setPlaying(m)}
                        onDetails={() => navigate({ kind: 'title', id: m.id })}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Recently Added Horizontal Rail */}
              {route.page === 'home' && !hasFilters && recentlyAdded.length > 0 && (
                <section className="m3-shelf">
                  <div className="m3-section-head">
                    <div>
                      <span className="m3-eyebrow">FRESH IN YOUR LIBRARY</span>
                      <h2>Recently Added</h2>
                    </div>
                  </div>
                  <div className="m3-rail-scroll posters">
                    {recentlyAdded.slice(0, 10).map(item => (
                      <CatalogCard key={'recent-' + item.id} item={item} compact onSelect={() => selectItem(item)} />
                    ))}
                  </div>
                </section>
              )}

              {error && <Notice>{error}</Notice>}

              {/* Main Collection Grid with M3 Expressive Sort + Filter Chips */}
              <section className="m3-collection">
                <div className="m3-section-head">
                  <div>
                    <span className="m3-eyebrow">{query ? 'SEARCH RESULTS' : 'YOUR COLLECTION'}</span>
                    <h2>
                      {query ? `Results for “${query}”` : pageTitle}
                      <span className="m3-count-pill">{total}</span>
                    </h2>
                  </div>

                  <div className="m3-toolbar-right">
                    {route.page !== 'continue' && (
                      <div className="m3-segmented compact" role="group" aria-label="Sort titles">
                        {(
                          [
                            ['recent', 'Recent'],
                            ['year', 'Year'],
                            ['title', 'A–Z'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            className={`m3-seg-btn ${sort === id ? 'is-active' : ''}`}
                            onClick={() => setSort(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      className="m3-icon-btn tonal"
                      onClick={() => setRevision(v => v + 1)}
                      aria-label="Refresh collection"
                      title="Refresh collection"
                    >
                      <RefreshCw size={17} className={loading ? 'spin' : ''} />
                    </button>
                  </div>
                </div>

                {/* Filter Chips */}
                {route.page !== 'continue' && (
                  <div className="m3-filter-bar">
                    <button
                      className={`m3-chip ${unwatched ? 'is-selected' : ''}`}
                      onClick={() => setUnwatched(v => !v)}
                    >
                      {unwatched && <Check size={14} />}
                      Unwatched
                    </button>
                    <button
                      className={`m3-chip ${qualityFilter === '4k' ? 'is-selected' : ''}`}
                      onClick={() => setQualityFilter(v => (v === '4k' ? '' : '4k'))}
                    >
                      {qualityFilter === '4k' && <Check size={14} />}
                      4K UHD
                    </button>
                    <button
                      className={`m3-chip ${qualityFilter === 'hdr' ? 'is-selected' : ''}`}
                      onClick={() => setQualityFilter(v => (v === 'hdr' ? '' : 'hdr'))}
                    >
                      {qualityFilter === 'hdr' && <Check size={14} />}
                      HDR
                    </button>
                    {availableGenres.slice(0, 10).map(g => (
                      <button
                        key={g}
                        className={`m3-chip ${genre === g ? 'is-selected' : ''}`}
                        onClick={() => setGenre(cur => (cur === g ? '' : g))}
                      >
                        {genre === g && <Check size={14} />}
                        {g}
                      </button>
                    ))}
                    {hasFilters && (
                      <button
                        className="m3-chip is-clear"
                        onClick={() => {
                          setQuery('');
                          setGenre('');
                          setUnwatched(false);
                          setQualityFilter('');
                        }}
                      >
                        <X size={14} />
                        Clear filters
                      </button>
                    )}
                  </div>
                )}

                {loading && !items.length ? (
                  <div className="m3-empty">
                    <RefreshCw size={28} className="spin" />
                    <h3>Opening your library…</h3>
                  </div>
                ) : !items.length ? (
                  <div className="m3-empty">
                    <LibraryBig size={36} />
                    <h3>
                      {hasFilters
                        ? 'No matching titles'
                        : route.page === 'favorites'
                          ? 'Save your favorites here'
                          : route.page === 'continue'
                            ? 'Nothing in progress yet'
                            : 'Your cinema starts here'}
                    </h3>
                    <p>
                      {hasFilters
                        ? 'Try clearing a filter or searching by another title, genre, or year.'
                        : route.page === 'favorites'
                          ? 'Open any movie or episode and tap Favorite to keep it close.'
                          : libraries.length
                            ? 'Your server may still be scanning. Refresh in a moment.'
                            : 'Add your movie and TV show folders in Settings to bring your collection home.'}
                    </p>
                    {hasFilters ? (
                      <button
                        className="m3-btn m3-btn-tonal"
                        onClick={() => {
                          setQuery('');
                          setGenre('');
                          setUnwatched(false);
                          setQualityFilter('');
                        }}
                      >
                        Reset filters
                      </button>
                    ) : (
                      user.admin && (
                        <button className="m3-btn m3-btn-filled" onClick={() => goPage('settings')}>
                          Manage libraries
                          <ArrowRight size={16} />
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <div className="m3-media-grid">
                    {items.map(item => (
                      <CatalogCard key={item.id} item={item} onSelect={() => selectItem(item)} />
                    ))}
                  </div>
                )}

                {items.length < total && items.length > 0 && (
                  <div className="m3-load-more-wrap">
                    <button
                      className="m3-btn m3-btn-tonal"
                      onClick={async () => {
                        const params = new URLSearchParams({
                          q: query,
                          offset: String(items.length),
                          view: ['movies', 'shows', 'favorites', 'continue'].includes(route.page) ? route.page : 'all',
                          sort,
                        });
                        if (route.page.startsWith('library:')) params.set('library', route.page.slice(8));
                        if (genre) params.set('genre', genre);
                        if (unwatched) params.set('unwatched', 'true');
                        if (qualityFilter) params.set('quality', qualityFilter);
                        try {
                          const data = await api<CatalogResponse>('/api/catalog?' + params);
                          setItems(v => [...v, ...data.items]);
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      <ArrowDownToLine size={16} />
                      Load more titles
                    </button>
                  </div>
                )}
              </section>

              <footer className="m3-footer">
                <span>KATHRINE · PERSONAL CINEMA</span>
                <span>
                  <span className="live-dot" />
                  {status?.mediaCount || 0} media files · Original quality by default
                </span>
              </footer>
            </>
          )}
        </main>
      </div>

      {/* Mobile Material 3 Bottom Navigation Bar */}
      <nav className="m3-bottom-bar" aria-label="Mobile navigation">
        {(
          [
            ['home', Home, 'Discover'],
            ['movies', Film, 'Movies'],
            ['shows', Tv, 'Shows'],
            ['favorites', Heart, 'Saved'],
            ['settings', Settings2, 'Settings'],
          ] as const
        ).map(([id, Icon, label]) => {
          const active = route.kind === 'page' && route.page === id;
          return (
            <button key={id} className={`m3-bottom-item ${active ? 'is-active' : ''}`} onClick={() => goPage(id)}>
              <span className="m3-bottom-pill">
                <Icon size={20} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Fullscreen Cinema Player */}
      {playing && (
        <Player
          media={playing}
          isAdmin={user.admin}
          onPlayMedia={next => setPlaying(next)}
          close={() => {
            setPlaying(null);
            setRevision(v => v + 1);
          }}
        />
      )}
    </div>
  );
}

function SpotlightHero({
  items,
  activeIndex,
  onSelectIndex,
  onDetails,
  onPlay,
}: {
  items: CatalogItem[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  onDetails: (item: CatalogItem) => void;
  onPlay: (media: Media) => void;
}) {
  const item = items[activeIndex] || items[0];
  const series = item.kind === 'series' ? item.series : null;
  const media = item.kind === 'media' ? item.media : null;
  const artId = series?.imageMediaId || media!.id;
  const artKind = media?.series ? 'still' : 'backdrop';
  const artVer = series?.artworkVersion || media?.artworkVersion;
  const isResuming = Boolean(media && media.position > 0 && !media.completed);
  const badge = series ? seriesQualityLabel(series) : qualityLabel(media!);
  const hdr = series ? series.hdr?.toUpperCase() : hdrLabel(media!);

  return (
    <section className="m3-hero">
      <img className="m3-hero-bg" src={imageUrl(artId, artKind, artVer)} alt="" />
      <div className="m3-hero-scrim" />

      <div className="m3-hero-top">
        <span className="m3-pill-badge glass">
          <span className="live-dot" />
          {isResuming ? 'CONTINUE WATCHING' : series ? 'FEATURED SERIES' : 'SPOTLIGHT'}
        </span>

        {items.length > 1 && (
          <div className="m3-hero-dots" role="tablist" aria-label="Spotlight titles">
            {items.map((entry, idx) => (
              <button
                key={entry.id}
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Spotlight ${idx + 1}: ${entry.kind === 'series' ? entry.series.title : entry.media.title}`}
                className={`m3-hero-dot ${idx === activeIndex ? 'is-active' : ''}`}
                onClick={() => onSelectIndex(idx)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="m3-hero-body">
        <div className="m3-chip-row">
          <span className="m3-pill-badge accent">{series ? 'TV SERIES' : badge}</span>
          {series && badge && <span className="m3-pill-badge glass">{badge}</span>}
          {hdr && <span className="m3-pill-badge tertiary">{hdr}</span>}
          {series ? (
            <>
              {series.year && <span className="m3-meta-text">{series.year}</span>}
              <span className="m3-meta-text">
                {series.seasonCount} {series.seasonCount === 1 ? 'season' : 'seasons'} · {series.episodeCount} episodes
              </span>
            </>
          ) : (
            <>
              <span className="m3-meta-text">{episodeMeta(media!)}</span>
              <span className="m3-meta-text">{duration(media!.duration)}</span>
            </>
          )}
          {(series?.genres || media?.genres)?.slice(0, 2).map(g => (
            <span className="m3-meta-pill" key={g}>
              {g}
            </span>
          ))}
        </div>

        <h1>{series?.title || media!.title}</h1>
        <p className="m3-hero-overview">
          {series
            ? series.overview || 'Every season in order—pick up where you left off or start from episode one.'
            : media!.overview || 'Streamed directly from your personal server in original quality.'}
        </p>

        <div className="m3-btn-row">
          <button
            className="m3-btn m3-btn-filled large"
            onClick={() => (series ? onDetails(item) : onPlay(media!))}
          >
            <Play size={19} fill="currentColor" />
            <span>{series ? 'Explore series' : isResuming ? `Resume · ${duration(media!.position)}` : 'Watch now'}</span>
          </button>
          <button className="m3-btn m3-btn-glass large" onClick={() => onDetails(item)}>
            <Info size={18} />
            <span>Details</span>
          </button>
        </div>
      </div>

      <div className="m3-hero-foot">
        <span>
          <Monitor size={14} /> Direct original stream ready
        </span>
      </div>
    </section>
  );
}

function ContinueCard({
  media,
  onPlay,
  onDetails,
}: {
  media: Media;
  onPlay: () => void;
  onDetails: () => void;
}) {
  const pct = media.duration > 0 ? Math.min(100, Math.round((media.position / media.duration) * 100)) : 0;
  const left = Math.max(0, media.duration - media.position);

  return (
    <article className="m3-continue-card">
      <button className="m3-continue-art" onClick={onPlay} aria-label={`Resume ${media.series || media.title}`}>
        <img
          loading="lazy"
          src={imageUrl(media.id, media.series ? 'still' : 'backdrop', media.artworkVersion)}
          alt=""
          onError={e => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="m3-continue-scrim" />
        <span className="m3-play-fab">
          <Play size={20} fill="currentColor" />
        </span>
        <span className="m3-time-left-pill">{duration(left)} left</span>
        <div className="m3-progress-track">
          <div style={{ width: `${pct}%` }} />
        </div>
      </button>
      <div className="m3-continue-info">
        <button className="m3-continue-title" onClick={onDetails}>
          <strong>{media.series || media.title}</strong>
          <small>{media.series ? `${episodeMeta(media)} · ${media.title}` : `${media.year || 'Film'} · ${pct}% watched`}</small>
        </button>
      </div>
    </article>
  );
}

function CatalogCard({
  item,
  compact = false,
  onSelect,
}: {
  item: CatalogItem;
  compact?: boolean;
  onSelect: () => void;
}) {
  const series = item.kind === 'series' ? item.series : null;
  const media = item.kind === 'media' ? item.media : null;
  const title = series?.title || media!.title;
  const qual = series ? seriesQualityLabel(series) : qualityLabel(media!);
  const isWatched = series ? series.completedEpisodes === series.episodeCount && series.episodeCount > 0 : Boolean(media!.completed);

  return (
    <button className={`m3-poster-card ${compact ? 'is-compact' : ''}`} onClick={onSelect}>
      <div className="m3-poster-frame">
        <img
          loading="lazy"
          src={imageUrl(
            series?.imageMediaId || media!.id,
            series || !media?.series ? 'poster' : 'still',
            series?.artworkVersion || media?.artworkVersion
          )}
          alt=""
          onError={e => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="m3-poster-fallback">
          {series ? <Tv size={30} /> : <Film size={30} />}
          <span>{title}</span>
        </div>

        <div className="m3-poster-badges">
          <span className="m3-poster-tag">{series ? 'SERIES' : qual}</span>
          {isWatched && (
            <span className="m3-watched-dot" title="Watched">
              <Check size={13} />
            </span>
          )}
        </div>

        <div className="m3-poster-hover">
          <span className="m3-play-fab">{series ? <LibraryBig size={20} /> : <Play size={20} fill="currentColor" />}</span>
        </div>

        {media && media.position > 0 && !media.completed && (
          <div className="m3-progress-track">
            <div style={{ width: `${Math.min(100, (media.position / media.duration) * 100)}%` }} />
          </div>
        )}
        {series && series.completedEpisodes > 0 && series.completedEpisodes < series.episodeCount && (
          <div className="m3-progress-track">
            <div style={{ width: `${Math.min(100, (series.completedEpisodes / series.episodeCount) * 100)}%` }} />
          </div>
        )}
      </div>

      <div className="m3-poster-copy">
        <h3>{title}</h3>
        <div className="m3-poster-meta">
          {series ? (
            <span>
              {series.seasonCount} {series.seasonCount === 1 ? 'season' : 'seasons'} · {series.episodeCount} ep
            </span>
          ) : (
            <span>
              {episodeMeta(media!)} · {duration(media!.duration)}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function TitleDetailView({
  id,
  isAdmin,
  revision,
  onBack,
  onPlay,
  onRefresh,
}: {
  id: string;
  isAdmin: boolean;
  revision: number;
  onBack: () => void;
  onPlay: (media: Media) => void;
  onRefresh: () => void;
}) {
  const [media, setMedia] = useState<Media | null>(null);
  const [error, setError] = useState('');
  const [subMessage, setSubMessage] = useState('');
  const [busySub, setBusySub] = useState(false);

  useEffect(() => {
    let active = true;
    setError('');
    void api<Media>('/api/media/' + encodeURIComponent(id))
      .then(data => {
        if (active) setMedia(data);
      })
      .catch(e => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [id, revision]);

  if (error) {
    return (
      <div className="m3-empty">
        <Notice>{error}</Notice>
        <button className="m3-btn m3-btn-tonal" onClick={onBack}>
          Back to library
        </button>
      </div>
    );
  }
  if (!media) {
    return (
      <div className="m3-empty">
        <RefreshCw size={28} className="spin" />
        <h3>Loading title…</h3>
      </div>
    );
  }

  const hdr = hdrLabel(media);
  const canResume = media.position > 0 && !media.completed;

  async function toggleFavorite() {
    if (!media) return;
    try {
      await progress(media.id, { favorite: !media.favorite });
      setMedia({ ...media, favorite: !media.favorite });
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleWatched() {
    if (!media) return;
    try {
      const nextCompleted = !media.completed;
      const nextPos = nextCompleted ? media.duration : 0;
      await progress(media.id, { completed: nextCompleted, position: nextPos });
      setMedia({ ...media, completed: nextCompleted, position: nextPos });
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function findSubtitles() {
    if (!media) return;
    setBusySub(true);
    setSubMessage('');
    try {
      await post(`/api/media/${media.id}/subtitles/fetch`, {});
      setSubMessage('Subtitle search started. New English tracks will appear in the player.');
    } catch (e) {
      setSubMessage((e as Error).message);
    } finally {
      setBusySub(false);
    }
  }

  return (
    <article className="m3-detail-page">
      <div className="m3-detail-hero">
        <img
          className="m3-detail-backdrop"
          src={imageUrl(media.id, media.series ? 'still' : 'backdrop', media.artworkVersion)}
          alt=""
        />
        <div className="m3-detail-scrim" />

        <div className="m3-detail-grid">
          <div className="m3-detail-poster">
            <img
              src={imageUrl(media.id, media.series ? 'still' : 'poster', media.artworkVersion)}
              alt=""
              onError={e => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>

          <div className="m3-detail-copy">
            <span className="m3-eyebrow">{media.series ? `${media.series} · ${episodeMeta(media)}` : 'FEATURE FILM'}</span>
            <h1>{media.title}</h1>

            <div className="m3-chip-row">
              <span className="m3-pill-badge accent">{qualityLabel(media)}</span>
              {hdr && <span className="m3-pill-badge tertiary">{hdr}</span>}
              <span className="m3-meta-text">{media.year || episodeMeta(media)}</span>
              <span className="m3-meta-text">{duration(media.duration)}</span>
              {media.genres?.map(g => (
                <span className="m3-meta-pill" key={g}>
                  {g}
                </span>
              ))}
            </div>

            {media.overview && <p className="m3-detail-overview">{media.overview}</p>}

            <div className="m3-btn-row">
              <button className="m3-btn m3-btn-filled large" onClick={() => onPlay(media)}>
                <Play size={19} fill="currentColor" />
                <span>{canResume ? `Resume · ${duration(media.position)}` : 'Watch now'}</span>
              </button>
              {canResume && (
                <button
                  className="m3-btn m3-btn-tonal large"
                  onClick={() => onPlay({ ...media, position: 0, completed: false })}
                >
                  <RotateCcw size={17} />
                  <span>Start over</span>
                </button>
              )}
              <button
                className={`m3-btn m3-btn-outlined large ${media.favorite ? 'is-active' : ''}`}
                onClick={() => void toggleFavorite()}
              >
                <Heart size={18} fill={media.favorite ? 'currentColor' : 'none'} />
                <span>{media.favorite ? 'Favorited' : 'Favorite'}</span>
              </button>
              <button className="m3-btn m3-btn-outlined large" onClick={() => void toggleWatched()}>
                <Check size={18} />
                <span>{media.completed ? 'Watched' : 'Mark watched'}</span>
              </button>
              {isAdmin && (
                <button className="m3-btn m3-btn-text" disabled={busySub} onClick={() => void findSubtitles()}>
                  <Download size={16} />
                  <span>{busySub ? 'Searching…' : 'Find English subtitles'}</span>
                </button>
              )}
            </div>

            {subMessage && <div className="m3-banner is-success">{subMessage}</div>}
          </div>
        </div>
      </div>

      <section className="m3-card">
        <details className="m3-details">
          <summary>Playback & original file details</summary>
          <div className="m3-chip-row">
            <span className="m3-badge">{qualityLabel(media)}</span>
            {hdr && <span className="m3-badge">{hdr}</span>}
            <span className="m3-badge">{fileSize(media.size)}</span>
            <span className="m3-badge">{(media.bitrate / 1e6).toFixed(1)} Mb/s</span>
            <span className="m3-badge">{media.container.toUpperCase()}</span>
          </div>
          <div className="m3-stream-list">
            {media.streams.map(s => (
              <div className="m3-stream-row" key={s.index}>
                <span className="m3-stream-type">{s.type}</span>
                <strong>
                  {s.codec.toUpperCase()}
                  {s.profile ? ' · ' + s.profile : ''}
                </strong>
                <small>
                  {s.type === 'video'
                    ? `${s.width} × ${s.height} · ${s.bitDepth}-bit${s.hdr ? ' · ' + s.hdr.toUpperCase() : ''}`
                    : s.type === 'audio'
                      ? `${s.channels} channels · ${s.language || 'und'}${s.title ? ' · ' + s.title : ''}`
                      : s.language || s.title || 'und'}
                </small>
              </div>
            ))}
          </div>
          <p className="m3-muted">
            Kathrine streams your original file without re-encoding whenever your device supports it. Conversion always asks first.
          </p>
        </details>
        <MetadataAttribution sources={media.metadataSources} />
      </section>
    </article>
  );
}

function SeriesDetailView({
  id,
  revision,
  onBack,
  onSelectEpisode,
  onPlay,
  onRefresh,
}: {
  id: string;
  revision: number;
  onBack: () => void;
  onSelectEpisode: (media: Media) => void;
  onPlay: (media: Media) => void;
  onRefresh: () => void;
}) {
  const [detail, setDetail] = useState<SeriesDetail | null>(null);
  const [seasonKey, setSeasonKey] = useState('');
  const [error, setError] = useState('');
  const [busyBatch, setBusyBatch] = useState(false);

  const load = useCallback(async () => {
    try {
      const value = await api<SeriesDetail>('/api/series/' + encodeURIComponent(id));
      setDetail(value);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  if (error) {
    return (
      <div className="m3-empty">
        <Notice>{error}</Notice>
        <button className="m3-btn m3-btn-tonal" onClick={onBack}>
          Back to library
        </button>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="m3-empty">
        <RefreshCw size={28} className="spin" />
        <h3>Loading series…</h3>
      </div>
    );
  }

  const currentSeason =
    detail.seasons.find(s => String(s.number) === seasonKey) ||
    detail.seasons.find(s => s.number === detail.continueEpisode?.season) ||
    detail.seasons[0];
  const next = detail.continueEpisode;
  const allWatched = detail.completedEpisodes === detail.episodeCount && detail.episodeCount > 0;
  const seasonAllWatched =
    currentSeason.episodes.length > 0 && currentSeason.episodes.every(ep => ep.completed);

  async function markSeries(completed: boolean, season?: number | null) {
    if (!detail) return;
    setBusyBatch(true);
    try {
      await api(`/api/series/${detail.id}/progress`, {
        method: 'PUT',
        body: JSON.stringify(season === undefined ? { completed } : { completed, season }),
      });
      await load();
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyBatch(false);
    }
  }

  return (
    <article className="m3-detail-page">
      <div className="m3-detail-hero">
        <img
          className="m3-detail-backdrop"
          src={imageUrl(detail.imageMediaId, 'backdrop', detail.artworkVersion)}
          alt=""
        />
        <div className="m3-detail-scrim" />

        <div className="m3-detail-grid">
          <div className="m3-detail-poster">
            <img
              src={imageUrl(detail.imageMediaId, 'poster', detail.artworkVersion)}
              alt=""
              onError={e => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>

          <div className="m3-detail-copy">
            <span className="m3-eyebrow">TV SERIES{detail.year ? ' · ' + detail.year : ''}</span>
            <h1>{detail.title}</h1>

            <div className="m3-chip-row">
              <span className="m3-pill-badge accent">
                {detail.seasonCount} {detail.seasonCount === 1 ? 'Season' : 'Seasons'}
              </span>
              {seriesQualityLabel(detail) && <span className="m3-pill-badge glass">{seriesQualityLabel(detail)}</span>}
              {detail.hdr && <span className="m3-pill-badge tertiary">{detail.hdr.toUpperCase()}</span>}
              <span className="m3-meta-text">
                {detail.completedEpisodes} of {detail.episodeCount} watched
              </span>
              {detail.genres?.map(g => (
                <span className="m3-meta-pill" key={g}>
                  {g}
                </span>
              ))}
            </div>

            {detail.overview && <p className="m3-detail-overview">{detail.overview}</p>}

            <div className="m3-btn-row">
              {next && (
                <button className="m3-btn m3-btn-filled large" onClick={() => onPlay(next)}>
                  <Play size={19} fill="currentColor" />
                  <span>
                    {next.position > 0 ? 'Resume' : 'Continue'} · S{next.season ?? '?'}E{next.episode ?? '?'}
                    {next.position > 0 ? ` · ${duration(next.position)}` : ''}
                  </span>
                </button>
              )}
              <button
                className="m3-btn m3-btn-tonal large"
                onClick={() => onPlay({ ...detail.firstEpisode, position: 0, completed: false })}
              >
                <RotateCcw size={17} />
                <span>Start from S{detail.firstEpisode.season ?? 1}E{detail.firstEpisode.episode ?? 1}</span>
              </button>
              <button
                className="m3-btn m3-btn-outlined large"
                disabled={busyBatch}
                onClick={() => void markSeries(!allWatched)}
              >
                <CheckCheck size={18} />
                <span>{allWatched ? 'Mark series unwatched' : 'Mark series watched'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Season Pill Tabs + Episode List */}
      <section className="m3-card">
        <div className="m3-season-bar">
          <div className="m3-chip-row" role="tablist" aria-label="Seasons">
            {detail.seasons.map(s => {
              const selected = currentSeason.number === s.number;
              return (
                <button
                  key={String(s.number)}
                  role="tab"
                  aria-selected={selected}
                  className={`m3-chip ${selected ? 'is-selected' : ''}`}
                  onClick={() => setSeasonKey(String(s.number))}
                >
                  {selected && <Check size={14} />}
                  {s.title}
                </button>
              );
            })}
          </div>
          <button
            className="m3-btn m3-btn-text small"
            disabled={busyBatch}
            onClick={() => void markSeries(!seasonAllWatched, currentSeason.number)}
          >
            <CheckCheck size={16} />
            {seasonAllWatched ? `Mark ${currentSeason.title} unwatched` : `Mark ${currentSeason.title} watched`}
          </button>
        </div>

        <div className="m3-season-meta">
          <img
            src={imageUrl(currentSeason.imageMediaId || currentSeason.episodes[0].id, 'season', detail.artworkVersion)}
            alt=""
            onError={e => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <div>
            <h2>{currentSeason.title}</h2>
            <p className="m3-muted">
              {currentSeason.episodes.length} episodes · {currentSeason.episodes.filter(e => e.completed).length} watched
            </p>
          </div>
        </div>

        <div className="m3-episode-list">
          {currentSeason.episodes.map(ep => {
            const pct = ep.duration > 0 ? Math.min(100, Math.round((ep.position / ep.duration) * 100)) : 0;
            return (
              <div className="m3-episode-row" key={ep.id}>
                <button className="m3-episode-thumb" onClick={() => onPlay(ep)} aria-label={`Play ${ep.title}`}>
                  <img
                    src={imageUrl(ep.id, 'still', ep.artworkVersion)}
                    alt=""
                    loading="lazy"
                    onError={e => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="m3-play-fab small">
                    <Play size={16} fill="currentColor" />
                  </span>
                  {ep.position > 0 && !ep.completed && (
                    <div className="m3-progress-track">
                      <div style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </button>

                <div className="m3-episode-body" onClick={() => onSelectEpisode(ep)}>
                  <div className="m3-episode-top">
                    <span className="m3-episode-num">EPISODE {ep.episode ?? '—'}</span>
                    <span className="m3-muted">{duration(ep.duration)}</span>
                    {ep.completed ? (
                      <span className="m3-badge is-watched">
                        <Check size={12} /> Watched
                      </span>
                    ) : ep.position > 0 ? (
                      <span className="m3-badge is-progress">Resume · {duration(ep.position)}</span>
                    ) : null}
                  </div>
                  <strong>{ep.title}</strong>
                  {ep.overview && <p>{ep.overview}</p>}
                </div>

                <div className="m3-episode-actions">
                  <button className="m3-btn m3-btn-tonal small" onClick={() => onPlay(ep)}>
                    <Play size={14} fill="currentColor" />
                    {ep.position > 0 && !ep.completed ? 'Resume' : 'Play'}
                  </button>
                  <button className="m3-icon-btn" onClick={() => onSelectEpisode(ep)} aria-label={`Details for ${ep.title}`}>
                    <Info size={17} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <MetadataAttribution sources={detail.metadataSources} />
      </section>
    </article>
  );
}

function MetadataAttribution({ sources }: { sources: Media['metadataSources'] }) {
  if (!sources?.length) return null;
  return (
    <p className="m3-credit">
      Metadata from{' '}
      {sources.map((s, i) => (
        <span key={s.url}>
          {i > 0 ? ' · ' : ''}
          <a href={s.url} target="_blank" rel="noreferrer">
            {s.name}
            {s.name === 'TVmaze' ? ' (CC BY-SA)' : ''}
          </a>
        </span>
      ))}
    </p>
  );
}
