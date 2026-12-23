import React from 'react';
import { View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, BottomTabBar } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors, alpha, isLight } from '../theme';
import HomeScreen from '../screens/HomeScreen';
import SearchScreen from '../screens/SearchScreen';
import LibraryScreen from '../screens/LibraryScreen';
import PlaylistScreen from '../screens/PlaylistScreen';
import PlayerScreen from '../screens/PlayerScreen';
import QueueScreen from '../screens/QueueScreen';
import AdminScreen from '../screens/AdminScreen';
import LocalMusicScreen from '../screens/LocalMusicScreen';
import SettingsScreen from '../screens/SettingsScreen';
import StatsScreen from '../screens/StatsScreen';
import RequestScreen from '../screens/RequestScreen';
import EditorScreen from '../screens/EditorScreen';
import MediaImportScreen from '../screens/MediaImportScreen';
import EditsScreen from '../screens/EditsScreen';
import PickSongScreen from '../screens/PickSongScreen';
import ProfileScreen from '../screens/ProfileScreen';
import VideoFolderScreen from '../screens/VideoFolderScreen';
import VideoPlayerScreen from '../screens/VideoPlayerScreen';
import VideoEditorScreen from '../screens/VideoEditorScreen';
import PickVideoScreen from '../screens/PickVideoScreen';
import WrappedScreen from '../screens/WrappedScreen';
import SignInScreen from '../screens/SignInScreen';
import DuplicatesScreen from '../screens/DuplicatesScreen';
import MiniPlayer from '../components/MiniPlayer';
import SelectionBar from '../components/SelectionBar';
import { useSelection } from '../context/SelectionContext';
import SongLinkHandler from '../components/SongLinkHandler';
import OpenWithHandler from '../components/OpenWithHandler';
import DriveScreen from '../screens/DriveScreen';
import DriveFolderScreen from '../screens/DriveFolderScreen';
import { tr } from '../i18n';

const Root = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const base = isLight ? DefaultTheme : DarkTheme;
const theme = {
  ...base,
  colors: { ...base.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text },
};

// Each tab gets its own stack so the Playlist screen keeps the tab bar + mini player visible.
const makeStack = (name, Component) => function TabStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name={name} component={Component} />
      <Stack.Screen name="Playlist" component={PlaylistScreen} />
      <Stack.Screen name="LocalMusic" component={LocalMusicScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="Stats" component={StatsScreen} />
      <Stack.Screen name="Edits" component={EditsScreen} />
      <Stack.Screen name="VideoFolder" component={VideoFolderScreen} />
      <Stack.Screen name="Duplicates" component={DuplicatesScreen} />
      <Stack.Screen name="Drive" component={DriveScreen} />
      <Stack.Screen name="DriveFolder" component={DriveFolderScreen} />
    </Stack.Navigator>
  );
};

const HomeStack = makeStack('HomeMain', HomeScreen);
const SearchStack = makeStack('SearchMain', SearchScreen);
const LibraryStack = makeStack('LibraryMain', LibraryScreen);
const ProfileStack = makeStack('ProfileMain', ProfileScreen);

const icons = { Home: 'home', Search: 'search', Library: 'library', Profile: 'person-circle' };

// Above the tabs: the selection bar while songs are selected, else the mini player.
function BarAboveTabs() {
  const { selecting } = useSelection();
  return selecting ? <SelectionBar /> : <MiniPlayer />;
}

function Tabs({ navigation }) {
  return (
    <>
    <SongLinkHandler navigation={navigation} />
    <OpenWithHandler navigation={navigation} />
    <Tab.Navigator
      tabBar={(props) => (
        <View style={{ backgroundColor: 'transparent' }}>
          <BarAboveTabs />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={({ route }) => ({
        headerShown: false,
        animation: 'shift', // the new tab slides in a little
        tabBarAccessibilityLabel: route.name === 'Library' ? tr('Your Library') : route.name,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: alpha(colors.bg, 0.97), borderTopColor: colors.surfaceHigh },
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={focused ? icons[route.name] : `${icons[route.name]}-outline`} size={size} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Home" component={HomeStack} options={{ title: tr('Home') }} />
      <Tab.Screen name="Search" component={SearchStack} options={{ title: tr('Search') }} />
      <Tab.Screen name="Library" component={LibraryStack} options={{ title: tr('Your Library') }} />
      <Tab.Screen name="Profile" component={ProfileStack} options={{ title: tr('Profile') }} />
    </Tab.Navigator>
    </>
  );
}

export default function AppNavigator() {
  return (
    <NavigationContainer theme={theme}>
      <Root.Navigator screenOptions={{ headerShown: false }}>
        <Root.Screen name="Tabs" component={Tabs} />
        <Root.Screen
          name="Player"
          component={PlayerScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="Admin"
          component={AdminScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="Queue"
          component={QueueScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="Editor"
          component={EditorScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom', gestureEnabled: false }}
        />
        <Root.Screen
          name="PickSong"
          component={PickSongScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="MediaImport"
          component={MediaImportScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom', gestureEnabled: false }}
        />
        <Root.Screen
          name="VideoPlayer"
          component={VideoPlayerScreen}
          options={{ presentation: 'fullScreenModal', animation: 'fade' }}
        />
        <Root.Screen
          name="VideoEditor"
          component={VideoEditorScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="PickVideo"
          component={PickVideoScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="Wrapped"
          component={WrappedScreen}
          options={{ presentation: 'fullScreenModal', animation: 'fade' }}
        />
        <Root.Screen
          name="SignIn"
          component={SignInScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Root.Screen
          name="Request"
          component={RequestScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </Root.Navigator>
    </NavigationContainer>
  );
}
