import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  NavigationContainer,
  DarkTheme,
  Theme,
  useNavigation,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppTabButton, AppTabIcon, appTabStyles } from '../components/AppTabBar';
import { AppSplash } from '../components/AppSplash';
import { useAdmin } from '../context/AdminContext';
import { startRandomCall, type CallKind } from '../api/calls';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { handleCoinError, promptBeforePaidAction, showWalletPrompt } from '../utils/coinAlerts';
import { TAB_BAR_GAP, TAB_BAR_HEIGHT } from '../hooks/useTabBarClearance';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { ChatToastHost } from '../components/ChatToastHost';
import { AppPopupHost } from '../components/AppPopupHost';
import { GenderVerificationHost } from '../components/GenderVerificationHost';
import { WalletPromptHost } from '../components/WalletPromptHost';
import { IncomingCallHost } from '../components/IncomingCallHost';
import { PushNotificationBridge } from '../components/PushNotificationBridge';
import { useUnreadMessages } from '../context/AppStatsContext';
import { colors } from '../theme/styles';
import { ADMIN_WEB_PATH, getWebPathname, isAdminWebRoute, setWebPath } from './adminPath';
import { consumeOpenLogin } from './authEntry';
import { AdminAuthFlow, AdminFlow, getAdminLoginScreen } from './AdminNavigation';
import type {
  AppStackParamList,
  AppTabParamList,
  AuthStackParamList,
  RegisterStackParamList,
} from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const RegisterStack = createNativeStackNavigator<RegisterStackParamList>();
const Tab = createBottomTabNavigator<AppTabParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

const navTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.elev,
    text: colors.text,
    border: colors.border,
    notification: colors.accent,
  },
};

function RandomCallFoot({
  bottom,
  onStart,
}: {
  bottom: number;
  onStart: (kind: CallKind) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const choose = async (kind: CallKind) => {
    if (busy) return;
    setBusy(true);
    try {
      await onStart(kind);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.randomFoot, { bottom }]} pointerEvents="box-none">
      {open ? (
        <View style={styles.randomKinds}>
          <Pressable style={styles.randomKind} disabled={busy} onPress={() => void choose('audio')}>
            <Ionicons name="call" size={15} color={colors.heading} />
            <Text style={styles.randomKindText}>Audio</Text>
          </Pressable>
          <Pressable style={styles.randomKind} disabled={busy} onPress={() => void choose('video')}>
            <Ionicons name="videocam" size={16} color={colors.heading} />
            <Text style={styles.randomKindText}>Video</Text>
          </Pressable>
        </View>
      ) : null}
      <Pressable
        style={[styles.randomBtn, open && styles.randomBtnOpen]}
        disabled={busy}
        onPress={() => setOpen((value) => !value)}
        accessibilityLabel="Random call"
      >
        <Ionicons name="call" size={18} color={colors.white} />
        <Text style={styles.randomBtnText}>
          {busy ? 'Finding…' : open ? 'Choose call' : 'Random call'}
        </Text>
      </Pressable>
    </View>
  );
}

