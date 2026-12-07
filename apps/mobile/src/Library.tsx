import { useEffect, useState } from 'react';
import { FlatList, Image, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Chip, Icon, List, ProgressBar, Searchbar, Text, useTheme } from 'react-native-paper';
import type { CatalogItem, CatalogSort, Media, SeriesSummary } from '../../../shared/types';
import { request, updateProgress, type Session } from './api';
import { Action, Empty, FocusCard, isTV } from './components';
import { TVLibrary } from './TVLibrary';
import { TVDetail } from './TVDetail';
import { artwork, duration, MetadataCredits, quality } from './mediaDisplay';
import { expressiveColors } from './theme';

const labels: Record<string, string> = {
  all: 'Discover',
  movies: 'Movies',
  shows: 'TV shows',
  favorites: 'Favorites',
  continue: 'Continue watching',
};

export function LibraryScreen({
  session,
  view,
  revision,
  onSelect,
  onSeries,
  onError,
  initialFocus,
}: {
  session: Session;
  view: string;
  revision: number;
  onSelect: (m: Media) => void;
  onSeries: (s: SeriesSummary) => void;
  onError: (m: string) => void;
  initialFocus?: string;
}) {
  if (isTV) {
    return (
      <TVLibrary
        session={session}
        view={view}
        revision={revision}
        onSelect={onSelect}
        onSeries={onSeries}
        onError={onError}
        initialFocus={initialFocus}
      />
    );
  }
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<CatalogSort>('recent');
  const [unwatched, setUnwatched] = useState(false);
  const [only4k, setOnly4k] = useState(false);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [continuing, setContinuing] = useState<Media[]>([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const columns = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const contentWidth = width - 32;
  const params = new URLSearchParams({ view, sort, q: query, limit: '200' });
  if (unwatched) params.set('unwatched', 'true');
  if (only4k) params.set('quality', '4k');
  const path = `/api/catalog?${params.toString()}`;

  useEffect(() => {
    setQuery('');
    setUnwatched(false);
    setOnly4k(false);
  }, [view]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const [data, cont] = await Promise.all([
          request<{ items: CatalogItem[]; total: number }>(session, path),
          view === 'all' && !query
            ? request<{ items: CatalogItem[] }>(session, '/api/catalog?view=continue&limit=10').catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
        ]);
        if (active) {
          setItems(data.items);
          setTotal(data.total);
          setContinuing(cont.items.flatMap(item => (item.kind === 'media' ? [item.media] : [])));
        }
      } catch (e) {
        if (active) onError((e as Error).message);
      } finally {
        if (active) setBusy(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, revision, refresh, session.server]);

  const featured: CatalogItem | undefined =
    continuing[0] ? { kind: 'media', id: continuing[0].id, media: continuing[0] } : items[0];

  const header = (
    <View style={styles.heading}>
      <Searchbar
        placeholder="Search titles, shows, genres…"
        value={query}
        onChangeText={setQuery}
        style={styles.search}
      />

      {view === 'all' && !query && !unwatched && !only4k && featured && (
        <FocusCard
          style={styles.heroCard}
          label={featured.kind === 'series' ? featured.series.title : featured.media.title}
          onPress={() => (featured.kind === 'series' ? onSeries(featured.series) : onSelect(featured.media))}
        >
          <View style={styles.heroWrap}>
            <Image
              source={artwork(
                session,
                featured.kind === 'series' ? featured.series.imageMediaId : featured.media.id,
                featured.kind === 'media' && featured.media.series ? 'still' : 'backdrop',
                featured.kind === 'series' ? featured.series.artworkVersion : featured.media.artworkVersion
              )}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
            <LinearGradient colors={['transparent', 'rgba(14,14,20,0.92)']} style={StyleSheet.absoluteFill} />
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>
                {continuing[0] && featured.id === continuing[0].id
                  ? 'CONTINUE WATCHING'
                  : featured.kind === 'series'
                    ? 'FEATURED SERIES'
                    : 'SPOTLIGHT'}
              </Text>
              <Text variant="headlineSmall" numberOfLines={2} style={{ fontWeight: '800' }}>
                {featured.kind === 'series' ? featured.series.title : featured.media.title}
              </Text>
              <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                <Action
                  mode="contained"
                  icon="play"
                  onPress={() => (featured.kind === 'series' ? onSeries(featured.series) : onSelect(featured.media))}
                >
                  {featured.kind === 'series' ? 'Explore' : continuing[0] && featured.id === continuing[0].id ? 'Resume' : 'Watch'}
                </Action>
              </View>
            </View>
          </View>
        </FocusCard>
      )}

      {view === 'all' && !query && continuing.length > 0 && (
        <View style={styles.shelf}>
          <Text variant="titleMedium" style={{ fontWeight: '800' }}>
            Continue watching
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
            {continuing.map(m => (
              <FocusCard
                key={m.id}
                style={{ width: 220 }}
                label={`Resume ${m.series || m.title}`}
                onPress={() => onSelect(m)}
              >
                <Image
                  source={artwork(session, m.id, m.series ? 'still' : 'backdrop', m.artworkVersion)}
                  style={{ width: '100%', aspectRatio: 16 / 9 }}
                />
                <ProgressBar progress={m.duration > 0 ? Math.min(1, m.position / m.duration) : 0} color={theme.colors.primary} style={{ height: 4 }} />
                <View style={styles.continueText}>
                  <Text variant="titleSmall" numberOfLines={1} style={{ fontWeight: '700' }}>
                    {m.series || m.title}
                  </Text>
                  <Text variant="bodySmall" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
                    {duration(Math.max(0, m.duration - m.position))} left
                  </Text>
                </View>
              </FocusCard>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.sectionHeader}>
        <Text variant="titleLarge" style={{ fontWeight: '800' }}>
          {query ? `Results (${total})` : labels[view] || 'Your collection'}
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {total} {total === 1 ? 'title' : 'titles'}
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['recent', 'year', 'title'] as const).map(s => (
          <Chip key={s} selected={sort === s} onPress={() => setSort(s)} showSelectedOverlay>
            {s === 'recent' ? 'Recent' : s === 'year' ? 'Year' : 'A–Z'}
          </Chip>
        ))}
        <Chip selected={unwatched} onPress={() => setUnwatched(v => !v)} showSelectedOverlay>
          Unwatched
        </Chip>
        <Chip selected={only4k} onPress={() => setOnly4k(v => !v)} showSelectedOverlay>
          4K UHD
        </Chip>
      </ScrollView>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {busy && !items.length ? (
        <ActivityIndicator size="large" style={{ padding: 40 }} />
      ) : (
        <FlatList
          key={columns}
          data={items}
          numColumns={columns}
          keyExtractor={m => m.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.grid}
          refreshControl={
            <RefreshControl refreshing={busy} onRefresh={() => setRefresh(n => n + 1)} tintColor={theme.colors.primary} />
          }
          ListEmptyComponent={
            <Empty
              title={query ? 'No matching titles' : view === 'favorites' ? 'Keep your favorites close' : 'Your next story starts here'}
              description={
                query
                  ? 'Try a different title, genre, or series name.'
                  : view === 'favorites'
                    ? 'Open a title and tap Favorite to save it here.'
                    : 'Add your existing movie and TV folders in the server’s browser settings, then scan your library.'
              }
            />
          }
          renderItem={({ item }) => {
            const media = item.kind === 'media' ? item.media : null;
            const series = item.kind === 'series' ? item.series : null;
            const title = series?.title || media!.title;
            const id = series?.imageMediaId || media!.id;
            return (
              <FocusCard
                style={{ width: contentWidth / columns - 8, margin: 4 }}
                label={title + (series ? ` · ${series.seasonCount} ${series.seasonCount === 1 ? 'season' : 'seasons'} · ${series.episodeCount} ${series.episodeCount === 1 ? 'episode' : 'episodes'}` : media!.position > 0 ? ' · Continue watching' : '')}
                onPress={() => (series ? onSeries(series) : onSelect(media!))}
              >
                <View>
                  <Image
                    source={artwork(session, id, series || !media?.series ? 'poster' : 'still', series?.artworkVersion || media?.artworkVersion)}
                    style={{ width: '100%', aspectRatio: 2 / 2.85, backgroundColor: theme.colors.surfaceVariant }}
                    resizeMode="cover"
                  />
                  {series && (
                    <Chip compact style={styles.quality}>
                      TV series
                    </Chip>
                  )}
                  {(series ? series.completedEpisodes === series.episodeCount : media!.completed) && (
                    <View style={styles.watched}>
                      <Icon source="check-circle" size={24} color={theme.colors.primary} />
                    </View>
                  )}
                  {media && media.position > 0 && !media.completed && (
                    <ProgressBar progress={Math.min(1, media.position / media.duration)} color={theme.colors.primary} style={{ height: 4 }} />
                  )}
                </View>
                <View style={styles.cardText}>
                  <Text variant="titleSmall" numberOfLines={2} style={{ fontWeight: '700' }}>
                    {title}
                  </Text>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {series
                      ? `${series.seasonCount} ${series.seasonCount === 1 ? 'season' : 'seasons'} · ${series.episodeCount} ep`
                      : `${media!.episode !== undefined ? `S${media!.season ?? '?'} · E${media!.episode}` : media!.year || 'Film'} · ${duration(media!.duration)}`}
                  </Text>
                </View>
              </FocusCard>
            );
          }}
          ListFooterComponent={
            items.length < total ? (
              <Action
                loading={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    const data = await request<{ items: CatalogItem[] }>(session, path + `&offset=${items.length}`);
                    setItems(old => [...old, ...data.items]);
                  } catch (e) {
                    onError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Load more titles
              </Action>
            ) : (
              <View style={{ height: 28 }} />
            )
          }
        />
      )}
    </View>
  );
}

export function DetailScreen({
  session,
  media,
  onPlay,
  onChange,
  onError,
}: {
  session: Session;
  media: Media;
  onPlay: (m: Media) => void;
  onChange: (m: Media) => void;
  onError: (message: string) => void;
}) {
  if (isTV) return <TVDetail session={session} media={media} onPlay={onPlay} onChange={onChange} onError={onError} />;
  const theme = useTheme();
  const video = media.streams.find(s => s.type === 'video');
  const { width } = useWindowDimensions();

  async function favorite() {
    try {
      await updateProgress(session, media.id, { favorite: !media.favorite });
      onChange({ ...media, favorite: !media.favorite });
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.detail}>
      <View style={styles.detailArtWrap}>
        <Image
          source={artwork(session, media.id, media.series ? 'still' : 'backdrop', media.artworkVersion)}
          style={{ width: '100%', aspectRatio: width > 700 ? 2.4 : 16 / 9, backgroundColor: theme.colors.surfaceVariant }}
          resizeMode="cover"
        />
      </View>
      <View style={{ gap: 18 }}>
        {media.series && (
          <Text variant="labelLarge" style={{ color: expressiveColors.tertiary, fontWeight: '800' }}>
            {media.series} · Season {media.season ?? '?'} · Episode {media.episode ?? '?'}
          </Text>
        )}
        <Text variant="headlineLarge" style={{ fontWeight: '800' }}>
          {media.title}
        </Text>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {[media.year, duration(media.duration), ...(media.genres || [])].filter(Boolean).join(' · ')}
        </Text>
        {media.overview && (
          <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            {media.overview}
          </Text>
        )}
        <View style={styles.chips}>
          <Action mode="contained" icon="play" onPress={() => onPlay(media)}>
            {media.position > 0 && !media.completed ? 'Resume · ' + duration(media.position) : 'Watch now'}
          </Action>
          <Action mode="outlined" icon={media.favorite ? 'heart' : 'heart-outline'} onPress={() => void favorite()}>
            {media.favorite ? 'Saved' : 'Favorite'}
          </Action>
          {media.position > 0 && (
            <Action mode="contained-tonal" onPress={() => onPlay({ ...media, position: 0, completed: false })}>
              Start over
            </Action>
          )}
        </View>
        <Action
          icon={media.completed ? 'check-circle' : 'check-circle-outline'}
          onPress={async () => {
            try {
              await updateProgress(session, media.id, {
                completed: !media.completed,
                position: media.completed ? 0 : media.duration,
              });
              onChange({
                ...media,
                completed: !media.completed,
                position: media.completed ? 0 : media.duration,
              });
            } catch (e) {
              onError((e as Error).message);
            }
          }}
        >
          {media.completed ? 'Mark unwatched' : 'Mark watched'}
        </Action>
        <List.Accordion
          title="Playback and file details"
          style={{ backgroundColor: expressiveColors.elevation.level2, borderRadius: 18 }}
          left={props => <List.Icon {...props} icon="file-video-outline" />}
        >
          <View style={{ gap: 14, padding: 12 }}>
            <View style={styles.chips}>
              <Chip icon="high-definition">{quality(media)}</Chip>
              {video?.hdr && <Chip>{video.hdr.toUpperCase()}</Chip>}
              <Chip>{(media.size / 1024 ** 3).toFixed(1)} GB</Chip>
            </View>
            {media.streams.map(s => (
              <List.Item
                key={s.index}
                title={`${s.codec.toUpperCase()}${s.profile ? ' · ' + s.profile : ''}`}
                description={
                  s.type === 'video'
                    ? `${s.width} × ${s.height} · ${s.bitDepth}-bit · ${Math.round(s.frameRate || 0)} fps`
                    : `${s.language || 'und'}${s.channels ? ' · ' + s.channels + ' channels' : ''}${s.title ? ' · ' + s.title : ''}`
                }
                left={props => (
                  <List.Icon
                    {...props}
                    icon={s.type === 'video' ? 'filmstrip' : s.type === 'audio' ? 'surround-sound' : 'subtitles-outline'}
                  />
                )}
              />
            ))}
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {(media.bitrate / 1e6).toFixed(1)} Mb/s source. Original playback preserves the file’s video and audio.
            </Text>
          </View>
        </List.Accordion>
        <MetadataCredits sources={media.metadataSources} onError={onError} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: 4, paddingTop: 6, paddingBottom: 14, gap: 14 },
  search: { backgroundColor: expressiveColors.elevation.level2, borderRadius: 9999 },
  heroCard: { width: '100%' },
  heroWrap: { height: 220, justifyContent: 'flex-end', padding: 20, backgroundColor: expressiveColors.elevation.level2 },
  heroCopy: { gap: 6 },
  eyebrow: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.8, color: expressiveColors.tertiary },
  shelf: { gap: 10 },
  shelfRow: { gap: 10, paddingVertical: 2 },
  continueText: { padding: 10, gap: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 },
  filterRow: { gap: 8, paddingVertical: 2 },
  grid: { padding: 12, paddingTop: 4 },
  quality: { position: 'absolute', top: 8, left: 8 },
  watched: { position: 'absolute', right: 10, top: 10, backgroundColor: '#0E0E14CC', borderRadius: 20, padding: 3 },
  cardText: { padding: 12, gap: 5, minHeight: 82 },
  detail: { padding: 20, paddingBottom: 40, gap: 22 },
  detailArtWrap: { borderRadius: 26, overflow: 'hidden' },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
