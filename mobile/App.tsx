import { StatusBar } from 'expo-status-bar';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useFonts } from 'expo-font';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { PlayfairDisplay_600SemiBold } from '@expo-google-fonts/playfair-display';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ActivityIndicator,
  Alert,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  apiRequest,
  authenticate as authenticateApi,
  AuthSession,
  clearAuthSession,
  restoreAuthSession,
  resolveApiUrl,
  SessionExpiredError,
} from './src/services/api';
import { DoublyLinkedList, DoublyLinkedListNode } from './src/utils/DoublyLinkedList';
import { useThemeStore } from './src/store/useThemeStore';

const LazyGoogleSignInButton = lazy(
  () => import('./src/components/GoogleSignInButton')
);

type Tab = 'player' | 'playlists';

type Song = {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration?: number;
  signedUrl: string;
};

type Playlist = {
  id: string;
  name: string;
  songs: Song[];
  stackOrder: number;
};

const AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/x-mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
]);

const ARTWORK_VISUALIZER_COLORS = [
  '#FF5E6C',
  '#FF9F43',
  '#FFD166',
  '#A3D65C',
  '#35C9A5',
  '#39B8E8',
  '#6478FF',
  '#C66BFF',
];
const ARTWORK_RING_SEGMENT_COUNT = 48;

function isSupportedAudioFile(file: DocumentPicker.DocumentPickerAsset): boolean {
  return (
    /\.(mp3|m4a)$/i.test(file.name) ||
    (file.mimeType != null && AUDIO_MIME_TYPES.has(file.mimeType.toLowerCase()))
  );
}

type Palette = {
  background: string;
  surface: string;
  elevated: string;
  text: string;
  secondary: string;
  muted: string;
  border: string;
  accent: string;
  accentText: string;
  danger: string;
  artwork: string;
};

const NIGHT: Palette = {
  background: '#0B0D10',
  surface: '#12161A',
  elevated: '#1A2024',
  text: '#F3F2EC',
  secondary: '#C8C9C1',
  muted: '#858B88',
  border: '#292F31',
  accent: '#D5F277',
  accentText: '#1C2610',
  danger: '#F0958B',
  artwork: '#303D27',
};

const DAY: Palette = {
  background: '#F3F1E9',
  surface: '#FCFBF7',
  elevated: '#E8E6DC',
  text: '#20231F',
  secondary: '#555C54',
  muted: '#777E75',
  border: '#D9D7CC',
  accent: '#4C672C',
  accentText: '#FFFFFF',
  danger: '#A8463C',
  artwork: '#263A35',
};