function MainTabs() {
  const bottomInset = useSystemBottomInset();
  const tabBottom = bottomInset + TAB_BAR_GAP;
  const unreadMessages = useUnreadMessages();
  const { user } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const gender = String(user?.gender || '').trim().toLowerCase();
  const isMan = ['man', 'male', 'm'].includes(gender);
  const isWoman = ['woman', 'female', 'f'].includes(gender);
  const launchRandom = useCallback(async (kind: CallKind) => {
    try {
      const started = await startRandomCall(kind);
      const profileId = started.call.profile?.id;
      if (!profileId) {
        showWalletPrompt({ title: 'No one is available right now', message: 'Try a random call again in a little while.' });
        return;
      }
      navigation.push('Call', {
        kind,
        profileId,
        profileName: started.call.profile?.name,
        callId: started.call.id,
        role: 'caller',
        initialAgora: started.call.agora,
      });
    } catch (e) {
      if (e instanceof ApiError && handleCoinError(e, navigation, { action: kind === 'video' ? 'video' : 'call' })) return;
      showWalletPrompt({ title: e instanceof ApiError && e.status === 404 ? 'No matching users available' : 'Could not start a random call', message: e instanceof Error ? e.message : 'Please check your connection and try again.' });
    }
  }, [navigation]);

  const startRandom = useCallback(async (kind: CallKind) => {
    const action = kind === 'video' ? 'video' : 'call';
    if (isMan && Number(user?.coins ?? 0) > 0 && promptBeforePaidAction(Number(user?.coins), navigation, action, {}, () => void launchRandom(kind))) return;
    await launchRandom(kind);
  }, [isMan, launchRandom, navigation, user?.coins]);


  return (
    <View style={styles.tabsWrap}>
    <Tab.Navigator
      initialRouteName="Home"
      screenOptions={({ route }) => ({
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarActiveTintColor: colors.accentBright,
        tabBarInactiveTintColor: '#ffffff',
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 1,
        },
        tabBarStyle: [
          appTabStyles.tabBar,
          {
            bottom: tabBottom,
            height: TAB_BAR_HEIGHT,
            paddingBottom: 6,
          },
        ],
        tabBarItemStyle: appTabStyles.tabItem,
        tabBarButton: (props) => <AppTabButton {...props} />,
        tabBarIcon: ({ focused }) => <AppTabIcon tab={route.name} focused={focused} />,
      })}
      safeAreaInsets={{ bottom: 0, top: 0, left: 0, right: 0 }}
    >
      <Tab.Screen name="Home" getComponent={() => require('../screens/DiscoverScreen').DiscoverScreen} options={{ title: 'Home' }} />
      <Tab.Screen
        name="Chats"
        getComponent={() => require('../screens/ChatsScreen').ChatsScreen}
        options={{
          title: 'Chats',
          tabBarBadge: unreadMessages > 0 ? unreadMessages : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.accentBright,
            color: '#fff',
            fontSize: 10,
            fontWeight: '700',
            minWidth: 16,
            height: 16,
            lineHeight: 15,
            borderRadius: 8,
            top: 2,
          },
        }}
      />
      <Tab.Screen name="Recent" getComponent={() => require('../screens/RecentScreen').RecentScreen} options={{ title: 'Recent' }} />
      <Tab.Screen
        name="Profile"
        getComponent={() => require('../screens/SettingsScreen').SettingsScreen}
        options={{ title: 'Profile' }}
      />
      <Tab.Screen
        name="Earnings"
        getComponent={() => require('../screens/EarningsScreen').EarningsScreen}
        options={{
          title: 'Earnings',
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
        }}
      />
    </Tab.Navigator>
    {(isMan || isWoman) ? (
      <RandomCallFoot bottom={tabBottom + TAB_BAR_HEIGHT + 8} onStart={startRandom} />
    ) : null}
    </View>
  );
}

function AuthedApp() {

  return (
    <AppStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.elev },
        headerTintColor: colors.heading,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: Platform.OS === 'android' ? 'none' : 'slide_from_right',
        animationDuration: 220,
        freezeOnBlur: true,
      }}
    >
      <AppStack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <AppStack.Screen
        name="ProfileDetail"
        getComponent={() => require('../screens/ProfileDetailScreen').ProfileDetailScreen}
        options={{ headerShown: false }}
      />
      <AppStack.Screen
        name="Connections"
        getComponent={() => require('../screens/ConnectionsScreen').ConnectionsScreen}
        options={{ title: 'Liked members', headerShown: true }}
      />
      <AppStack.Screen
        name="EditProfile"
        getComponent={() => require('../screens/RegisterWizardScreen').RegisterWizardScreen}
        options={{
          title: 'Edit profile',
          headerShown: true,
          headerTintColor: colors.heading,
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'fade_from_bottom',
        }}
      />
      <AppStack.Screen
        name="ChatThread"
        getComponent={() => require('../screens/ChatThreadScreen').ChatThreadScreen}
        options={({ route }) => ({ title: route.params.name || 'Chat' })}
      />
      <AppStack.Screen
        name="TalkPay"
        getComponent={() => require('../screens/TalkPayScreen').TalkPayScreen}
        options={{ title: 'Choose a plan' }}
      />
      <AppStack.Screen
        name="Call"
        getComponent={() => require('../screens/CallScreen').CallScreen}
        options={{ headerShown: false, animation: 'fade' }}
      />
      <AppStack.Screen
        name="Legal"
        getComponent={() => require('../screens/LegalScreen').LegalScreen}
        options={{ title: 'Legal', headerShown: true }}
      />
      <AppStack.Screen
        name="ReferralDashboard"
        getComponent={() => require('../screens/ReferralDashboardScreen').ReferralDashboardScreen}
        options={{ title: 'My Referrals', headerShown: true }}
      />
      <AppStack.Screen
        name="Blocklist"
        getComponent={() => require('../screens/BlocklistScreen').BlocklistScreen}
        options={{ title: 'My Blocklist', headerShown: true }}
      />
      <AppStack.Screen
        name="Warnings"
        getComponent={() => require('../screens/WarningsScreen').WarningsScreen}
        options={{ title: 'My Warnings', headerShown: true }}
      />
      <AppStack.Screen
        name="Support"
        getComponent={() => require('../screens/SupportScreen').SupportScreen}
        options={{ title: 'Support', headerShown: true }}
      />
      <AppStack.Screen
        name="SupportChat"
        getComponent={() => require('../screens/SupportChatScreen').SupportChatScreen}
        options={{ headerShown: false }}
      />
      <AppStack.Screen
        name="SupportTicket"
        getComponent={() => require('../screens/SupportTicketScreen').SupportTicketScreen}
        options={{ title: 'Ticket', headerShown: true }}
      />
      <AppStack.Screen
        name="PrivacyPermissions"
        getComponent={() => require('../screens/PrivacyPermissionsScreen').PrivacyPermissionsScreen}
        options={{ title: 'Privacy & Permissions', headerShown: true }}
      />
      <AppStack.Screen
        name="Alerts"
        getComponent={() => require('../screens/NotificationsScreen').NotificationsScreen}
        options={{ title: 'Notifications', headerShown: true }}
      />
    </AppStack.Navigator>
  );
}

