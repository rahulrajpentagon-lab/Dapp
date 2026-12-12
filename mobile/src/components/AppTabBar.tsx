import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { PlatformPressable } from '@react-navigation/elements';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useUnreadMessages } from '../context/AppStatsContext';
import { TAB_BAR_GAP, TAB_BAR_HEIGHT } from '../hooks/useTabBarClearance';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { colors } from '../theme/styles';

const TAB_ICONS: Record<string, { on: keyof typeof Ionicons.glyphMap; off: keyof typeof Ionicons.glyphMap }> = {
  Home: { on: 'home', off: 'home-outline' },
  Chats: { on: 'chatbubbles', off: 'chatbubbles-outline' },
  Recent: { on: 'time', off: 'time-outline' },
  Profile: { on: 'person', off: 'person-outline' },
};

type MainTab = 'Home' | 'Chats' | 'Recent' | 'Profile';
const mainTabs: MainTab[] = ['Home', 'Chats', 'Recent', 'Profile'];

export function AppTabButton({ accessibilityState, children, style, ...props }: React.ComponentProps<typeof PlatformPressable>) {
  const selected = !!accessibilityState?.selected;
  return (
    <PlatformPressable
      {...props}
      accessibilityState={accessibilityState}
      style={[style, appTabStyles.tabButton, selected && appTabStyles.tabButtonSelected]}
    >
      {selected ? (
        <>
          <LinearGradient
            colors={['rgba(120, 28, 62, 0.95)', 'rgba(55, 14, 34, 0.98)', 'rgba(120, 28, 62, 0.95)']}
            style={appTabStyles.tabSelectedFill}
            pointerEvents="none"
          />
          <View style={appTabStyles.tabSelectedGlowTop} pointerEvents="none" />
          <View style={appTabStyles.tabSelectedGlowBottom} pointerEvents="none" />
        </>
      ) : null}
      {children}
    </PlatformPressable>
  );
}

export function AppTabIcon({ tab, focused }: { tab: string; focused?: boolean }) {
  const icons = TAB_ICONS[tab];
  return (
    <View style={appTabStyles.tabIconWrap}>
      <Ionicons name={(focused ? icons?.on : icons?.off) ?? 'ellipse-outline'} size={18} color={focused ? colors.accentBright : '#fff'} />
    </View>
  );
}

/** Stack screens use the same controls while preserving the screen beneath them. */
export function AppTabBar({ onSelect }: { onSelect: (tab: MainTab) => void }) {
  const bottom = useSystemBottomInset() + TAB_BAR_GAP;
  const unread = useUnreadMessages();
  return (
    <View style={[appTabStyles.tabBar, appTabStyles.stackBar, { bottom, height: TAB_BAR_HEIGHT }]}>
      {mainTabs.map(tab => (
        <AppTabButton key={tab} accessibilityRole="tab" accessibilityLabel={tab} onPress={() => onSelect(tab)}>
          <AppTabIcon tab={tab} />
          {tab === 'Chats' && unread > 0 ? <Text style={appTabStyles.badge}>{unread > 99 ? '99+' : unread}</Text> : null}
          <Text style={appTabStyles.label}>{tab}</Text>
        </AppTabButton>
      ))}
    </View>
  );
}

export const appTabStyles = StyleSheet.create({
  stackBar: { flexDirection: 'row', paddingBottom: 6 },
  label: { color: '#fff', fontWeight: '600', fontSize: 11, marginTop: 1 },
  badge: { position: 'absolute', top: 2, left: '56%', color: '#fff', backgroundColor: colors.accentBright, borderRadius: 9, overflow: 'hidden', paddingHorizontal: 4, fontSize: 10, fontWeight: '700' },
  tabBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(28, 14, 24, 0.96)',
    borderTopWidth: 1,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingTop: 4,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  tabItem: {
    paddingTop: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  tabButtonSelected: {
    marginHorizontal: 4,
    marginVertical: 5,
    paddingTop: 4,
    paddingBottom: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 109, 134, 0.45)',
    shadowColor: '#ff4b91',
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  tabSelectedFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
  },
  tabSelectedGlowTop: {
    position: 'absolute',
    top: 1,
    left: 10,
    right: 10,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 120, 175, 0.95)',
    shadowColor: '#ff4b91',
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  tabSelectedGlowBottom: {
    position: 'absolute',
    bottom: 1,
    left: 10,
    right: 10,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 100, 160, 0.9)',
    shadowColor: '#ff4b91',
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  tabIconWrap: {
    width: 28,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
