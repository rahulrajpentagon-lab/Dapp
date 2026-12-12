import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { updateMyLocation } from '../api/profile';
import { resolveAutoLocation } from '../utils/fetchLocation';

const promptKey = (userId: number | string) => `ixoya.locationPrompt.v1.${userId}`;

export type LocationPromptState = 'pending' | 'enabled' | 'skipped';

export async function getLocationPromptState(userId: number | string): Promise<LocationPromptState> {
  try {
    const value = await AsyncStorage.getItem(promptKey(userId));
    if (value === 'enabled' || value === 'skipped') return value;
  } catch {
    /* ignore */
  }
  return 'pending';
}

export async function setLocationPromptState(
  userId: number | string,
  state: Exclude<LocationPromptState, 'pending'>,
): Promise<void> {
  try {
    await AsyncStorage.setItem(promptKey(userId), state);
  } catch {
    /* ignore */
  }
}

/** Native dialog + coarse GPS; overrides any prior IP place on the server. */
export async function enableDeviceLocation(): Promise<boolean> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (!permission.granted) return false;

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        // Avoid an extra Android settings dialog — one system Allow is enough.
        mayShowUserSettingsDialog: false,
      }),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), 15_000);
      }),
    ]);
    if (!position) {
      const fallback = await resolveAutoLocation({ requestPermission: false });
      if (!fallback.ok) return false;
      await updateMyLocation({
        city: fallback.place.city,
        state: fallback.place.state,
        country: fallback.place.country || 'India',
        source: 'gps',
      });
      return true;
    }

    const [place] = await Location.reverseGeocodeAsync({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    });
    const city = place?.city || place?.district || place?.subregion;
    if (!city) return false;

    await updateMyLocation({
      city,
      state: place?.region || place?.subregion || '',
      country: place?.country || 'India',
      source: 'gps',
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy ?? undefined,
    });
    return true;
  } catch {
    return false;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/** Skip GPS — store approximate place from server-side IP lookup. */
export async function skipWithIpLocation(): Promise<boolean> {
  try {
    await updateMyLocation({ source: 'ip' });
    return true;
  } catch {
    return false;
  }
}