function AuthFlow() {
  const initialRouteName = consumeOpenLogin();

  return (
    <AuthStack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={{
        animation: Platform.OS === 'android' ? 'none' : 'default',
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.heading,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <AuthStack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
      <AuthStack.Screen name="Login" getComponent={() => require('../screens/LoginScreen').LoginScreen} options={{ headerShown: false }} />
      {Platform.OS === 'web' ? <AuthStack.Screen name="AdminLogin" getComponent={getAdminLoginScreen} options={{ headerShown: false }} /> : null}
      <AuthStack.Screen
        name="Register"
        getComponent={() => require('../screens/RegisterWizardScreen').RegisterWizardScreen}
        options={{ title: 'Complete profile', headerStyle: { backgroundColor: colors.bg } }}
      />
      <AuthStack.Screen name="Legal" getComponent={() => require('../screens/LegalScreen').LegalScreen} options={{ title: 'Legal' }} />
    </AuthStack.Navigator>
  );
}

function RegisterFlow() {

  return (
    <RegisterStack.Navigator
      screenOptions={{
        animation: Platform.OS === 'android' ? 'none' : 'default',
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.heading,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <RegisterStack.Screen
        name="RegisterWizard"
        getComponent={() => require('../screens/RegisterWizardScreen').RegisterWizardScreen}
        options={{ title: 'Complete profile' }}
      />
      <RegisterStack.Screen name="Legal" getComponent={() => require('../screens/LegalScreen').LegalScreen} options={{ title: 'Legal' }} />
    </RegisterStack.Navigator>
  );
}

export function RootNavigator() {
  const { token, user, loading } = useAuth();
  const { token: adminToken, loading: adminLoading } = useAdmin();
  const [webPath, setWebPathState] = useState(getWebPathname);
  const navigationRef = useNavigationContainerRef<AppStackParamList>();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = () => setWebPathState(getWebPathname() + (window.location.hash || ''));
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (adminToken) {
      setWebPath(ADMIN_WEB_PATH);
      setWebPathState(ADMIN_WEB_PATH);
      return;
    }
    if (isAdminWebRoute()) {
      setWebPath(ADMIN_WEB_PATH);
    }
  }, [adminToken]);

  if (loading || adminLoading) return <AppSplash />;

  const onAdminUrl = Platform.OS === 'web' && isAdminWebRoute();

  // Separate navigation trees so OTP admin login remounts into the admin dashboard.
  const mode = adminToken
    ? 'admin'
    : onAdminUrl
      ? 'admin-auth'
      : !token
        ? 'auth'
        : !user?.registrationComplete
          ? 'register'
          : 'app';

  let tree: React.ReactNode;
  if (mode === 'admin') {
    tree = <AdminFlow />;
  } else if (mode === 'admin-auth') {
    tree = <AdminAuthFlow />;
  } else if (mode === 'auth') {
    tree = <AuthFlow />;
  } else if (mode === 'register') {
    tree = <RegisterFlow />;
  } else {
    tree = <AuthedApp />;
  }

  return (
    <View style={styles.appRoot}>
      <NavigationContainer key={mode} ref={navigationRef} theme={navTheme}>
        {tree}
      </NavigationContainer>
      {mode === 'app' ? (
        <>
          <AppPopupHost />
          <GenderVerificationHost navigationRef={navigationRef} />
          <WalletPromptHost />
          <IncomingCallHost navigationRef={navigationRef} />
          <ChatToastHost navigationRef={navigationRef} />
          <PushNotificationBridge navigationRef={navigationRef} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  appRoot: { flex: 1 },
  tabsWrap: { flex: 1 },
  randomFoot: {
    position: 'absolute',
    right: 16,
    alignItems: 'flex-end',
    gap: 8,
    zIndex: 20,
    elevation: 20,
  },
  randomBtn: {
    height: 48,
    minWidth: 132,
    paddingHorizontal: 16,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accentBright,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  randomBtnOpen: {
    paddingHorizontal: 14,
    borderColor: '#ffffff',
  },
  randomBtnText: { color: colors.white, fontWeight: '600', fontSize: 14 },
  randomKinds: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  randomKind: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(28,14,22,0.94)',
    borderWidth: 1,
    borderColor: '#ffffff',
  },
  randomKindText: { color: colors.heading, fontWeight: '600', fontSize: 13 },
});
