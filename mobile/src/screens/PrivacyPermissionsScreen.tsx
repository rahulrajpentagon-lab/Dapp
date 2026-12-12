import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../components/Button';
import { Surface } from '../components/Surface';
import { useAuth } from '../context/AuthContext';
import type { AppStackParamList } from '../navigation/types';
import {
  enableDeviceLocation,
  setLocationPromptState,
  skipWithIpLocation,
} from '../services/locationOnboarding';
import { colors, shared, spacing } from '../theme/styles';

type PermStatus = 'granted' | 'denied' | 'undetermined' | 'unavailable';

function labelFor(status: PermStatus): string {
  if (status === 'granted') return 'Allowed';
  if (status === 'denied') return 'Blocked — open device settings';
  if (status === 'unavailable') return 'Unavailable on this device';
  return 'Not set';
}

export function PrivacyPermissionsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { user, refresh } = useAuth();
  const [locationStatus, setLocationStatus] = useState<PermStatus>('undetermined');
  const [notifStatus, setNotifStatus] = useState<PermStatus>('undetermined');
  const [busy, setBusy] = useState(false);
  const [camPerm] = useCameraPermissions();
  const [micPerm] = useMicrophonePermissions();

  const refreshStatuses = useCallback(async () => {
    try {
      const loc = await Location.getForegroundPermissionsAsync();
      setLocationStatus(loc.granted ? 'granted' : loc.canAskAgain ? 'undetermined' : 'denied');
    } catch {
      setLocationStatus('unavailable');
    }
    try {
      const Notifications = require('expo-notifications') as typeof import('expo-notifications');
      const current = await Notifications.getPermissionsAsync();
      setNotifStatus(
        current.status === 'granted'
          ? 'granted'
          : current.canAskAgain === false
            ? 'denied'
            : 'undetermined',
      );
    } catch {
      setNotifStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    void refreshStatuses();
  }, [refreshStatuses]);

  const enableLocation = async () => {
    if (!user?.id || busy) return;
    setBusy(true);
    try {
      const ok = await enableDeviceLocation();
      if (ok) await setLocationPromptState(user.id, 'enabled');
      await refresh().catch(() => undefined);
      await refreshStatuses();
      if (!ok) await Linking.openSettings().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const useIpLocation = async () => {
    if (!user?.id || busy) return;
    setBusy(true);
    try {
      await skipWithIpLocation().catch(() => false);
      await setLocationPromptState(user.id, 'skipped');
      await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const enableNotifications = async () => {
    setBusy(true);
    try {
      const { getExpoPushToken, registerPushTokenWithServer } = await import('../notifications/push');
      const token = await getExpoPushToken();
      if (token && user) {
        const { getToken } = await import('../api/client');
        const session = await getToken();
        if (session) registerPushTokenWithServer(session);
      }
      await refreshStatuses();
      if (!token) await Linking.openSettings().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const locationLabel =
    locationStatus === 'granted'
      ? 'Allowed (approximate)'
      : locationStatus === 'denied'
        ? 'Blocked — open device settings'
        : 'Not set';

  const place = [user?.city || user?.district, user?.state, user?.country].filter(Boolean).join(', ') || 'Not set';
  const source = user?.locationSource ? String(user.locationSource).toUpperCase() : '—';
  const cameraStatus: PermStatus = !camPerm
    ? 'undetermined'
    : camPerm.granted
      ? 'granted'
      : camPerm.canAskAgain
        ? 'undetermined'
        : 'denied';
  const micStatus: PermStatus = !micPerm
    ? 'undetermined'
    : micPerm.granted
      ? 'granted'
      : micPerm.canAskAgain
        ? 'undetermined'
        : 'denied';

  return (
    <ScrollView style={shared.screen} contentContainerStyle={styles.pad}>
      <Surface style={styles.card}>
        <Text style={shared.h3}>Location</Text>
        <Text style={shared.muted}>
          Used for nearby recommendations. Approximate city-level location only. Skip uses IP-based city
          until you enable device location.
        </Text>
        <Text style={styles.row}>Status: {locationLabel}</Text>
        <Text style={styles.row}>Saved place: {place}</Text>
        <Text style={styles.row}>Source: {source}</Text>
        {user?.latitude != null && user?.longitude != null ? (
          <Text style={styles.row}>
            Coords: {Number(user.latitude).toFixed(5)}, {Number(user.longitude).toFixed(5)}
          </Text>
        ) : null}
        <Button title="Enable device location" onPress={() => void enableLocation()} disabled={busy} block />
        <Button title="Use approximate IP location" variant="soft" onPress={() => void useIpLocation()} disabled={busy} block />
        {Platform.OS !== 'web' ? (
          <Pressable onPress={() => void Linking.openSettings()} style={styles.linkBtn}>
            <Text style={styles.link}>Open system settings</Text>
          </Pressable>
        ) : null}
      </Surface>

      <Surface style={styles.card}>
        <Text style={shared.h3}>Notifications</Text>
        <Text style={shared.muted}>
          Needed for incoming calls and messages when the app is in the background.
        </Text>
        <Text style={styles.row}>Status: {labelFor(notifStatus)}</Text>
        <Button title="Enable notifications" onPress={() => void enableNotifications()} disabled={busy} block />
      </Surface>

      <Surface style={styles.card}>
        <Text style={shared.h3}>Camera & microphone</Text>
        <Text style={shared.muted}>
          Requested only when you start or accept a call, record a voice note, or record verification
          video. Photos use the system picker when possible.
        </Text>
        <Text style={styles.row}>Camera: {labelFor(cameraStatus)}</Text>
        <Text style={styles.row}>Microphone: {labelFor(micStatus)}</Text>
        {Platform.OS !== 'web' ? (
          <Pressable onPress={() => void Linking.openSettings()} style={styles.linkBtn}>
            <Text style={styles.link}>Manage in system settings</Text>
          </Pressable>
        ) : null}
        <Button title="Done" variant="ghost" onPress={() => navigation.goBack()} block />
      </Surface>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  card: { gap: spacing.sm },
  row: { color: colors.heading, fontSize: 14 },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.accentBright, fontWeight: '600' },
});
