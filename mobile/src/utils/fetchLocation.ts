import * as Location from 'expo-location';

export type GeoPlace = {
  country: string;
  state: string;
  city: string;
};

export type LocationLookupResult =
  | { ok: true; place: GeoPlace }
  | { ok: false; reason: 'permission_denied' | 'unavailable' | 'timeout' };

/** Device location + reverse geocode. Optionally prompts for permission. */
export async function fetchAutoLocation(options?: {
  requestPermission?: boolean;
}): Promise<GeoPlace | null> {
  const result = await resolveAutoLocation(options);
  return result.ok ? result.place : null;
}

export async function resolveAutoLocation(options?: {
  requestPermission?: boolean;
}): Promise<LocationLookupResult> {
  let timeout: ReturnType<typeof setTimeout> | number | undefined;
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted && options?.requestPermission && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (!permission.granted) {
      return { ok: false, reason: 'permission_denied' };
    }

    const geocode = async () => {
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: false,
      });
      const [place] = await Location.reverseGeocodeAsync({
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      return place;
    };

    const place = await Promise.race([
      geocode(),
      new Promise<undefined>((resolve) => {
        timeout = setTimeout(resolve, 15_000);
      }),
    ]);

    if (!place) {
      return { ok: false, reason: 'timeout' };
    }

    const city = place.city || place.district || place.subregion;
    if (!city) {
      return { ok: false, reason: 'unavailable' };
    }

    return {
      ok: true,
      place: {
        country: place.country || '',
        state: place.region || place.subregion || '',
        city,
      },
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  } finally {
    clearTimeout(timeout);
  }
}
