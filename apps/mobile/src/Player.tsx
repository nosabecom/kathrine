import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';
import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type AudioTrack, type SubtitleTrack, type VideoViewProps } from 'expo-video';
import { useKeepAwake } from 'expo-keep-awake';
import { ActivityIndicator, Appbar, Chip, Dialog, Text, useTheme } from 'react-native-paper';
import type { Media, PlaybackPlan, SubtitleInventory } from '../../../shared/types';
import { Action, isTV } from './components';
import { capabilities, request, updateProgress, type Session } from './api';
import { PlaybackProgress } from './playbackProgress';
import { TVControls } from './TVControls';
import { useSubtitleAppearance } from './useSubtitleAppearance';
import { SubtitleAppearance } from './SubtitleAppearance';
import { expressiveColors } from './theme';

type Playback = { plan: PlaybackPlan; url: string | null; sessionId?: string; offset: number; resumeAt: number; mimeType: string };

export function PlayerScreen({
  session,
  media,
  onPlayMedia,
  close,
  onPosition,
}: {
  session: Session;
  media: Media;
  onPlayMedia?: (next: Media) => void;
  close: () => void;
  onPosition: (position: number) => void;
}) {
  useKeepAwake();
  const theme = useTheme();
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [compatibility, setCompatibility] = useState(false);
  const [trackDialog, setTrackDialog] = useState<'audio' | 'subtitles' | 'info' | null>(null);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [nextEpisode, setNextEpisode] = useState<Media | null>(null);
  const { subtitleStyle } = useSubtitleAppearance();
  const [subtitleNotice, setSubtitleNotice] = useState('');
  const [subtitleSearch, setSubtitleSearch] = useState(false);
  const [providerConfigured, setProviderConfigured] = useState(false);

  const progress = useRef(new PlaybackProgress(media.completed ? 0 : media.position));
  const lastSave = useRef(0);
  const offset = useRef(0);
  const sessionId = useRef<string | undefined>(undefined);
  const resume = useRef(0);

  const player = useVideoPlayer(null, p => {
    p.timeUpdateEventInterval = 0;
    p.bufferOptions = {
      preferredForwardBufferDuration: 60,
      minBufferForPlayback: 2,
      maxBufferBytes: 96 * 1024 * 1024,
      prioritizeTimeOverSizeThreshold: false,
    };
    p.audioMixingMode = 'doNotMix';
    p.staysActiveInBackground = !isTV;
    p.showNowPlayingNotification = true;
  });

  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status, error: playError } = useEvent(player, 'statusChange', { status: player.status });

  const save = () => {
    const position = progress.current.checkpoint();
    if (position === null) return;
    lastSave.current = Date.now();
    onPosition(position);
    void updateProgress(session, media.id, { position }).catch(() => {});
  };

  useEventListener(player, 'timeUpdate', event => {
    if (progress.current.update(event.currentTime, offset.current) && Date.now() - lastSave.current > 10_000) save();
  });
  useEventListener(player, 'sourceLoad', event => {
    setAudioTracks(event.availableAudioTracks);
    setSubtitleTracks(event.availableSubtitleTracks);
    player.subtitleTrack = null;
    if (resume.current > 0) player.currentTime = resume.current;
    progress.current.sourceLoaded();
    player.timeUpdateEventInterval = 1;
    player.play();
  });
  useEventListener(player, 'availableSubtitleTracksChange', event => setSubtitleTracks(event.availableSubtitleTracks));
  useEventListener(player, 'playingChange', event => {
    if (!event.isPlaying) save();
  });

  useEffect(() => {
    progress.current = new PlaybackProgress(media.completed ? 0 : media.position);
    setNextEpisode(null);
    if (!media.series) return;
    let active = true;
    void request<{ next: Media | null }>(session, `/api/media/${media.id}/next`)
      .then(data => {
        if (active) setNextEpisode(data.next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [media.id, media.series, session.server]);

  useEffect(() => {
    let active = true;
    const startAt = progress.current.beginLoading();
    player.timeUpdateEventInterval = 0;
    setBusy(true);
    setError('');
    void (async () => {
      try {
        if (sessionId.current) {
          await request(session, '/api/playback/' + sessionId.current, 'DELETE');
          sessionId.current = undefined;
        }
        const caps = await capabilities(media);
        const [result, inventory] = await Promise.all([
          request<Playback>(session, `/api/media/${media.id}/playback`, 'POST', {
            capabilities: caps,
            allowCompatibility: compatibility,
            startAt,
          }),
          request<SubtitleInventory>(session, `/api/media/${media.id}/subtitles`).catch(() => null),
        ]);
        if (!active) {
          if (result.sessionId) void request(session, '/api/playback/' + result.sessionId, 'DELETE');
          return;
        }
        sessionId.current = result.sessionId;
        offset.current = result.offset || 0;
        resume.current = result.resumeAt || 0;
        setPlayback(result);
        setProviderConfigured(!!inventory?.providerConfigured);
        if (result.url) {
          await player.replaceAsync({
            uri: session.server + result.url,
            headers: { Authorization: 'Bearer ' + session.token },
            contentType: result.mimeType === 'application/x-mpegURL' ? 'hls' : 'progressive',
            metadata: { title: media.title, artist: media.series || 'Your Kathrine library' },
            subtitleTracks: (inventory?.tracks || [])
              .filter(track => track.source !== 'embedded')
              .map(track => ({
                id: track.id,
                uri: session.server + track.url + (track.url.includes('?') ? '&' : '?') + 'offset=' + (result.offset || 0),
                language: track.language,
                label: track.label,
                mimeType: 'text/vtt',
              })),
          });
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [media.id, compatibility, attempt]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        if (isTV) player.pause();
        save();
      }
    });
    return () => {
      subscription.remove();
      save();
      if (sessionId.current) void request(session, '/api/playback/' + sessionId.current, 'DELETE').catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (isTV && playback?.url && !error && status !== 'error') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [close, playback?.url, error, status]);

  const plan = playback?.plan;
  const fullscreenOptions: VideoViewProps['fullscreenOptions'] = {
    enable: true,
    orientation: isTV ? 'default' : 'landscape',
    autoExitOnRotate: false,
  };
  const FocusContainer = isTV ? TVFocusGuideView : View;
  const playbackLabel =
    plan?.mode === 'direct'
      ? 'Original playback'
      : plan?.mode === 'audio'
        ? 'Original video · Converted audio'
        : plan?.mode === 'remux'
          ? 'Original streams · New container'
          : 'Compatibility conversion';
  const failed = error || playError?.message;
  const playNext = nextEpisode && onPlayMedia ? () => onPlayMedia({ ...nextEpisode, position: 0 }) : undefined;

  const playbackInfo = (
    <>
      <Text variant="titleMedium">{playbackLabel}</Text>
      <Text variant="bodyMedium">{(media.bitrate / 1e6).toFixed(1)} Mb/s source · Device decoding</Text>
      {plan?.warnings.map((w, i) => (
        <Text key={i} variant="bodyMedium" style={{ color: theme.colors.tertiary }}>
          {w}
        </Text>
      ))}
      {playback?.sessionId && (
        <Text variant="bodyMedium">Seeking is available within the prepared compatibility segments.</Text>
      )}
    </>
  );

  return (
    <View style={styles.root}>
      {!isTV && (
        <Appbar.Header statusBarHeight={0} style={{ backgroundColor: expressiveColors.background }}>
          <Appbar.BackAction onPress={close} />
          <Appbar.Content title={media.title} />
          <Appbar.Action icon="music-note" accessibilityLabel="Audio tracks" onPress={() => setTrackDialog('audio')} />
          <Appbar.Action icon="subtitles-outline" accessibilityLabel="Subtitles" onPress={() => setTrackDialog('subtitles')} />
        </Appbar.Header>
      )}
      <View style={styles.stage}>
        {playback?.url && (
          <VideoView
            player={player}
            nativeControls={!isTV}
            contentFit="contain"
            style={styles.video}
            focusable={!isTV}
            allowsPictureInPicture={!isTV}
            fullscreenOptions={fullscreenOptions}
            subtitleStyle={subtitleStyle}
          />
        )}
        {(!playback?.url || failed) && (
          <View style={[styles.explanation, isTV && styles.tvExplanation]}>
            {busy ? (
              <>
                <ActivityIndicator size="large" />
                <Text variant="titleLarge">Opening {media.title}</Text>
              </>
            ) : (
              <>
                <Text variant="headlineMedium">{failed ? 'Playback interrupted' : 'This title needs another playback option'}</Text>
                <Text variant="bodyLarge" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
                  {failed || plan?.reasons.join('\n\n') || 'This device could not open the original stream.'}
                </Text>
                {plan?.warnings.map((w, i) => (
                  <Text key={i} variant="bodyMedium" style={{ color: theme.colors.tertiary, textAlign: 'center' }}>
                    {w}
                  </Text>
                ))}
                {failed && (
                  <Action mode="contained" icon="reload" onPress={() => setAttempt(n => n + 1)}>
                    Try again
                  </Action>
                )}
                {!compatibility && (
                  <>
                    <Text variant="bodyMedium" style={{ textAlign: 'center' }}>
                      Compatibility conversion may reduce picture quality or remove original audio features, including surround and Atmos metadata.
                    </Text>
                    <Action mode="outlined" icon="swap-horizontal" onPress={() => setCompatibility(true)}>
                      Allow compatibility conversion
                    </Action>
                  </>
                )}
                <Action mode="text" onPress={close}>
                  Back to library
                </Action>
              </>
            )}
          </View>
        )}
        {playback?.url && !failed && status === 'loading' && <ActivityIndicator size="large" style={styles.buffering} />}
        {isTV && playback?.url && !failed && (
          <TVControls
            player={player}
            media={media}
            offset={playback.offset || 0}
            blocked={!!trackDialog}
            nextEpisode={nextEpisode}
            onPlayNext={playNext}
            tracks={setTrackDialog}
            close={close}
          />
        )}
      </View>
      {!isTV && playback?.url && (
        <View style={styles.controls}>
          <View style={styles.transport}>
            <Action icon="rewind-10" onPress={() => player.seekBy(-10)}>
              10s
            </Action>
            <Action mode="contained" icon={isPlaying ? 'pause' : 'play'} onPress={() => (isPlaying ? player.pause() : player.play())}>
              {isPlaying ? 'Pause' : 'Play'}
            </Action>
            <Action icon="fast-forward-10" onPress={() => player.seekBy(10)}>
              10s
            </Action>
            {playNext && (
              <Action mode="contained-tonal" icon="skip-next" onPress={playNext}>
                Next
              </Action>
            )}
          </View>
          <View style={styles.info}>
            <Chip icon={plan?.videoPreserved ? 'shield-check-outline' : 'swap-horizontal'}>{playbackLabel}</Chip>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {(media.bitrate / 1e6).toFixed(1)} Mb/s source · Device decoding
            </Text>
          </View>
          {plan?.warnings.map((w, i) => (
            <Text key={i} variant="bodySmall" style={{ color: theme.colors.tertiary }}>
              {w}
            </Text>
          ))}
        </View>
      )}
      {/* A native modal owns TV focus and Back, including the native video controls below it. */}
      {!!trackDialog && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setTrackDialog(null)}>
          <FocusContainer
            style={{ flex: 1, backgroundColor: '#00000088' }}
            {...(isTV ? { autoFocus: true, trapFocusUp: true, trapFocusDown: true, trapFocusLeft: true, trapFocusRight: true } : {})}
          >
            <Dialog
              visible
              dismissable={!isTV}
              onDismiss={() => setTrackDialog(null)}
              style={{ maxWidth: 560, width: '85%', maxHeight: '85%', alignSelf: 'center', borderRadius: 28 }}
            >
              <Dialog.Title>
                {trackDialog === 'audio' ? 'Audio tracks' : trackDialog === 'info' ? 'Playback information' : 'Subtitles'}
              </Dialog.Title>
              <Dialog.ScrollArea>
                <ScrollView contentContainerStyle={{ paddingVertical: 16, gap: 12 }}>
                  {trackDialog === 'info' ? (
                    playbackInfo
                  ) : (
                    <>
                      {trackDialog === 'subtitles' && (
                        <Action
                          mode={player.subtitleTrack === null ? 'contained-tonal' : 'text'}
                          icon={player.subtitleTrack === null ? 'check' : undefined}
                          onPress={() => {
                            player.subtitleTrack = null;
                            setTrackDialog(null);
                          }}
                        >
                          Off
                        </Action>
                      )}
                      {trackDialog === 'subtitles' && (
                        <>
                          <SubtitleAppearance mode="button" onError={setSubtitleNotice} />
                          {session.user.admin && providerConfigured && (
                            <Action
                              icon="download"
                              disabled={subtitleSearch}
                              loading={subtitleSearch}
                              onPress={() => {
                                setSubtitleSearch(true);
                                void request(session, `/api/media/${media.id}/subtitles/fetch`, 'POST', {})
                                  .then(() =>
                                    setSubtitleNotice('Searching for a release match. New subtitles become available when you reopen this title.')
                                  )
                                  .catch(e => setSubtitleNotice(e.message))
                                  .finally(() => setSubtitleSearch(false));
                              }}
                            >
                              Find English subtitles
                            </Action>
                          )}
                          {!!subtitleNotice && <Text variant="bodyMedium">{subtitleNotice}</Text>}
                        </>
                      )}
                      {(trackDialog === 'audio' ? audioTracks : subtitleTracks).map((track, index) => {
                        const selected = (trackDialog === 'audio' ? player.audioTrack : player.subtitleTrack)?.id === track.id;
                        return (
                          <Action
                            key={track.id || String(index)}
                            mode={selected ? 'contained-tonal' : 'text'}
                            icon={selected ? 'check' : undefined}
                            onPress={() => {
                              if (trackDialog === 'audio') player.audioTrack = track as AudioTrack;
                              else player.subtitleTrack = track as SubtitleTrack;
                              setTrackDialog(null);
                            }}
                          >
                            {[track.name, track.label, track.language].find(
                              value => value && !['und', 'unknown'].includes(value.toLowerCase())
                            ) || `${trackDialog === 'audio' ? 'Audio' : 'Subtitle'} track ${index + 1}`}
                          </Action>
                        );
                      })}
                      {!(trackDialog === 'audio' ? audioTracks : subtitleTracks).length && (
                        <Text variant="bodyMedium">
                          {trackDialog === 'audio'
                            ? 'No selectable audio tracks are available yet.'
                            : 'This file has no selectable subtitle tracks.'}
                        </Text>
                      )}
                    </>
                  )}
                </ScrollView>
              </Dialog.ScrollArea>
              <Dialog.Actions>
                <Action onPress={() => setTrackDialog(null)}>Done</Action>
              </Dialog.Actions>
            </Dialog>
          </FocusContainer>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  stage: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  video: { width: '100%', height: '100%' },
  explanation: { maxWidth: 650, padding: 24, gap: 20, alignItems: 'center' },
  tvExplanation: {
    position: 'absolute',
    backgroundColor: '#181822F5',
    padding: 32,
    borderRadius: 28,
    gap: 16,
  },
  buffering: { position: 'absolute' },
  controls: { padding: 16, gap: 12, backgroundColor: expressiveColors.elevation.level1 },
  transport: { flexDirection: 'row', justifyContent: 'center', gap: 10, flexWrap: 'wrap' },
  info: { flexDirection: 'row', gap: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' },
});
