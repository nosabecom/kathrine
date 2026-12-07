import { useEffect, useState } from 'react';
import { ActivityIndicator, Appbar, BottomNavigation, Icon, PaperProvider, Snackbar, Text } from 'react-native-paper';
import { BackHandler, Platform, Pressable, StyleSheet, TVFocusGuideView, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { Media, SeriesSummary } from '../../../shared/types';
import { restoreSession, saveSession, request, type Session } from './api';
import { expressiveColors, theme } from './theme';
import { isTV } from './components';
import { Login } from './Login';
import { LibraryScreen, DetailScreen } from './Library';
import { SeriesScreen } from './Series';
import { SettingsScreen } from './Settings';
import { PlayerScreen } from './Player';

const routes = [
  { key: 'all', title: 'Discover', focusedIcon: 'home', unfocusedIcon: 'home-outline' },
  { key: 'movies', title: 'Movies', focusedIcon: 'movie', unfocusedIcon: 'movie-outline' },
  { key: 'shows', title: 'TV', focusedIcon: 'television' },
  { key: 'favorites', title: 'Favorites', focusedIcon: 'heart', unfocusedIcon: 'heart-outline' },
  { key: 'settings', title: 'Settings', focusedIcon: 'cog', unfocusedIcon: 'cog-outline' },
];

function TVNavigation({ index, navigate }: { index: number; navigate: (index: number) => void }) {
  const [focused, setFocused] = useState<number | null>(null);
  return (
    <TVFocusGuideView autoFocus trapFocusUp trapFocusDown style={styles.rail}>
      <View style={styles.railBadge}>
        <Text style={styles.railBrand}>K</Text>
      </View>
      <View style={styles.railLinks}>
        {routes.map((route, i) => (
          <Pressable
            key={route.key}
            focusable
            hasTVPreferredFocus={index === i}
            accessibilityRole="tab"
            accessibilityLabel={route.title}
            accessibilityState={{ selected: index === i }}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused(null)}
            onPress={() => navigate(i)}
            style={[styles.navItem, index === i && styles.navActive, focused === i && styles.navFocused]}
          >
            <Icon
              source={index === i ? route.focusedIcon : route.unfocusedIcon || route.focusedIcon}
              size={24}
              color={
                focused === i
                  ? expressiveColors.onPrimary
                  : index === i
                    ? expressiveColors.primary
                    : expressiveColors.onSurfaceVariant
              }
            />
            <Text style={[styles.navLabel, index === i && styles.navLabelActive, focused === i && { color: expressiveColors.onPrimary }]}>
              {route.title}
            </Text>
          </Pressable>
        ))}
      </View>
    </TVFocusGuideView>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Media | null>(null);
  const [playing, setPlaying] = useState<Media | null>(null);
  const [series, setSeries] = useState<SeriesSummary | null>(null);
  const [season, setSeason] = useState<string | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [lastTitle, setLastTitle] = useState<string | undefined>();
  const [lastEpisode, setLastEpisode] = useState<string | undefined>();

  useEffect(() => {
    void restoreSession()
      .then(setSession)
      .catch(e => setNotice(e.message))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (playing) return false; // The player handles dismissing controls before leaving playback.
      if (selected) {
        setSelected(null);
        return true;
      }
      if (series) {
        setSeries(null);
        setSeason(undefined);
        return true;
      }
      if (index !== 0) {
        setIndex(0);
        return true;
      }
      return false;
    });
    return () => listener.remove();
  }, [playing, selected, series, index]);

  async function login(value: Session) {
    await saveSession(value);
    setSession(value);
  }

  async function logout() {
    if (session) {
      try {
        await request(session, '/api/auth/logout', 'POST', {});
      } catch {
        // Local sign-out still works when the server cannot be reached.
      }
    }
    await saveSession(null);
    setSession(null);
    setSelected(null);
    setSeries(null);
    setSeason(undefined);
    setPlaying(null);
  }

  const navigation = (value: number) => {
    if (value !== index) setLastTitle(undefined);
    setIndex(value);
    setSelected(null);
    setSeries(null);
    setSeason(undefined);
  };

  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <StatusBar style="light" hidden={isTV} />
        <SafeAreaView style={styles.safe} edges={isTV ? [] : ['top', 'left', 'right']}>
          {!ready ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" />
              <Text variant="headlineSmall">Opening your cinema</Text>
            </View>
          ) : !session ? (
            <Login onLogin={login} onError={setNotice} />
          ) : playing ? (
            <PlayerScreen
              session={session}
              media={playing}
              onPlayMedia={next => {
                setSelected(next);
                setPlaying(next);
              }}
              onPosition={position =>
                setSelected(current =>
                  current?.id === playing.id
                    ? { ...current, position, completed: current.duration > 0 && position / current.duration >= 0.95 }
                    : current
                )
              }
              close={() => {
                setPlaying(null);
                setRevision(n => n + 1);
              }}
            />
          ) : (
            <>
              {!isTV && (
                <Appbar.Header statusBarHeight={0} mode="center-aligned" style={{ backgroundColor: expressiveColors.background }}>
                  {(selected || series) && (
                    <Appbar.BackAction
                      onPress={() => {
                        if (selected) setSelected(null);
                        else {
                          setSeries(null);
                          setSeason(undefined);
                        }
                      }}
                    />
                  )}
                  <Appbar.Content title={selected?.title || series?.title || 'Kathrine'} titleStyle={{ fontWeight: '800' }} />
                  <Appbar.Action icon="server-network" accessibilityLabel="Server connection" onPress={() => navigation(4)} />
                </Appbar.Header>
              )}
              <View style={styles.body}>
                {isTV && <TVNavigation index={index} navigate={navigation} />}
                <View style={styles.screen}>
                  {selected ? (
                    <DetailScreen
                      session={session}
                      media={selected}
                      onPlay={setPlaying}
                      onChange={m => {
                        setSelected(m);
                        setRevision(n => n + 1);
                      }}
                      onError={setNotice}
                    />
                  ) : series ? (
                    <SeriesScreen
                      session={session}
                      series={series}
                      revision={revision}
                      season={season}
                      onSeason={setSeason}
                      onSelect={media => {
                        setLastEpisode(media.id);
                        setSelected(media);
                      }}
                      onPlay={m => {
                        setLastEpisode(m.id);
                        setSeason(String(m.season ?? null));
                        setSelected(m);
                        setPlaying(m);
                      }}
                      onRefresh={() => setRevision(n => n + 1)}
                      onError={setNotice}
                      initialFocus={lastEpisode}
                    />
                  ) : routes[index].key === 'settings' ? (
                    <SettingsScreen session={session} logout={logout} onError={setNotice} />
                  ) : (
                    <LibraryScreen
                      key={routes[index].key}
                      session={session}
                      view={routes[index].key}
                      revision={revision}
                      onSelect={media => {
                        setLastTitle(media.id);
                        setSelected(media);
                      }}
                      onSeries={value => {
                        setLastTitle(value.id);
                        setLastEpisode(undefined);
                        setSeries(value);
                        setSeason(undefined);
                      }}
                      onError={setNotice}
                      initialFocus={lastTitle}
                    />
                  )}
                </View>
              </View>
              {!isTV && (
                <BottomNavigation.Bar
                  navigationState={{ index, routes }}
                  onTabPress={({ route }) => navigation(routes.indexOf(route))}
                  renderIcon={({ route, color, focused }) => (
                    <Icon source={focused ? route.focusedIcon : route.unfocusedIcon || route.focusedIcon} color={color} size={24} />
                  )}
                  getLabelText={({ route }) => route.title}
                  style={{ backgroundColor: expressiveColors.elevation.level1 }}
                  activeIndicatorStyle={{ backgroundColor: expressiveColors.secondaryContainer }}
                  activeColor={expressiveColors.primary}
                  inactiveColor={expressiveColors.onSurfaceVariant}
                />
              )}
            </>
          )}
          <Snackbar
            visible={!!notice}
            onDismiss={() => setNotice('')}
            duration={6500}
            action={{ label: 'Dismiss', onPress: () => setNotice('') }}
          >
            {notice}
          </Snackbar>
        </SafeAreaView>
      </PaperProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: expressiveColors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 },
  body: { flex: 1, flexDirection: 'row' },
  screen: { flex: 1 },
  rail: {
    width: 102,
    paddingHorizontal: 10,
    paddingTop: 26,
    paddingBottom: 18,
    backgroundColor: expressiveColors.elevation.level1,
    borderRightWidth: 1,
    borderRightColor: '#FFFFFF0E',
    alignItems: 'center',
  },
  railBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: expressiveColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  railBrand: { fontSize: 24, fontWeight: '900', color: expressiveColors.onPrimary },
  railLinks: { gap: 10, width: '100%' },
  navItem: {
    height: 62,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  navActive: { backgroundColor: expressiveColors.secondaryContainer },
  navFocused: { backgroundColor: expressiveColors.primary, borderColor: expressiveColors.onSurface },
  navLabel: { fontSize: 10.5, fontWeight: '700', color: expressiveColors.onSurfaceVariant },
  navLabelActive: { color: expressiveColors.onSurface },
});
