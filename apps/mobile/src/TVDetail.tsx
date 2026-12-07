import { Image, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Chip, List, Text } from 'react-native-paper';
import type { Media } from '../../../shared/types';
import { updateProgress, type Session } from './api';
import { Action } from './components';
import { artwork, duration, MetadataCredits, quality } from './mediaDisplay';
import { expressiveColors } from './theme';

export function TVDetail({
  session,
  media,
  onPlay,
  onChange,
  onError,
}: {
  session: Session;
  media: Media;
  onPlay: (media: Media) => void;
  onChange: (media: Media) => void;
  onError: (message: string) => void;
}) {
  const video = media.streams.find(stream => stream.type === 'video');
  const resume = media.position > 0 && !media.completed;

  async function favorite() {
    try {
      await updateProgress(session, media.id, { favorite: !media.favorite });
      onChange({ ...media, favorite: !media.favorite });
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <TVFocusGuideView autoFocus style={{ flex: 1 }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Image
            source={artwork(session, media.id, media.series ? 'still' : 'backdrop', media.artworkVersion)}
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
            colors={['transparent', 'rgba(14,14,20,0.94)']}
            start={{ x: 0.5, y: 0.25 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heading}>
            <Text style={styles.eyebrow}>
              {media.series
                ? `${media.series.toUpperCase()} / SEASON ${media.season ?? '—'} / EPISODE ${media.episode ?? '—'}`
                : 'YOUR COLLECTION / FILM'}
            </Text>
            <Text style={styles.title}>{media.title}</Text>
            <Text style={styles.meta}>
              {[media.year, duration(media.duration), ...(media.genres || []).slice(0, 3)].filter(Boolean).join(' · ')}
            </Text>
            <View style={styles.row}>
              <Chip compact>{quality(media)}</Chip>
              {video?.hdr && <Chip compact>{video.hdr.toUpperCase()}</Chip>}
              {media.completed && (
                <Chip compact icon="check">
                  Watched
                </Chip>
              )}
            </View>
            {!!media.overview && (
              <Text numberOfLines={3} style={styles.overview}>
                {media.overview}
              </Text>
            )}
            <View style={styles.row}>
              <Action preferred mode="contained" icon="play" onPress={() => onPlay(media)}>
                {resume ? `Resume from ${duration(media.position)}` : 'Watch now'}
              </Action>
              {resume && (
                <Action mode="contained-tonal" icon="restart" onPress={() => onPlay({ ...media, position: 0, completed: false })}>
                  Start over
                </Action>
              )}
              <Action mode="outlined" icon={media.favorite ? 'heart' : 'heart-outline'} onPress={() => void favorite()}>
                {media.favorite ? 'In favorites' : 'Favorite'}
              </Action>
              <Action
                mode="outlined"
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
            </View>
          </View>
        </View>

        <List.Accordion
          title="Playback & original file details"
          style={styles.details}
          left={props => <List.Icon {...props} icon="information-outline" />}
        >
          <View style={styles.fileInfo}>
            <Text style={styles.meta}>
              {(media.size / 1024 ** 3).toFixed(1)} GB · {(media.bitrate / 1e6).toFixed(1)} Mb/s · {media.container.toUpperCase()}
            </Text>
            <Text style={styles.overview}>
              Playback uses the original video and audio whenever this device supports them. Conversion requires your permission.
            </Text>
            {media.streams.map(stream => (
              <List.Item
                key={stream.index}
                title={`${stream.codec.toUpperCase()}${stream.title ? ' · ' + stream.title : ''}`}
                description={
                  stream.type === 'video'
                    ? `${stream.width} × ${stream.height} · ${stream.bitDepth}-bit`
                    : [stream.language, stream.channels ? `${stream.channels} channels` : null].filter(Boolean).join(' · ')
                }
                left={props => (
                  <List.Icon
                    {...props}
                    icon={stream.type === 'video' ? 'filmstrip' : stream.type === 'audio' ? 'surround-sound' : 'subtitles-outline'}
                  />
                )}
              />
            ))}
          </View>
        </List.Accordion>
        <MetadataCredits sources={media.metadataSources} onError={onError} />
      </ScrollView>
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 28, paddingBottom: 44, gap: 22 },
  hero: {
    minHeight: 360,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: expressiveColors.elevation.level2,
    justifyContent: 'flex-end',
    padding: 34,
  },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8, color: expressiveColors.tertiary },
  heading: { maxWidth: '72%', gap: 12 },
  title: { fontSize: 36, fontWeight: '800', color: expressiveColors.onSurface, lineHeight: 40 },
  meta: { fontSize: 13.5, color: expressiveColors.onSurfaceVariant, lineHeight: 20 },
  overview: { fontSize: 15, lineHeight: 23, color: expressiveColors.onSurfaceVariant },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  details: { backgroundColor: expressiveColors.elevation.level2, borderRadius: 20 },
  fileInfo: { padding: 16, gap: 12 },
});
