import { useEffect, useState } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, TVFocusGuideView, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Icon, ProgressBar, Searchbar, Text } from 'react-native-paper';
import type { CatalogItem, CatalogSort, Media, SeriesSummary } from '../../../shared/types';
import { request, type Session } from './api';
import { Action, Empty, FocusCard } from './components';
import { artwork, duration } from './mediaDisplay';
import { expressiveColors } from './theme';
import { libraryFocusTarget } from './tvFocus';

type Props = {
  session: Session;
  view: string;
  revision: number;
  onSelect: (media: Media) => void;
  onSeries: (series: SeriesSummary) => void;
  onError: (message: string) => void;
  initialFocus?: string;
};

const labels: Record<string, string> = {
  all: 'Your evening, sorted.',
  movies: 'Movies',
  shows: 'TV shows',
  favorites: 'Favorites',
};

export function TVLibrary({ session, view, revision, onSelect, onSeries, initialFocus }: Props) {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [continuing, setContinuing] = useState<Media[]>([]);
  const [recent, setRecent] = useState<CatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [sort, setSort] = useState<CatalogSort>('recent');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  const columns = width >= 1400 ? 5 : 4;
  const cardWidth = (width - 102 - 56) / columns - 10;
  const path = `/api/catalog?view=${view}&sort=${sort}&q=${encodeURIComponent(query)}&limit=200`;

  useEffect(() => {
    setQuery('');
    setSearching(false);
  }, [view]);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const [catalogRes, historyRes, recentRes] = await Promise.all([
            request<{ items: CatalogItem[]; total: number }>(session, path),
            view === 'all' && !query
              ? request<{ items: CatalogItem[] }>(session, '/api/catalog?view=continue&limit=12')
              : Promise.resolve({ items: [] }),
            view === 'all' && !query
              ? request<{ items: CatalogItem[] }>(session, '/api/catalog?view=all&sort=recent&limit=12')
              : Promise.resolve({ items: [] }),
          ]);
          if (active) {
            setItems(catalogRes.items);
            setTotal(catalogRes.total);
            setContinuing(historyRes.items.flatMap(item => (item.kind === 'media' ? [item.media] : [])));
            setRecent(recentRes.items);
          }
        } catch (e) {
          if (active) setError((e as Error).message);
        } finally {
          if (active) setBusy(false);
        }
      })();
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, revision, refresh, session.server]);

  function select(item: CatalogItem) {
    if (item.kind === 'series') onSeries(item.series);
    else onSelect(item.media);
  }

  const focusTarget = searching ? undefined : libraryFocusTarget(items, continuing, initialFocus);
  // Smart Spotlight Hero: prefer Continue Watching or Recently Added instead of alphabetical items[0]
  const featured: CatalogItem | undefined =
    continuing[0]
      ? { kind: 'media', id: continuing[0].id, media: continuing[0] }
      : recent[0] || items[0];
  const featureTitle = featured?.kind === 'series' ? featured.series.title : featured?.media.title;
  const feature = featured?.kind === 'series' ? featured.series : featured?.media;
  const featureId = featured?.kind === 'series' ? featured.series.imageMediaId : featured?.media.id;

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <View style={{ gap: 4, flex: 1 }}>
          <Text style={styles.eyebrow}>KATHRINE / {view === 'all' ? 'DISCOVER' : (labels[view] || 'LIBRARY').toUpperCase()}</Text>
          <Text style={styles.headingText}>{query ? 'Search results' : labels[view] || 'Your collection'}</Text>
        </View>
        <View style={styles.toolbar}>
          {(['recent', 'year', 'title'] as const).map(s => (
            <Action
              key={s}
              mode={sort === s ? 'contained-tonal' : 'outlined'}
              onPress={() => setSort(s)}
            >
              {s === 'recent' ? 'Recent' : s === 'year' ? 'Year' : 'A–Z'}
            </Action>
          ))}
          <Action
            icon={searching ? 'close' : 'magnify'}
            mode="contained-tonal"
            onPress={() => {
              setSearching(value => !value);
              setQuery('');
            }}
          >
            {searching ? 'Close' : 'Search'}
          </Action>
        </View>
      </View>

      {searching && (
        <Searchbar
          autoFocus
          placeholder="Search titles, shows, genres…"
          value={query}
          onChangeText={setQuery}
          style={styles.search}
        />
      )}
      {busy && <ActivityIndicator style={{ alignSelf: 'flex-start', marginBottom: 12 }} />}

      {error ? (
        <View style={styles.error}>
          <Text variant="titleMedium">Couldn't load your collection</Text>
          <Text>{error}</Text>
          <Action preferred icon="reload" mode="contained" onPress={() => setRefresh(value => value + 1)}>
            Try again
          </Action>
        </View>
      ) : (
        <>
          {view === 'all' && !query && featured && (
            <View style={styles.hero}>
              <Image
                source={artwork(session, featureId!, featured.kind === 'media' && featured.media.series ? 'still' : 'backdrop', feature?.artworkVersion)}
                resizeMode="cover"
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(14,14,20,0.95)', 'rgba(14,14,20,0.72)', 'rgba(14,14,20,0.18)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['transparent', 'rgba(14,14,20,0.92)']}
                start={{ x: 0.5, y: 0.3 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.heroCopy}>
                <Text style={styles.heroEyebrow}>
                  {continuing[0] && featured.id === continuing[0].id
                    ? 'CONTINUE WATCHING'
                    : featured.kind === 'series'
                      ? 'FEATURED SERIES'
                      : 'SPOTLIGHT'}
                </Text>
                <Text numberOfLines={2} style={styles.heroTitle}>
                  {featureTitle}
                </Text>
                <Text style={styles.meta}>
                  {[feature?.year, ...(feature?.genres || []).slice(0, 3)].filter(Boolean).join(' · ')}
                </Text>
                {!!feature?.overview && (
                  <Text numberOfLines={3} style={styles.overview}>
                    {feature.overview}
                  </Text>
                )}
                <View style={{ alignSelf: 'flex-start', marginTop: 6 }}>
                  <Action
                    mode="contained"
                    icon={featured.kind === 'series' ? 'television-play' : 'play'}
                    onPress={() => select(featured)}
                  >
                    {featured.kind === 'series' ? 'Explore series' : continuing[0] && featured.id === continuing[0].id ? 'Resume watching' : 'View film'}
                  </Action>
                </View>
              </View>
            </View>
          )}

          {view === 'all' && !query && continuing.length > 0 && (
            <View style={styles.shelf}>
              <Text style={styles.sectionTitle}>Continue watching</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.continueRow}>
                {continuing.map(media => (
                  <FocusCard
                    key={media.id}
                    preferred={focusTarget === `continue:${media.id}`}
                    style={{ width: 276 }}
                    label={`Continue ${media.series ? media.series + ' · ' : ''}${media.title}`}
                    onPress={() => onSelect(media)}
                  >
                    <Image
                      source={artwork(session, media.id, media.series ? 'still' : 'backdrop', media.artworkVersion)}
                      style={{ width: '100%', aspectRatio: 16 / 9 }}
                    />
                    <ProgressBar
                      progress={media.duration > 0 ? Math.min(1, media.position / media.duration) : 0}
                      color={expressiveColors.primary}
                      style={{ height: 4 }}
                    />
                    <View style={styles.cardText}>
                      <Text numberOfLines={1} style={styles.cardTitle}>
                        {media.series || media.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.meta}>
                        {media.series ? `S${media.season ?? '—'} E${media.episode ?? '—'} · ` : ''}
                        {duration(Math.max(0, media.duration - media.position))} left
                      </Text>
                    </View>
                  </FocusCard>
                ))}
              </ScrollView>
            </View>
          )}

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>
              {view === 'all' && !query ? 'Your collection' : query ? 'Matching titles' : labels[view]}
            </Text>
            <Text style={styles.meta}>
              {total} {total === 1 ? 'title' : 'titles'}
            </Text>
          </View>
        </>
      )}
    </View>
  );

  return (
    <TVFocusGuideView autoFocus style={{ flex: 1 }}>
      <FlatList
        key={`${view}-${columns}`}
        data={error ? [] : items}
        numColumns={columns}
        keyExtractor={item => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.grid}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !busy && !error ? (
            <Empty
              title={query ? 'No matching titles' : view === 'favorites' ? 'Your favorites live here' : 'Your collection is waiting'}
              description={
                query
                  ? 'Try a different title, genre, or series name.'
                  : view === 'favorites'
                    ? 'Save a film or episode from its details to find it here.'
                    : 'Add a media folder in the server settings to get started.'
              }
            />
          ) : null
        }
        renderItem={({ item }) => {
          const series = item.kind === 'series' ? item.series : null;
          const media = item.kind === 'media' ? item.media : null;
          const title = series?.title || media!.title;
          return (
            <FocusCard
              preferred={focusTarget === `catalog:${item.id}`}
              label={title}
              style={{ width: cardWidth, margin: 5, marginBottom: 16 }}
              onPress={() => select(item)}
            >
              <View>
                <Image
                  source={artwork(session, series?.imageMediaId || media!.id, 'poster', series?.artworkVersion || media?.artworkVersion)}
                  resizeMode="cover"
                  style={styles.poster}
                />
                {(series ? series.completedEpisodes === series.episodeCount : media!.completed) && (
                  <View style={styles.watched}>
                    <Icon source="check-circle" size={22} color={expressiveColors.primary} />
                  </View>
                )}
                {media && media.position > 0 && !media.completed && (
                  <ProgressBar
                    progress={media.duration > 0 ? Math.min(1, media.position / media.duration) : 0}
                    color={expressiveColors.primary}
                    style={{ height: 4 }}
                  />
                )}
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text numberOfLines={1} style={styles.meta}>
                  {series
                    ? `${series.seasonCount} ${series.seasonCount === 1 ? 'season' : 'seasons'} · ${series.episodeCount} ep`
                    : [media!.year, duration(media!.duration)].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </FocusCard>
          );
        }}
        ListFooterComponent={
          !error && items.length < total ? (
            <Action
              loading={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  const page = await request<{ items: CatalogItem[] }>(session, path + `&offset=${items.length}`);
                  setItems(old => [...old, ...page.items]);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              More titles
            </Action>
          ) : (
            <View style={{ height: 28 }} />
          )
        }
      />
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  grid: { padding: 24, paddingTop: 26 },
  header: { paddingHorizontal: 5 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 22, flexWrap: 'wrap' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: expressiveColors.tertiary },
  headingText: { fontSize: 30, fontWeight: '800', color: expressiveColors.onSurface },
  search: { marginBottom: 20, backgroundColor: expressiveColors.elevation.level2, borderRadius: 9999 },
  hero: {
    minHeight: 330,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: expressiveColors.elevation.level2,
    marginBottom: 28,
    justifyContent: 'flex-end',
    padding: 32,
  },
  heroCopy: { maxWidth: '62%', gap: 10 },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: expressiveColors.tertiary },
  heroTitle: { fontSize: 36, fontWeight: '800', color: expressiveColors.onSurface, lineHeight: 40 },
  overview: { fontSize: 14.5, lineHeight: 22, color: expressiveColors.onSurfaceVariant },
  meta: { fontSize: 12.5, color: expressiveColors.onSurfaceVariant },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, marginTop: 4 },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: expressiveColors.onSurface },
  shelf: { gap: 12, marginBottom: 24 },
  continueRow: { gap: 12, padding: 4 },
  poster: { width: '100%', aspectRatio: 2 / 3, backgroundColor: expressiveColors.elevation.level3 },
  cardText: { padding: 12, gap: 4 },
  cardTitle: { fontSize: 14.5, fontWeight: '700', color: expressiveColors.onSurface },
  watched: { position: 'absolute', top: 10, right: 10, backgroundColor: '#0E0E14CC', borderRadius: 20, padding: 4 },
  error: { padding: 24, gap: 16, alignItems: 'flex-start' },
});
