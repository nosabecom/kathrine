import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Chip, Icon, ProgressBar, Text, useTheme } from 'react-native-paper';
import type { Media, SeriesDetail, SeriesSummary } from '../../../shared/types';
import { request, type Session } from './api';
import { Action, FocusCard, isTV } from './components';
import { artwork, duration, MetadataCredits } from './mediaDisplay';
import { expressiveColors } from './theme';

export function SeriesScreen({
  session,
  series,
  revision,
  season,
  onSeason,
  onSelect,
  onPlay,
  onRefresh,
  onError,
  initialFocus,
}: {
  session: Session;
  series: SeriesSummary;
  revision: number;
  season: string | undefined;
  onSeason: (value: string) => void;
  onSelect: (media: Media) => void;
  onPlay: (media: Media) => void;
  onRefresh?: () => void;
  onError: (message: string) => void;
  initialFocus?: string;
}) {
  const theme = useTheme();
  const [detail, setDetail] = useState<SeriesDetail | null>(null);
  const [busy, setBusy] = useState(true);
  const [batchBusy, setBatchBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      const value = await request<SeriesDetail>(session, `/api/series/${series.id}`);
      setDetail(value);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    setBusy(true);
    void request<SeriesDetail>(session, `/api/series/${series.id}`)
      .then(value => {
        if (active) setDetail(value);
      })
      .catch(e => {
        if (active) onError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [series.id, revision, session.server]);

  if (!detail) {
    return (
      <View style={{ padding: 40 }}>
        {busy ? (
          <ActivityIndicator size="large" />
        ) : (
          <Action onPress={() => onError('Return to your library and reopen this series to retry.')}>Series unavailable</Action>
        )}
      </View>
    );
  }

  const current =
    detail.seasons.find(s => String(s.number) === season) ||
    detail.seasons.find(s => s.number === detail.continueEpisode?.season) ||
    detail.seasons[0];
  const next = detail.continueEpisode;
  const restoreEpisode = detail.seasons.some(s => s.episodes.some(media => media.id === initialFocus));
  const seasonAllWatched = current.episodes.length > 0 && current.episodes.every(ep => ep.completed);

  async function markSeason(completed: boolean) {
    if (!detail) return;
    setBatchBusy(true);
    try {
      await request(session, `/api/series/${detail.id}/progress`, 'PUT', { completed, season: current.number });
      await load();
      onRefresh?.();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBatchBusy(false);
    }
  }

  const Container = isTV ? TVFocusGuideView : View;
  return (
    <Container style={{ flex: 1 }} {...(isTV ? { autoFocus: true } : {})}>
      <ScrollView showsVerticalScrollIndicator={!isTV} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Image
            source={artwork(session, detail.imageMediaId, 'backdrop', detail.artworkVersion)}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(14,14,20,0.96)', 'rgba(14,14,20,0.72)', 'rgba(14,14,20,0.22)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['transparent', 'rgba(14,14,20,0.95)']}
            start={{ x: 0.5, y: 0.2 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroHeading}>
            <Text style={styles.eyebrow}>TV SERIES{detail.year ? ' · ' + detail.year : ''}</Text>
            <Text variant="headlineLarge" style={{ fontWeight: '800', fontSize: isTV ? 36 : 30 }}>
              {detail.title}
            </Text>
            {!!detail.genres?.length && (
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {detail.genres.join(' · ')}
              </Text>
            )}
            <View style={styles.row}>
              <Chip compact icon="television">
                {detail.seasonCount} seasons
              </Chip>
              <Chip compact>{detail.episodeCount} episodes</Chip>
              {detail.completedEpisodes > 0 && (
                <Chip compact icon="check">
                  {detail.completedEpisodes} watched
                </Chip>
              )}
            </View>
            {detail.overview && (
              <Text variant="bodyLarge" numberOfLines={isTV ? 3 : 4} style={{ color: theme.colors.onSurfaceVariant }}>
                {detail.overview}
              </Text>
            )}
            <View style={styles.row}>
              {next && (
                <Action preferred={!restoreEpisode} mode="contained" icon="play" onPress={() => onPlay(next)}>
                  {next.position > 0 ? 'Resume' : 'Continue'} · S{next.season ?? '?'}E{next.episode ?? '?'}
                  {next.position > 0 ? ' · ' + duration(next.position) : ''}
                </Action>
              )}
              <Action
                preferred={isTV && !next && !restoreEpisode}
                mode="contained-tonal"
                icon="restart"
                onPress={() => onPlay({ ...detail.firstEpisode, position: 0, completed: false })}
              >
                Start from beginning
              </Action>
            </View>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, { flexWrap: 'nowrap' }]}>
          {detail.seasons.map(s => (
            <Action
              key={String(s.number)}
              mode={current.number === s.number ? 'contained-tonal' : 'outlined'}
              onPress={() => onSeason(String(s.number))}
            >
              {s.title}
            </Action>
          ))}
        </ScrollView>

        <View style={styles.seasonHeading}>
          {!isTV && (
            <Image
              source={artwork(session, current.imageMediaId || current.episodes[0].id, 'season', detail.artworkVersion)}
              style={{ width: 68, aspectRatio: 2 / 3, borderRadius: 14, backgroundColor: theme.colors.surfaceVariant }}
            />
          )}
          <View style={{ flex: 1, minWidth: 165, gap: 4 }}>
            <Text variant="titleLarge" style={{ fontWeight: '800' }}>
              {current.title}
            </Text>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {current.episodes.length} episodes · {current.episodes.filter(e => e.completed).length} watched
            </Text>
          </View>
          <Action mode="outlined" icon="check-all" loading={batchBusy} disabled={batchBusy} onPress={() => void markSeason(!seasonAllWatched)}>
            {seasonAllWatched ? 'Mark unwatched' : 'Mark season watched'}
          </Action>
        </View>

        {current.episodes.map(media => (
          <FocusCard
            key={media.id}
            preferred={initialFocus === media.id}
            label={`Episode ${media.episode ?? '?'} · ${media.title}${media.completed ? ' · Watched' : media.position > 0 ? ' · Resume ' + duration(media.position) : ''}`}
            onPress={() => onSelect(media)}
          >
            <View style={styles.episode}>
              <Image
                source={artwork(session, media.id, 'still', media.artworkVersion)}
                style={{ width: isTV ? 210 : 116, aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: theme.colors.surfaceVariant }}
              />
              <View style={{ flex: 1, gap: 6 }}>
                <Text variant="labelLarge" style={{ color: theme.colors.primary, fontWeight: '800' }}>
                  EPISODE {media.episode ?? '—'}
                </Text>
                <Text variant={isTV ? 'titleLarge' : 'titleMedium'} style={{ fontWeight: '700' }}>
                  {media.title}
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {duration(media.duration)}
                  {media.completed ? ' · Watched' : media.position > 0 ? ' · Resume ' + duration(media.position) : ''}
                </Text>
                {media.overview && (
                  <Text variant="bodyMedium" numberOfLines={isTV ? 2 : 3} style={{ color: theme.colors.onSurfaceVariant }}>
                    {media.overview}
                  </Text>
                )}
                {media.position > 0 && !media.completed && (
                  <ProgressBar progress={Math.min(1, media.position / media.duration)} color={theme.colors.primary} style={{ height: 4 }} />
                )}
              </View>
              <Icon source={media.completed ? 'check-circle' : 'chevron-right'} size={26} color={theme.colors.primary} />
            </View>
          </FocusCard>
        ))}
        <MetadataCredits sources={detail.metadataSources} onError={onError} />
      </ScrollView>
    </Container>
  );
}

const styles = StyleSheet.create({
  content: { padding: isTV ? 28 : 18, paddingBottom: 44, gap: 20 },
  hero: {
    minHeight: isTV ? 340 : 280,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: expressiveColors.elevation.level2,
    justifyContent: 'flex-end',
    padding: isTV ? 34 : 22,
  },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8, color: expressiveColors.tertiary },
  heroHeading: { gap: 10, maxWidth: isTV ? '72%' : '100%' },
  seasonHeading: { flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  episode: { padding: 14, flexDirection: 'row', gap: 16, alignItems: 'center' },
});