const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export default function App() {
  const isNight = useThemeStore((state) => state.isNight);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);
  const [fontsLoaded, fontError] = useFonts({
    ManropeRegular: Manrope_400Regular,
    ManropeMedium: Manrope_500Medium,
    ManropeSemiBold: Manrope_600SemiBold,
    ManropeBold: Manrope_700Bold,
    PlayfairDisplay: PlayfairDisplay_600SemiBold,
  });
  const [tab, setTab] = useState<Tab>('player');
  const [tabContentWidth, setTabContentWidth] = useState(0);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [signedInName, setSignedInName] = useState('');
  const [signedInEmail, setSignedInEmail] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [playbackList, setPlaybackList] = useState<DoublyLinkedList<Song>>(
    () => new DoublyLinkedList<Song>()
  );
  const [currentNode, setCurrentNode] = useState<DoublyLinkedListNode<Song> | null>(null);
  const [createName, setCreateName] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadAlbum, setUploadAlbum] = useState('');
  const [uploadGenre, setUploadGenre] = useState('');
  const [uploadFile, setUploadFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploadPlaylistId, setUploadPlaylistId] = useState('');
  const [songToAdd, setSongToAdd] = useState<Song | null>(null);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [progressWidth, setProgressWidth] = useState(0);
  const [artworkSize, setArtworkSize] = useState({ width: 0, height: 0 });
  const palette = isNight ? NIGHT : DAY;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const upcomingNodes = playbackList.getNextNodes(currentNode, 3);

  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);
  const playButtonPulse = useRef(new Animated.Value(1)).current;
  const playButtonPressScale = useRef(new Animated.Value(1)).current;
  const artworkRingPulse = useRef(new Animated.Value(0)).current;
  const artworkVisualizerOpacity = useRef(new Animated.Value(0)).current;
  const artworkVisualizerBars = useRef(
    Array.from(
      { length: ARTWORK_VISUALIZER_COLORS.length * 3 },
      () => new Animated.Value(0.35)
    )
  ).current;
  const previousButtonScale = useRef(new Animated.Value(1)).current;
  const nextButtonScale = useRef(new Animated.Value(1)).current;
  const addTrackButtonScale = useRef(new Animated.Value(1)).current;
  const shuffleButtonScale = useRef(new Animated.Value(1)).current;
  const shuffleIconRotation = useRef(new Animated.Value(0)).current;
  const tabPager = useRef<ScrollViewInstance | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  const artworkRingScale = artworkRingPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.1],
  });
  const artworkRingOpacity = artworkRingPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 0.3],
  });
  const changeTab = useCallback((nextTab: Tab) => {
    if (tab === nextTab) return;

    setTab(nextTab);
    tabPager.current?.scrollTo({
      x: nextTab === 'playlists' ? tabContentWidth || windowWidth : 0,
      y: 0,
      animated: true,
    });
  }, [tab, tabContentWidth, windowWidth]);
  const syncTabWithPager = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const pageWidth = tabContentWidth || windowWidth;
    const pageIndex = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    setTab(pageIndex === 0 ? 'player' : 'playlists');
  }, [tabContentWidth, windowWidth]);
  useEffect(() => {
    const peakScale = playerStatus.playing ? 1.055 : 1.018;
    const pulseDuration = playerStatus.playing ? 720 : 1500;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(playButtonPulse, {
          toValue: peakScale,
          duration: pulseDuration,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(playButtonPulse, {
          toValue: 1,
          duration: pulseDuration,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [playButtonPulse, playerStatus.playing]);

  useEffect(() => {
    if (!playerStatus.playing) {
      const settle = Animated.timing(artworkRingPulse, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });
      settle.start();
      return () => settle.stop();
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(artworkRingPulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(artworkRingPulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [artworkRingPulse, playerStatus.playing]);

  useEffect(() => {
    if (!playerStatus.playing) return;

    const animations = artworkVisualizerBars.map((bar, index) => {
      const pulseDuration = 440 + (index % 5) * 55;
      const restingHeight = 0.25 + ((index * 3) % 4) * 0.1;
      const peakHeight = 0.65 + ((index * 7) % 8) * 0.12;

      return Animated.loop(
        Animated.sequence([
          Animated.delay((index % 8) * 40),
          Animated.timing(bar, {
            toValue: peakHeight,
            duration: pulseDuration / 2,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(bar, {
            toValue: restingHeight,
            duration: pulseDuration / 2,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
    });
    const visualizer = Animated.parallel(animations);
    visualizer.start();
    return () => visualizer.stop();
  }, [artworkVisualizerBars, playerStatus.playing]);

  useEffect(() => {
    const fade = Animated.timing(artworkVisualizerOpacity, {
      toValue: playerStatus.playing ? 1 : 0,
      duration: 520,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [artworkVisualizerOpacity, playerStatus.playing]);

  useEffect(() => {
    let active = true;
    restoreAuthSession()
      .then((savedSession) => {
        if (active) setSession(savedSession);
      })
      .catch((error: unknown) => {
        if (active) setAuthError(errorMessage(error, 'Could not restore your sign-in.'));
      })
      .finally(() => {
        if (active) setRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    void refreshLibrary();
  }, [session]);

  useEffect(() => {
    if (!session || !searchOpen) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await apiRequest<{ songs: Song[] }>(
          `/api/songs/search?q=${encodeURIComponent(searchText.trim())}&limit=30`
        );
        if (active) setSongs(result.songs);
      } catch (error) {
        if (active) handleRequestError(error);
      }
    }, searchText.trim() ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchText, searchOpen, session]);

  useEffect(() => {
    if (!currentSong || !playerStatus.didJustFinish) return;
    playAdjacent('next');
  }, [playerStatus.didJustFinish]);

  function handleRequestError(error: unknown) {
    if (error instanceof SessionExpiredError) {
      setSession(null);
      setAuthError(error.message);
      return;
    }
    setNotice(errorMessage(error, 'Something went wrong. Please try again.'));
  }

  async function refreshLibrary() {
    try {
      const [playlistResult, profileResult] = await Promise.all([
        apiRequest<{ playlists: Playlist[] }>('/api/playlists'),
        apiRequest<{ user: { username?: string; email?: string } }>('/api/auth/me'),
      ]);
      setPlaylists(playlistResult.playlists);
      setSignedInName(profileResult.user.username || profileResult.user.email || '');
      setSignedInEmail(profileResult.user.email || '');
      setNotice('');
    } catch (error) {
      handleRequestError(error);
    }
  }

  async function finishAuthentication(
    path: '/api/auth/login' | '/api/auth/register' | '/api/auth/google',
    body: Record<string, string>
  ) {
    setAuthBusy(true);
    setAuthError('');
    try {
      const nextSession = await authenticateApi(path, body);
      setSession(nextSession);
      setPassword('');
      changeTab('player');
    } catch (error) {
      setAuthError(errorMessage(error, 'Could not sign in.'));
    } finally {
      setAuthBusy(false);
    }
  }

  function signIn() {
    if (authMode === 'login') {
      if (!identifier.trim() || !password) {
        setAuthError('Enter your username or email and password.');
        return;
      }
      void finishAuthentication('/api/auth/login', {
        identifier: identifier.trim(),
        password,
      });
      return;
    }
    if (username.trim().length < 3 || !email.trim() || password.length < 8) {
      setAuthError('Use a username with 3+ characters, a valid email, and a password with 8+ characters.');
      return;
    }
    void finishAuthentication('/api/auth/register', {
      username: username.trim(),
      email: email.trim(),
      password,
    });
  }

  async function signOut() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!(error instanceof SessionExpiredError)) {
        setNotice(errorMessage(error, 'Could not reach the server while signing out.'));
      }
    } finally {
      await clearAuthSession();
      setSession(null);
      setSongs([]);
      setPlaylists([]);
      setCurrentSong(null);
      setPlaybackList(new DoublyLinkedList<Song>());
      setCurrentNode(null);
      setSignedInName('');
      setSignedInEmail('');
      setProfileOpen(false);
    }
  }

  function handleGoogleIdToken(idToken: string) {
    void finishAuthentication('/api/auth/google', { idToken });
  }

  async function playNode(node: DoublyLinkedListNode<Song>) {
    setCurrentNode(node);
    setCurrentSong(node.value);
    setSearchOpen(false);
    changeTab('player');
    setNotice('');
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      });
      await player.replace({ uri: resolveApiUrl(node.value.signedUrl) });
      player.setActiveForLockScreen(true, {
        title: node.value.title,
        artist: node.value.artist,
        albumTitle: node.value.album,
      });
      player.play();
    } catch (error) {
      setNotice(errorMessage(error, 'The track could not be played.'));
    }
  }

  async function startPlayback(song: Song, list: DoublyLinkedList<Song>) {
    const node = list.find((item) => item.id === song.id) ?? list.append(song);
    setPlaybackList(list);
    await playNode(node);
  }

  async function selectSong(song: Song, nextQueue: Song[] = songs) {
    await startPlayback(song, DoublyLinkedList.from(nextQueue));
  }

  async function selectPlaylistSong(song: Song, stack: Song[]) {
    await startPlayback(song, DoublyLinkedList.fromStack(stack));
  }

  function playAdjacent(direction: 'previous' | 'next') {
    if (!currentNode) return;
    const node = direction === 'next'
      ? currentNode.next ?? playbackList.head
      : currentNode.previous ?? playbackList.tail;
    if (node) void playNode(node);
  }

  function shufflePlayback() {
    if (!currentNode) return;

    const songsToShuffle: Song[] = [];
    let node = playbackList.head;
    while (node) {
      songsToShuffle.push(node.value);
      node = node.next;
    }

    if (songsToShuffle.length < 2) {
      setNotice('Add another track to this playback list to shuffle.');
      return;
    }

    Animated.timing(shuffleIconRotation, {
      toValue: 1,
      duration: 480,
      useNativeDriver: true,
    }).start(() => shuffleIconRotation.setValue(0));

    const shuffledSongs = DoublyLinkedList.shuffledValues(songsToShuffle);
    const nextList = DoublyLinkedList.from(shuffledSongs);
    const nextCurrentNode = nextList.head;
    if (!nextCurrentNode) return;
    setPlaybackList(nextList);
    void playNode(nextCurrentNode);
  }

  const shuffleRotation = shuffleIconRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  async function createPlaylist() {
    if (!createName.trim()) return;
    setCreateBusy(true);
    try {
      const result = await apiRequest<{ playlist: Playlist }>('/api/playlists', {
        method: 'POST',
        data: { name: createName.trim() },
      });
      setPlaylists((current) => [...current, result.playlist]);
      setCreateName('');
      setNotice('');
    } catch (error) {
      handleRequestError(error);
    } finally {
      setCreateBusy(false);
    }
  }

  async function addSongToPlaylist(playlist: Playlist) {
    if (!songToAdd) return;
    try {
      await apiRequest(`/api/playlists/${playlist.id}/songs`, {
        method: 'POST',
        data: { songId: songToAdd.id },
      });
      setSongToAdd(null);
      await refreshLibrary();
      setNotice(`Added “${songToAdd.title}” to ${playlist.name}.`);
    } catch (error) {
      handleRequestError(error);
    }
  }

  async function removeSongFromPlaylist(playlist: Playlist, song: Song) {
    try {
      await apiRequest(`/api/playlists/${playlist.id}/songs/${song.id}`, {
        method: 'DELETE',
      });
      await refreshLibrary();
    } catch (error) {
      handleRequestError(error);
    }
  }

  async function deletePlaylist(playlist: Playlist) {
    Alert.alert('Delete playlist?', `“${playlist.name}” will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(`/api/playlists/${playlist.id}`, { method: 'DELETE' });
            setPlaylists((current) => current.filter((item) => item.id !== playlist.id));
            setExpandedPlaylistId(null);
          } catch (error) {
            handleRequestError(error);
          }
        },
      },
    ]);
  }

  async function chooseAudioFile() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled) {
        const file = result.assets[0];
        if (!isSupportedAudioFile(file)) {
          setUploadFile(null);
          setNotice('Choose an MP3 or M4A audio file from Downloads.');
          return;
        }
        setUploadFile(file);
      }
    } catch (error) {
      setNotice(errorMessage(error, 'Could not open the audio picker.'));
    }
  }

  async function uploadAudio() {
    if (!uploadTitle.trim() || !uploadArtist.trim() || !uploadFile) {
      setNotice('Add a title, artist, and an MP3 or M4A audio file.');
      return;
    }
    if (uploadFile.size && uploadFile.size > 15 * 1024 * 1024) {
      setNotice('Audio files must be 15 MB or smaller.');
      return;
    }

    setUploadBusy(true);
    try {
      const form = new FormData();
      form.append('title', uploadTitle.trim());
      form.append('artist', uploadArtist.trim());
      form.append('album', uploadAlbum.trim() || 'Single');
      form.append('genre', uploadGenre.trim() || 'General');
      if (uploadPlaylistId) form.append('playlistId', uploadPlaylistId);
      form.append(
        'audio',
        {
          uri: uploadFile.uri,
          name: uploadFile.name || 'track.mp3',
          type: uploadFile.mimeType || 'audio/mpeg',
        } as unknown as Blob
      );
      const result = await apiRequest<{ song: Song }>('/api/songs/upload', {
        method: 'POST',
        data: form,
        timeout: 120_000,
      });
      setUploadOpen(false);
      setUploadTitle('');
      setUploadArtist('');
      setUploadAlbum('');
      setUploadGenre('');
      setUploadFile(null);
      setUploadPlaylistId('');
      await selectSong(result.song, [result.song]);
      await refreshLibrary();
      setNotice('Your track is ready to play.');
    } catch (error) {
      handleRequestError(error);
    } finally {
      setUploadBusy(false);
    }
  }

  if (!fontsLoaded && !fontError) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={palette.accent} />
      </SafeAreaView>
    );
  }

  if (fontError) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <Text style={styles.loadingText}>Could not load the app fonts: {fontError.message}</Text>
      </SafeAreaView>
    );
  }

  if (restoringSession) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={palette.accent} />
        <Text style={styles.loadingText}>Getting your listening room ready</Text>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={isNight ? 'light' : 'dark'} />
        <View style={styles.authTop}>
          <View style={styles.brandLockup}>
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>d.</Text></View>
            <Text style={styles.brandName}>dsa / sounds</Text>
          </View>
          <ThemeButton isNight={isNight} styles={styles} toggle={toggleTheme} />
        </View>
        <KeyboardAvoidingView
          style={styles.authScreen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.authContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.eyebrow}>YOUR PERSONAL LISTENING ROOM</Text>
            <Text style={styles.authTitle}>
              {authMode === 'login' ? 'A little more' : 'Make room for'}{' '}
              <Text style={styles.displayText}>good music.</Text>
            </Text>
            <Text style={styles.authDescription}>
              Sign in to pick up your playlists, discover your library, and keep the music close.
            </Text>
            {authMode === 'register' ? (
              <>
                <Field label="USERNAME" value={username} onChangeText={setUsername} placeholder="Your name" styles={styles} />
                <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" styles={styles} />
              </>
            ) : (
              <Field label="USERNAME OR EMAIL" value={identifier} onChangeText={setIdentifier} placeholder="Enter your username or email" autoCapitalize="none" styles={styles} />
            )}
            <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry styles={styles} />
            {authError ? <Text style={styles.errorText}>{authError}</Text> : null}
            <PrimaryButton
              label={authBusy ? 'One moment…' : authMode === 'login' ? 'Sign in' : 'Create account'}
              disabled={authBusy}
              onPress={signIn}
              styles={styles}
            />
            <Text style={styles.dividerLabel}>OR CONTINUE WITH</Text>
            <GoogleSignInAction onIdToken={handleGoogleIdToken} onError={setAuthError} styles={styles} />
            <Pressable
              onPress={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setAuthError('');
              }}
              style={styles.authSwitch}
            >
              <Text style={styles.authSwitchText}>
                {authMode === 'login' ? 'New here? ' : 'Already have an account? '}
                <Text style={styles.authSwitchStrong}>
                  {authMode === 'login' ? 'Create an account' : 'Sign in'}
                </Text>
              </Text>
            </Pressable>
            <Text style={styles.legalNote}>By continuing, your account stays yours. Your music files are private.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style={isNight ? 'light' : 'dark'} />
      <View style={styles.appHeader}>
        <View style={styles.headerIdentity}>
          <View style={styles.brandLockup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open your profile"
              onPress={() => setProfileOpen(true)}
              style={styles.brandMark}
            >
              <Text style={styles.brandMarkText}>d.</Text>
            </Pressable>
            <View>
              <Text style={styles.brandName}>dsa / sounds</Text>
              <Text style={styles.brandCaption}>YOUR PRIVATE LIBRARY</Text>
            </View>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Search songs" onPress={() => setSearchOpen(true)} style={styles.headerActionButton}>
            <Text style={styles.headerActionIcon}>⌕</Text>
            <Text style={styles.headerActionText}>Search</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Add music" onPress={() => setUploadOpen(true)} style={styles.headerActionButton}>
            <Text style={styles.headerActionIcon}>＋</Text>
            <Text style={styles.headerActionText}>Add song</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isNight ? 'Switch to day mode' : 'Switch to night mode'}
            onPress={toggleTheme}
            style={styles.headerActionButton}
          >
            <Text style={styles.headerActionIcon}>{isNight ? '☼' : '☾'}</Text>
            <Text style={styles.headerActionText}>{isNight ? 'Day mode' : 'Night mode'}</Text>
          </Pressable>
        </View>
      </View>

      {notice ? (
        <Pressable onPress={() => setNotice('')} style={styles.notice}>
          <Text style={styles.noticeText}>{notice}</Text>
          <Text style={styles.noticeDismiss}>×</Text>
        </Pressable>
      ) : null}

      <ScrollView
        ref={tabPager}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        style={styles.tabPager}
        onLayout={(event) => setTabContentWidth(event.nativeEvent.layout.width)}
        onScrollEndDrag={syncTabWithPager}
        onMomentumScrollEnd={syncTabWithPager}
      >
      <View style={[styles.tabPage, { width: tabContentWidth || windowWidth }]}>
        <ScrollView style={styles.screen} contentContainerStyle={styles.playerContent}>
          <Text style={styles.eyebrow}>A SOUNDTRACK FOR YOUR DAY</Text>
          <Text style={styles.pageTitle}>The listening room</Text>
          <View style={styles.nowPlayingCard}>
            <View
              style={styles.artwork}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                setArtworkSize({ width, height });
              }}
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { opacity: artworkRingOpacity, transform: [{ scale: artworkRingScale }] },
                ]}
              >
                {artworkSize.width > 0
                  ? Array.from({ length: ARTWORK_RING_SEGMENT_COUNT }, (_, index) => {
                      const angle = (index / ARTWORK_RING_SEGMENT_COUNT) * Math.PI * 2;
                      const radius = Math.min(artworkSize.width / 2, artworkSize.height / 2) - 25;
                      const centerX = artworkSize.width / 2 + Math.cos(angle) * radius;
                      const centerY = artworkSize.height / 2 + Math.sin(angle) * radius;
                      const rotation = `${(angle * 180) / Math.PI + 90}deg`;

                      return (
                        <View
                          key={`ring-segment-${index}`}
                          style={[
                            styles.artworkRingSegment,
                            {
                              left: centerX - 4.5,
                              top: centerY - 1.5,
                              backgroundColor:
                                ARTWORK_VISUALIZER_COLORS[
                                  Math.floor(
                                    (index / ARTWORK_RING_SEGMENT_COUNT) *
                                      ARTWORK_VISUALIZER_COLORS.length
                                  )
                                ],
                              transform: [{ rotate: rotation }],
                            },
                          ]}
                        />
                      );
                    })
                  : null}
              </Animated.View>
              {currentSong && artworkSize.width > 0
                ? artworkVisualizerBars.map((bar, index) => {
                    const angle = (index / artworkVisualizerBars.length) * Math.PI * 2;
                    const radius = Math.min(artworkSize.width / 2, artworkSize.height / 2) - 17;
                    const centerX = artworkSize.width / 2 + Math.cos(angle) * radius;
                    const centerY = artworkSize.height / 2 + Math.sin(angle) * radius;
                    const rotation = `${(angle * 180) / Math.PI + 90}deg`;

                    return (
                      <Animated.View
                        key={`visualizer-${index}`}
                        accessible={false}
                        style={[
                          styles.artworkVisualizerBar,
                          {
                            left: centerX - 1.5,
                            top: centerY - 6,
                            backgroundColor: ARTWORK_VISUALIZER_COLORS[index % ARTWORK_VISUALIZER_COLORS.length],
                            opacity: artworkVisualizerOpacity,
                            transform: [{ rotate: rotation }, { scaleY: bar }],
                          },
                        ]}
                      />
                    );
                  })
                : null}
              <Text style={styles.artworkNote}>♪</Text>
              <Text style={styles.artworkLabel}>SIDE A · DSA SOUNDS</Text>
            </View>
            <View style={styles.trackDetails}>
              <Text style={styles.trackEyebrow}>
                {currentSong ? (playerStatus.playing ? 'NOW PLAYING' : 'PAUSED') : 'READY WHEN YOU ARE'}
              </Text>
              <View style={styles.trackTitleRow}>
                <Text numberOfLines={2} style={styles.trackTitle}>
                  {currentSong?.title || 'Find your next favorite'}
                </Text>
                {currentSong ? (
                  <>
                    <Animated.View style={{ transform: [{ scale: addTrackButtonScale }] }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${currentSong.title} to playlist`}
                        onPress={() => setSongToAdd(currentSong)}
                        onPressIn={() => animateButtonScale(addTrackButtonScale, 0.9)}
                        onPressOut={() => animateButtonScale(addTrackButtonScale, 1)}
                        style={styles.currentTrackAddButton}
                      >
                        <Text style={styles.currentTrackAddText}>＋</Text>
                      </Pressable>
                    </Animated.View>
                    <Animated.View style={{ transform: [{ scale: shuffleButtonScale }] }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Shuffle playback"
                        accessibilityHint="Shuffles the current playback list and starts a shuffled track"
                        onPress={shufflePlayback}
                        onPressIn={() => animateButtonScale(shuffleButtonScale, 0.9)}
                        onPressOut={() => animateButtonScale(shuffleButtonScale, 1)}
                        style={styles.currentTrackShuffleButton}
                      >
                        <Animated.View
                          style={[
                            styles.currentTrackShuffleIcon,
                            { transform: [{ rotate: shuffleRotation }] },
                          ]}
                        >
                          <View style={[styles.shuffleStroke, styles.shuffleLeftTop]} />
                          <View style={[styles.shuffleStroke, styles.shuffleLeftBottom]} />
                          <View style={[styles.shuffleStroke, styles.shuffleCrossDown]} />
                          <View style={[styles.shuffleStroke, styles.shuffleCrossUp]} />
                          <View style={[styles.shuffleStroke, styles.shuffleRightTop]} />
                          <View style={[styles.shuffleStroke, styles.shuffleRightBottom]} />
                          <View style={[styles.shuffleStroke, styles.shuffleUpperHeadA]} />
                          <View style={[styles.shuffleStroke, styles.shuffleUpperHeadB]} />
                          <View style={[styles.shuffleStroke, styles.shuffleLowerHeadA]} />
                          <View style={[styles.shuffleStroke, styles.shuffleLowerHeadB]} />
                        </Animated.View>
                      </Pressable>
                    </Animated.View>
                  </>
                ) : null}
              </View>
              <Text numberOfLines={1} style={styles.trackArtist}>
                {currentSong?.artist || 'Search your library to begin'}
              </Text>
            </View>
            {currentSong ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Seek in track"
                  onLayout={(event) => setProgressWidth(event.nativeEvent.layout.width)}
                  onPress={(event) => {
                    if (playerStatus.duration > 0) {
                      void player.seekTo(
                        (event.nativeEvent.locationX / Math.max(progressWidth, 1)) *
                          playerStatus.duration
                      );
                    }
                  }}
                  style={styles.progressRail}
                >
                  <View
                    style={[
                      styles.progressValue,
                      {
                        width: `${playerStatus.duration ? Math.min(100, (playerStatus.currentTime / playerStatus.duration) * 100) : 0}%`,
                      },
                    ]}
                  />
                </Pressable>
                <View style={styles.timeRow}>
                  <Text style={styles.timeLabel}>{formatTime(playerStatus.currentTime)}</Text>
                  <Text style={styles.timeLabel}>{formatTime(playerStatus.duration)}</Text>
                </View>
              </>
            ) : null}
            <View style={styles.playerControls}>
              <Animated.View style={{ transform: [{ scale: previousButtonScale }] }}>
                <IconButton
                  label="Previous track"
                  icon="⏮"
                  onPress={() => playAdjacent('previous')}
                  onPressIn={() => animateButtonScale(previousButtonScale, 0.9)}
                  onPressOut={() => animateButtonScale(previousButtonScale, 1)}
                  styles={styles}
                  quiet
                />
              </Animated.View>
              <Animated.View style={{ transform: [{ scale: playButtonPulse }, { scale: playButtonPressScale }] }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
                  onPressIn={() => animateButtonScale(playButtonPressScale, 0.92)}
                  onPressOut={() => animateButtonScale(playButtonPressScale, 1)}
                  onPress={() => {
                    if (!currentSong) {
                      setSearchOpen(true);
                      return;
                    }
                    playerStatus.playing ? player.pause() : player.play();
                  }}
                  style={styles.playButton}
                >
                  <Text style={styles.playButtonText}>{playerStatus.playing ? 'Ⅱ' : '▶'}</Text>
                </Pressable>
              </Animated.View>
              <Animated.View style={{ transform: [{ scale: nextButtonScale }] }}>
                <IconButton
                  label="Next track"
                  icon="⏭"
                  onPress={() => playAdjacent('next')}
                  onPressIn={() => animateButtonScale(nextButtonScale, 0.9)}
                  onPressOut={() => animateButtonScale(nextButtonScale, 1)}
                  styles={styles}
                  quiet
                />
              </Animated.View>
            </View>
          </View>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Your collection</Text>
              <Text style={styles.sectionCaption}>{playlists.length} playlists · private to you</Text>
            </View>
            <Pressable onPress={() => changeTab('playlists')}>
              <Text style={styles.textAction}>VIEW ALL ↗</Text>
            </Pressable>
          </View>
          {playlists.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.collectionRow}>
              {playlists.slice(0, 5).map((playlist, index) => (
                <Pressable
                  key={playlist.id}
                  onPress={() => {
                    changeTab('playlists');
                    setExpandedPlaylistId(playlist.id);
                  }}
                  style={[styles.collectionTile, { backgroundColor: collectionColors[index % collectionColors.length] }]}
                >
                  <Text style={styles.collectionGlyph}>{collectionGlyphs[index % collectionGlyphs.length]}</Text>
                  <Text numberOfLines={2} style={styles.collectionName}>{playlist.name}</Text>
                  <Text style={styles.collectionCount}>{playlist.songs.length} TRACKS</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Pressable onPress={() => changeTab('playlists')} style={styles.emptyCard}>
              <Text style={styles.emptyCardTitle}>Start with a playlist</Text>
              <Text style={styles.emptyCardBody}>Gather the songs that fit your mood.</Text>
              <Text style={styles.textAction}>CREATE A PLAYLIST ↗</Text>
            </Pressable>
          )}
          {upcomingNodes.length ? (
            <View style={styles.queueSection}>
              <Text style={styles.sectionTitle}>Up next</Text>
              {upcomingNodes.map((node) => (
                <Pressable key={node.value.id} onPress={() => void playNode(node)} style={styles.queueRow}>
                  <Text numberOfLines={1} style={styles.queueSong}>{node.value.title}</Text>
                  <Text numberOfLines={1} style={styles.queueArtist}>{node.value.artist}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
      <View style={[styles.tabPage, { width: tabContentWidth || windowWidth }]}>
        <ScrollView style={styles.screen} contentContainerStyle={styles.playlistsContent}>
          <Text style={styles.eyebrow}>CURATED BY YOU</Text>
          <Text style={styles.pageTitle}>Your playlists</Text>
          <Text style={styles.pageDescription}>A place for every version of you.</Text>
          <View style={styles.createPlaylistRow}>
            <TextInput
              value={createName}
              onChangeText={setCreateName}
              onSubmitEditing={() => void createPlaylist()}
              placeholder="Name a new playlist"
              placeholderTextColor={palette.muted}
              returnKeyType="done"
              style={styles.createPlaylistInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create playlist"
              disabled={!createName.trim() || createBusy}
              onPress={() => void createPlaylist()}
              style={[styles.createButton, (!createName.trim() || createBusy) && styles.disabledButton]}
            >
              {createBusy ? <ActivityIndicator color={palette.accentText} /> : <Text style={styles.createButtonText}>＋</Text>}
            </Pressable>
          </View>
          {playlists.map((playlist, index) => {
            const expanded = expandedPlaylistId === playlist.id;
            return (
              <View key={playlist.id} style={styles.playlistCard}>
                <Pressable
                  onPress={() => setExpandedPlaylistId(expanded ? null : playlist.id)}
                  style={styles.playlistCardHeader}
                >
                  <View style={[styles.playlistArtwork, { backgroundColor: collectionColors[index % collectionColors.length] }]}>
                    <Text style={styles.playlistGlyph}>{collectionGlyphs[index % collectionGlyphs.length]}</Text>
                  </View>
                  <View style={styles.playlistInfo}>
                    <Text numberOfLines={1} style={styles.playlistName}>{playlist.name}</Text>
                    <Text style={styles.playlistCount}>{playlist.songs.length} tracks · stack order</Text>
                  </View>
                  {playlist.songs.length ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Play ${playlist.name}`}
                      onPress={() => {
                        const list = DoublyLinkedList.fromStack(playlist.songs);
                        if (list.head) void startPlayback(list.head.value, list);
                      }}
                      style={styles.smallPlayButton}
                    >
                      <Text style={styles.smallPlayText}>▶</Text>
                    </Pressable>
                  ) : null}
                  <Text style={styles.expandGlyph}>{expanded ? '−' : '+'}</Text>
                </Pressable>
                {expanded ? (
                  <View style={styles.playlistTracks}>
                    {playlist.songs.length ? [...playlist.songs].reverse().map((song, songIndex) => (
                      <View key={`${song.id}-${songIndex}`} style={styles.playlistTrackRow}>
                        <Pressable
                          onPress={() => void selectPlaylistSong(song, playlist.songs)}
                          style={styles.playlistTrackMain}
                        >
                          <Text style={styles.trackIndex}>{String(songIndex + 1).padStart(2, '0')}</Text>
                          <View style={styles.playlistTrackDetails}>
                            <Text numberOfLines={1} style={styles.playlistTrackTitle}>{song.title}</Text>
                            <Text numberOfLines={1} style={styles.playlistTrackArtist}>{song.artist}</Text>
                          </View>
                        </Pressable>
                        <Pressable onPress={() => void removeSongFromPlaylist(playlist, song)}>
                          <Text style={styles.removeTrack}>×</Text>
                        </Pressable>
                      </View>
                    )) : (
                      <Text style={styles.emptyPlaylist}>Nothing here yet. Search for a track and add it.</Text>
                    )}
                    <View style={styles.playlistActions}>
                      <Pressable onPress={() => { setSearchOpen(true); setSongToAdd(null); }}>
                        <Text style={styles.textAction}>＋ ADD TRACK</Text>
                      </Pressable>
                      <Pressable onPress={() => void deletePlaylist(playlist)}>
                        <Text style={styles.deleteAction}>DELETE PLAYLIST</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
          {!playlists.length ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyCardTitle}>The first one is yours</Text>
              <Text style={styles.emptyCardBody}>Give your collection a name above, then add a few tracks.</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
      </ScrollView>

      <View style={styles.tabBar}>
        <TabButton label="Listening" icon="◖" selected={tab === 'player'} onPress={() => changeTab('player')} styles={styles} />
        <TabButton label="Playlists" icon="▤" selected={tab === 'playlists'} onPress={() => changeTab('playlists')} styles={styles} />
      </View>

      <Modal visible={profileOpen} transparent animationType="slide" onRequestClose={() => setProfileOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close profile"
            onPress={() => setProfileOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.profileSheet}>
            <View style={styles.profileSheetHandle} />
            <View style={styles.modalTitleRow}>
              <View>
                <Text style={styles.eyebrow}>YOUR ACCOUNT</Text>
                <Text style={styles.modalHeading}>Profile</Text>
              </View>
              <IconButton label="Close profile" icon="×" onPress={() => setProfileOpen(false)} styles={styles} />
            </View>
            <View style={styles.profileIdentity}>
              <View style={styles.profileAvatar}>
                <Text style={styles.profileAvatarText}>{signedInName.slice(0, 1).toUpperCase() || 'Y'}</Text>
              </View>
              <View style={styles.profileIdentityText}>
                <Text numberOfLines={1} style={styles.profileName}>{signedInName || 'Your account'}</Text>
                <Text numberOfLines={1} style={styles.profileEmail}>{signedInEmail || 'Email unavailable'}</Text>
              </View>
            </View>
            <View style={styles.profilePlaylistSummary}>
              <Text style={styles.profilePlaylistCount}>{playlists.length}</Text>
              <Text style={styles.profilePlaylistSummaryText}>PLAYLISTS IN YOUR LIBRARY</Text>
            </View>
            <Text style={styles.eyebrow}>YOUR PLAYLISTS</Text>
            {playlists.length ? (
              <ScrollView style={styles.profilePlaylistList} showsVerticalScrollIndicator={false}>
                {playlists.map((playlist) => (
                  <View key={playlist.id} style={styles.profilePlaylistRow}>
                    <Text numberOfLines={1} style={styles.profilePlaylistName}>{playlist.name}</Text>
                    <Text style={styles.profilePlaylistTracks}>{playlist.songs.length} tracks</Text>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.profileEmptyPlaylists}>No playlists yet.</Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setProfileOpen(false);
                void signOut();
              }}
              style={styles.profileLogoutButton}
            >
              <Text style={styles.profileLogoutText}>Log out</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={searchOpen} animationType="slide" onRequestClose={() => setSearchOpen(false)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.eyebrow}>YOUR PRIVATE LIBRARY</Text>
              <Text style={styles.modalHeading}>Find a track</Text>
            </View>
            <IconButton label="Close search" icon="×" onPress={() => setSearchOpen(false)} styles={styles} />
          </View>
          <TextInput
            autoFocus
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search title, artist, album…"
            placeholderTextColor={palette.muted}
            returnKeyType="search"
            style={styles.searchInput}
          />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.searchResults}>
            {songs.map((song) => (
              <View key={song.id} style={styles.searchResultRow}>
                <Pressable onPress={() => void selectSong(song)} style={styles.searchResultMain}>
                  <View style={styles.miniArtwork}><Text style={styles.miniArtworkGlyph}>♪</Text></View>
                  <View style={styles.searchResultDetails}>
                    <Text numberOfLines={1} style={styles.searchResultTitle}>{song.title}</Text>
                    <Text numberOfLines={1} style={styles.searchResultArtist}>{song.artist} · {song.album}</Text>
                  </View>
                </Pressable>
                <Pressable accessibilityLabel={`Add ${song.title} to playlist`} onPress={() => setSongToAdd(song)} style={styles.addTrackButton}>
                  <Text style={styles.addTrackText}>＋</Text>
                </Pressable>
              </View>
            ))}
            {!songs.length ? (
              <View style={styles.searchEmpty}>
                <Text style={styles.searchEmptyTitle}>Nothing in the mix yet</Text>
                <Text style={styles.searchEmptyBody}>Upload MP3 or M4A files to start building your library.</Text>
                <PrimaryButton label="Add music" onPress={() => { setSearchOpen(false); setUploadOpen(true); }} styles={styles} />
              </View>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={uploadOpen} transparent animationType="slide" onRequestClose={() => setUploadOpen(false)}>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyboard}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formModal}>
              <View style={styles.modalTitleRow}>
                <View>
                  <Text style={styles.eyebrow}>ADD TO YOUR LIBRARY</Text>
                  <Text style={styles.modalHeading}>Bring a track in</Text>
                </View>
                <IconButton label="Close upload" icon="×" onPress={() => setUploadOpen(false)} styles={styles} />
              </View>
              <Field label="TRACK TITLE" value={uploadTitle} onChangeText={setUploadTitle} placeholder="Track name" styles={styles} />
              <Field label="ARTIST" value={uploadArtist} onChangeText={setUploadArtist} placeholder="Artist name" styles={styles} />
              <Field label="ALBUM" value={uploadAlbum} onChangeText={setUploadAlbum} placeholder="Single (optional)" styles={styles} />
              <Field label="GENRE" value={uploadGenre} onChangeText={setUploadGenre} placeholder="General (optional)" styles={styles} />
              <Pressable onPress={() => void chooseAudioFile()} style={styles.filePicker}>
                <Text style={styles.filePickerIcon}>↥</Text>
                <View style={styles.filePickerInfo}>
                  <Text style={styles.filePickerTitle}>{uploadFile?.name || 'Choose audio file'}</Text>
                  <Text style={styles.filePickerCaption}>MP3 or M4A · up to 15 MB</Text>
                </View>
                <Text style={styles.textAction}>BROWSE</Text>
              </Pressable>
              {playlists.length ? (
                <View style={styles.destinationGroup}>
                  <Text style={styles.fieldLabel}>ALSO ADD TO A PLAYLIST</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <Pressable onPress={() => setUploadPlaylistId('')} style={[styles.pill, !uploadPlaylistId && styles.pillSelected]}>
                      <Text style={[styles.pillText, !uploadPlaylistId && styles.pillTextSelected]}>Library only</Text>
                    </Pressable>
                    {playlists.map((playlist) => (
                      <Pressable key={playlist.id} onPress={() => setUploadPlaylistId(playlist.id)} style={[styles.pill, uploadPlaylistId === playlist.id && styles.pillSelected]}>
                        <Text style={[styles.pillText, uploadPlaylistId === playlist.id && styles.pillTextSelected]}>{playlist.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
              <PrimaryButton
                label={uploadBusy ? 'Uploading securely…' : 'Upload track'}
                disabled={uploadBusy}
                onPress={() => void uploadAudio()}
                styles={styles}
              />
              <Text style={styles.uploadFootnote}>Private audio · served through expiring secure links</Text>
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal visible={!!songToAdd} transparent animationType="fade" onRequestClose={() => setSongToAdd(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.addModal}>
            <Text style={styles.eyebrow}>SAVE THIS TRACK</Text>
            <Text numberOfLines={1} style={styles.modalHeading}>{songToAdd?.title}</Text>
            {playlists.map((playlist) => (
              <Pressable key={playlist.id} onPress={() => void addSongToPlaylist(playlist)} style={styles.addPlaylistRow}>
                <Text style={styles.playlistGlyph}>♫</Text>
                <Text numberOfLines={1} style={styles.addPlaylistName}>{playlist.name}</Text>
                <Text style={styles.addPlaylistArrow}>↗</Text>
              </Pressable>
            ))}
            {!playlists.length ? (
              <Pressable onPress={() => { setSongToAdd(null); changeTab('playlists'); }} style={styles.emptyPlaylistAction}>
                <Text style={styles.textAction}>CREATE A PLAYLIST FIRST ↗</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setSongToAdd(null)} style={styles.cancelButton}>
              <Text style={styles.cancelText}>CLOSE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function GoogleSignInAction({
  onIdToken,
  onError,
  styles,
}: {
  onIdToken: (idToken: string) => void;
  onError: (message: string) => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const platformClientId = Platform.select({
    android: GOOGLE_ANDROID_CLIENT_ID,
    ios: GOOGLE_IOS_CLIENT_ID,
    default: GOOGLE_WEB_CLIENT_ID,
  });

  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return (
      <Pressable
        onPress={() => onError('Google sign-in requires a development build. Expo Go does not support the native OAuth redirect. Username/email sign-in works in Expo Go.')}
        style={styles.googleButton}
      >
        <Text style={styles.googleIcon}>G</Text>
        <Text style={styles.googleButtonText}>Google · use a development build</Text>
      </Pressable>
    );
  }

  if (!platformClientId) {
    return (
      <Pressable
        onPress={() => onError('Google sign-in needs an OAuth client ID for this platform. Configure EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID, or EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env.')}
        style={styles.googleButton}
      >
        <Text style={styles.googleIcon}>G</Text>
        <Text style={styles.googleButtonText}>Continue with Google</Text>
      </Pressable>
    );
  }

  return (
    <Suspense fallback={<ActivityIndicator color={styles.palette.accent} />}>
      <LazyGoogleSignInButton
        clientId={platformClientId}
        onIdToken={onIdToken}
        onError={onError}
        styles={styles}
      />
    </Suspense>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  styles,
  secureTextEntry,
  autoCapitalize,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  styles: ReturnType<typeof createStyles>;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'email-address';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={styles.palette.muted}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled,
  styles,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryButton, disabled && styles.disabledButton]}
    >
      {disabled ? <ActivityIndicator color={styles.palette.accentText} /> : <Text style={styles.primaryButtonText}>{label}</Text>}
    </Pressable>
  );
}

function IconButton({
  label,
  icon,
  onPress,
  onPressIn,
  onPressOut,
  styles,
  quiet,
}: {
  label: string;
  icon: string;
  onPress: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  styles: ReturnType<typeof createStyles>;
  quiet?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[styles.iconButton, quiet && styles.quietIconButton]}
    >
      <Text style={[styles.iconButtonText, quiet && styles.quietIconText]}>{icon}</Text>
    </Pressable>
  );
}

function animateButtonScale(value: Animated.Value, toValue: number): void {
  Animated.spring(value, {
    toValue,
    speed: 30,
    bounciness: 5,
    useNativeDriver: true,
  }).start();
}

function ThemeButton({
  isNight,
  toggle,
  styles,
}: {
  isNight: boolean;
  toggle: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <IconButton
      label={isNight ? 'Switch to day mode' : 'Switch to night mode'}
      icon={isNight ? '☼' : '☾'}
      onPress={toggle}
      styles={styles}
    />
  );
}

function TabButton({
  label,
  icon,
  selected,
  onPress,
  styles,
}: {
  label: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.tabButton}
    >
      <Text style={[styles.tabIcon, selected && styles.selectedTabText]}>{icon}</Text>
      <Text style={[styles.tabLabel, selected && styles.selectedTabText]}>{label}</Text>
      {selected ? <View style={styles.tabIndicator} /> : null}
    </Pressable>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remaining}`;
}

const collectionColors = ['#64734A', '#8A6254', '#536E73', '#746581', '#827347'];
const collectionGlyphs = ['◌', '∿', '✳', '◍', '⌁'];

function createStyles(palette: Palette) {
  const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: palette.background },
    loadingScreen: { flex: 1, backgroundColor: palette.background, alignItems: 'center', justifyContent: 'center', padding: 28 },
    loadingText: { color: palette.secondary, fontFamily: 'ManropeMedium', marginTop: 16 },
    screen: { flex: 1 },
    tabPager: { flex: 1 },
    tabPage: { flex: 1 },
    authTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 14, marginTop: 8 },
    brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    brandMark: { width: 36, height: 36, borderRadius: 12, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
    brandMarkText: { color: palette.accentText, fontFamily: 'ManropeBold', fontSize: 22 },
    brandName: { color: palette.text, fontFamily: 'ManropeBold', fontSize: 15, letterSpacing: -0.5 },
    brandCaption: { color: palette.muted, fontFamily: 'ManropeSemiBold', fontSize: 8, letterSpacing: 1.4, marginTop: 2 },
    authScreen: { flex: 1 },
    authContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 28 },
    eyebrow: { color: palette.accent, fontFamily: 'ManropeBold', fontSize: 10, letterSpacing: 1.8 },
    authTitle: { color: palette.text, fontFamily: 'ManropeBold', fontSize: 31, lineHeight: 40, marginTop: 14, letterSpacing: -1 },
    displayText: { color: palette.accent, fontFamily: 'PlayfairDisplay', fontStyle: 'italic' },
    authDescription: { color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 14, lineHeight: 22, marginTop: 12, marginBottom: 18 },
    field: { marginTop: 14 },
    fieldLabel: { color: palette.muted, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1.4, marginBottom: 8 },
    input: { height: 50, color: palette.text, backgroundColor: palette.surface, borderRadius: 12, borderWidth: 1, borderColor: palette.border, paddingHorizontal: 14, fontFamily: 'ManropeRegular', fontSize: 14 },
    errorText: { color: palette.danger, fontFamily: 'ManropeMedium', fontSize: 12, lineHeight: 18, marginTop: 12 },
    primaryButton: { height: 52, borderRadius: 13, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', marginTop: 18, paddingHorizontal: 18 },
    primaryButtonText: { color: palette.accentText, fontFamily: 'ManropeBold', fontSize: 14 },
    disabledButton: { opacity: 0.55 },
    dividerLabel: { color: palette.muted, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1.6, textAlign: 'center', marginTop: 22, marginBottom: 12 },
    googleButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, gap: 12 },
    googleIcon: { color: '#4285F4', fontFamily: 'ManropeBold', fontSize: 17 },
    googleButtonText: { color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 13 },
    disabledOutline: { opacity: 0.5 },
    authSwitch: { marginTop: 20, alignItems: 'center' },
    authSwitchText: { color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 12 },
    authSwitchStrong: { color: palette.accent, fontFamily: 'ManropeBold' },
    legalNote: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10, textAlign: 'center', lineHeight: 16, marginTop: 20 },
    appHeader: { marginTop: 10, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 16, gap: 14, borderBottomWidth: 1, borderBottomColor: palette.border },
    headerIdentity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerActionButton: { flex: 1, minWidth: 0, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 12, paddingHorizontal: 5 },
    headerActionIcon: { color: palette.accent, fontFamily: 'ManropeSemiBold', fontSize: 17, lineHeight: 20 },
    headerActionText: { color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 10 },
    iconButton: { width: 38, height: 38, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, alignItems: 'center', justifyContent: 'center' },
    iconButtonText: { color: palette.text, fontFamily: 'ManropeMedium', fontSize: 21 },
    quietIconButton: { backgroundColor: 'transparent', borderColor: 'transparent', width: 46, height: 46 },
    quietIconText: { fontSize: 26 },
    notice: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 10, backgroundColor: palette.elevated, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
    noticeText: { flex: 1, color: palette.secondary, fontFamily: 'ManropeMedium', fontSize: 11 },
    noticeDismiss: { color: palette.muted, fontSize: 19, marginLeft: 8 },
    playerContent: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 28 },
    pageTitle: { color: palette.text, fontFamily: 'PlayfairDisplay', fontSize: 32, marginTop: 5, letterSpacing: -0.7 },
    pageDescription: { color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 13, marginTop: 4, marginBottom: 18 },
    nowPlayingCard: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 20, padding: 15, marginTop: 18 },
    artwork: { height: 215, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.artwork, alignItems: 'center', justifyContent: 'center' },
    artworkRingSegment: { position: 'absolute', width: 9, height: 3, borderRadius: 2 },
    artworkVisualizerBar: { position: 'absolute', width: 3, height: 12, borderRadius: 2 },
    artworkNote: { color: '#F4F2E7', fontSize: 92, lineHeight: 108, fontFamily: 'PlayfairDisplay' },
    artworkLabel: { position: 'absolute', bottom: 14, left: 16, color: '#F4F2E7', fontFamily: 'ManropeBold', fontSize: 8, letterSpacing: 1.5 },
    trackDetails: { marginTop: 18 },
    trackEyebrow: { color: palette.accent, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1.5 },
    trackTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    trackTitle: { flex: 1, minWidth: 0, color: palette.text, fontFamily: 'PlayfairDisplay', fontSize: 25, lineHeight: 32 },
    currentTrackShuffleButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.accent, borderWidth: 2, borderColor: palette.accent, alignItems: 'center', justifyContent: 'center', shadowColor: palette.accent, shadowOpacity: 0.25, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
    currentTrackShuffleIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
    shuffleStroke: { position: 'absolute', height: 2.5, borderRadius: 2, backgroundColor: palette.accentText },
    shuffleLeftTop: { left: 2, top: 5, width: 6 },
    shuffleLeftBottom: { left: 2, top: 17, width: 6 },
    shuffleCrossDown: { left: 5, top: 11, width: 15, transform: [{ rotate: '56deg' }] },
    shuffleCrossUp: { left: 5, top: 11, width: 15, transform: [{ rotate: '-56deg' }] },
    shuffleRightTop: { left: 15, top: 5, width: 4 },
    shuffleRightBottom: { left: 15, top: 17, width: 4 },
    shuffleUpperHeadA: { left: 17, top: 3, width: 6, transform: [{ rotate: '42deg' }] },
    shuffleUpperHeadB: { left: 17, top: 7, width: 6, transform: [{ rotate: '-42deg' }] },
    shuffleLowerHeadA: { left: 17, top: 15, width: 6, transform: [{ rotate: '42deg' }] },
    shuffleLowerHeadB: { left: 17, top: 19, width: 6, transform: [{ rotate: '-42deg' }] },
    currentTrackAddButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: palette.elevated, borderWidth: 1, borderColor: palette.border, alignItems: 'center', justifyContent: 'center' },
    currentTrackAddText: { color: palette.accent, fontSize: 23, fontFamily: 'ManropeBold' },
    trackArtist: { color: palette.secondary, fontFamily: 'ManropeMedium', fontSize: 13, marginTop: 3 },
    progressRail: { height: 4, backgroundColor: palette.elevated, borderRadius: 3, marginTop: 20, overflow: 'hidden' },
    progressValue: { height: 4, backgroundColor: palette.accent, borderRadius: 3 },
    timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
    timeLabel: { color: palette.muted, fontFamily: 'ManropeMedium', fontSize: 9 },
    playerControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginTop: 18 },
    playButton: { width: 66, height: 66, borderRadius: 33, backgroundColor: palette.accent, borderWidth: 3, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
    playButtonText: { color: palette.accentText, fontSize: 23, fontFamily: 'ManropeBold', fontWeight: '900' },
    sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 28, marginBottom: 12 },
    sectionTitle: { color: palette.text, fontFamily: 'ManropeBold', fontSize: 17 },
    sectionCaption: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10, marginTop: 4 },
    textAction: { color: palette.accent, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1 },
    collectionRow: { gap: 10, paddingRight: 20 },
    collectionTile: { width: 142, height: 132, borderRadius: 15, padding: 12, justifyContent: 'space-between' },
    collectionGlyph: { color: '#F6F3E9', fontFamily: 'PlayfairDisplay', fontSize: 36 },
    collectionName: { color: '#FFFFFF', fontFamily: 'ManropeBold', fontSize: 12 },
    collectionCount: { color: 'rgba(255,255,255,0.75)', fontFamily: 'ManropeBold', fontSize: 8, letterSpacing: 1 },
    emptyCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 16, padding: 18, marginTop: 6 },
    emptyCardTitle: { color: palette.text, fontFamily: 'PlayfairDisplay', fontSize: 20 },
    emptyCardBody: { color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 14 },
    queueSection: { marginTop: 26 },
    queueRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: palette.border },
    queueSong: { flex: 1, color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 12 },
    queueArtist: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 11, marginLeft: 10 },
    playlistsContent: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 28 },
    createPlaylistRow: { flexDirection: 'row', gap: 9, marginTop: 18, marginBottom: 18 },
    createPlaylistInput: { flex: 1, height: 48, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, color: palette.text, paddingHorizontal: 14, fontFamily: 'ManropeRegular' },
    createButton: { width: 48, height: 48, borderRadius: 12, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
    createButtonText: { color: palette.accentText, fontSize: 24 },
    playlistCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 15, marginBottom: 10, overflow: 'hidden' },
    playlistCardHeader: { flexDirection: 'row', alignItems: 'center', padding: 12 },
    playlistArtwork: { width: 52, height: 52, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    playlistGlyph: { color: '#F7F4EA', fontFamily: 'PlayfairDisplay', fontSize: 25, width: 34, textAlign: 'center' },
    playlistInfo: { flex: 1, marginLeft: 12, marginRight: 8 },
    playlistName: { color: palette.text, fontFamily: 'ManropeBold', fontSize: 13 },
    playlistCount: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10, marginTop: 4 },
    smallPlayButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.elevated },
    smallPlayText: { color: palette.accent, fontSize: 11 },
    expandGlyph: { color: palette.muted, fontSize: 18, width: 24, textAlign: 'right' },
    playlistTracks: { borderTopWidth: 1, borderTopColor: palette.border, paddingHorizontal: 12, paddingBottom: 12 },
    playlistTrackRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: palette.border },
    playlistTrackMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    trackIndex: { color: palette.muted, fontFamily: 'ManropeMedium', fontSize: 10, width: 28 },
    playlistTrackDetails: { flex: 1 },
    playlistTrackTitle: { color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 12 },
    playlistTrackArtist: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10, marginTop: 2 },
    removeTrack: { color: palette.muted, fontSize: 20, paddingHorizontal: 8 },
    emptyPlaylist: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 11, lineHeight: 18, paddingVertical: 12 },
    playlistActions: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 },
    deleteAction: { color: palette.danger, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1 },
    tabBar: { height: 68, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: palette.border, backgroundColor: palette.surface, paddingHorizontal: 10 },
    tabButton: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center' },
    tabIcon: { color: palette.muted, fontSize: 18 },
    tabLabel: { color: palette.muted, fontFamily: 'ManropeMedium', fontSize: 9, marginTop: 3 },
    selectedTabText: { color: palette.accent },
    tabIndicator: { position: 'absolute', bottom: 0, width: 18, height: 2, borderRadius: 1, backgroundColor: palette.accent },
    profileSheet: { maxHeight: '82%', backgroundColor: palette.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28 },
    profileSheetHandle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: palette.border, marginBottom: 16 },
    profileIdentity: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 20, marginBottom: 16 },
    profileAvatar: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
    profileAvatarText: { color: palette.accentText, fontFamily: 'ManropeBold', fontSize: 21 },
    profileIdentityText: { flex: 1, minWidth: 0 },
    profileName: { color: palette.text, fontFamily: 'ManropeBold', fontSize: 16 },
    profileEmail: { color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 11, marginTop: 4 },
    profilePlaylistSummary: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 13, padding: 14, marginBottom: 20 },
    profilePlaylistCount: { color: palette.accent, fontFamily: 'ManropeBold', fontSize: 22 },
    profilePlaylistSummaryText: { color: palette.secondary, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1.2 },
    profilePlaylistList: { maxHeight: 180, marginTop: 8, marginBottom: 6 },
    profilePlaylistRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 42, borderBottomWidth: 1, borderBottomColor: palette.border },
    profilePlaylistName: { flex: 1, color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 12, marginRight: 12 },
    profilePlaylistTracks: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10 },
    profileEmptyPlaylists: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 12, paddingVertical: 14 },
    profileLogoutButton: { height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.elevated, borderWidth: 1, borderColor: palette.danger, borderRadius: 13, marginTop: 14 },
    profileLogoutText: { color: palette.danger, fontFamily: 'ManropeBold', fontSize: 13 },
    modalScreen: { flex: 1, backgroundColor: palette.background, paddingTop: 18 },
    modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
    modalHeading: { color: palette.text, fontFamily: 'PlayfairDisplay', fontSize: 27, marginTop: 4 },
    searchInput: { height: 50, borderRadius: 13, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, color: palette.text, fontFamily: 'ManropeRegular', paddingHorizontal: 14, marginHorizontal: 20, marginTop: 18 },
    searchResults: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30 },
    searchResultRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: 9 },
    searchResultMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    miniArtwork: { width: 43, height: 43, borderRadius: 9, backgroundColor: palette.artwork, alignItems: 'center', justifyContent: 'center' },
    miniArtworkGlyph: { color: '#FFFFFF', fontFamily: 'PlayfairDisplay', fontSize: 23 },
    searchResultDetails: { flex: 1, marginLeft: 11 },
    searchResultTitle: { color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 12 },
    searchResultArtist: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 10, marginTop: 3 },
    addTrackButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
    addTrackText: { color: palette.accent, fontSize: 22 },
    searchEmpty: { paddingTop: 65, alignItems: 'center' },
    searchEmptyTitle: { color: palette.text, fontFamily: 'PlayfairDisplay', fontSize: 23, textAlign: 'center' },
    searchEmptyBody: { maxWidth: 250, color: palette.secondary, fontFamily: 'ManropeRegular', fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 8 },
    modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.58)' },
    modalKeyboard: { maxHeight: '94%' },
    formModal: { backgroundColor: palette.background, padding: 22, paddingBottom: 32, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    modalTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    filePicker: { minHeight: 66, flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderStyle: 'dashed', borderRadius: 13, paddingHorizontal: 12, marginTop: 18 },
    filePickerIcon: { color: palette.accent, fontSize: 25, width: 34 },
    filePickerInfo: { flex: 1 },
    filePickerTitle: { color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 11 },
    filePickerCaption: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 9, marginTop: 3 },
    destinationGroup: { marginTop: 16 },
    pill: { borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, marginRight: 7, marginTop: 8 },
    pillSelected: { borderColor: palette.accent, backgroundColor: palette.accent },
    pillText: { color: palette.secondary, fontFamily: 'ManropeMedium', fontSize: 10 },
    pillTextSelected: { color: palette.accentText },
    uploadFootnote: { color: palette.muted, fontFamily: 'ManropeRegular', fontSize: 9, textAlign: 'center', marginTop: 12 },
    addModal: { backgroundColor: palette.surface, borderRadius: 19, margin: 20, padding: 18 },
    addPlaylistRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: palette.border },
    addPlaylistName: { flex: 1, color: palette.text, fontFamily: 'ManropeSemiBold', fontSize: 12 },
    addPlaylistArrow: { color: palette.accent, fontSize: 16, paddingHorizontal: 4 },
    emptyPlaylistAction: { paddingVertical: 17, alignItems: 'center' },
    cancelButton: { alignItems: 'center', paddingTop: 15 },
    cancelText: { color: palette.muted, fontFamily: 'ManropeBold', fontSize: 9, letterSpacing: 1.4 },
  });
  return Object.assign(styles, { palette });
}
