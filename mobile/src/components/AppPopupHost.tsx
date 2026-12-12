import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  currentAppVersion,
  dismissPopup,
  fetchActivePopup,
  isPopupMandatory,
  isPopupRelevant,
  trackPopupClick,
  type AppPopup,
  type PopupButton,
  type PopupDesign,
} from '../api/popups';
import type { AppStackParamList } from '../navigation/types';
import { colors, radius } from '../theme/styles';

type NavRef = NavigationContainerRefWithCurrent<AppStackParamList>;

type Props = {
  navigationRef?: NavRef;
};

const PLAY_STORE_FALLBACK = 'https://play.google.com/store/apps/details?id=com.ixoya.mobile';

/** Internal screens a popup button may open; keys are matched case-insensitively. */
const ROUTE_HANDLERS: Record<string, (nav: NavRef) => void> = {
  referearn: (nav) => nav.navigate('ReferralDashboard'),
  referral: (nav) => nav.navigate('ReferralDashboard'),
  referraldashboard: (nav) => nav.navigate('ReferralDashboard'),
  talkpay: (nav) => nav.navigate('TalkPay', { action: 'chat' }),
  wallet: (nav) => nav.navigate('TalkPay', { action: 'chat' }),
  editprofile: (nav) => nav.navigate('EditProfile', { initialStep: 'photos' }),
  verification: (nav) => nav.navigate('EditProfile', { initialStep: 'photos' }),
  // There is no standalone BankDetails screen; payout details live on the "earn" step.
  bankdetails: (nav) => nav.navigate('EditProfile', { initialStep: 'earn' }),
  bank_details: (nav) => nav.navigate('EditProfile', { initialStep: 'earn' }),
  support: (nav) => nav.navigate('Support'),
  alerts: (nav) => nav.navigate('Alerts'),
  home: (nav) => nav.navigate('Tabs', { screen: 'Home' }),
};

const SIZE_WIDTH: Record<PopupDesign['size'], number> = { small: 300, medium: 380, large: 460 };
const SIZE_IMAGE_HEIGHT: Record<PopupDesign['size'], number> = { small: 110, medium: 150, large: 190 };

const DEFAULT_DESIGN: PopupDesign = {
  bgColor: null,
  titleColor: null,
  bodyColor: null,
  size: 'medium',
  displayStyle: 'bottom_sheet',
  showClose: true,
  rounded: true,
  autoCloseSeconds: null,
  mandatory: false,
};

function isDarkColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.slice(0, 6);
  const value = parseInt(full, 16);
  if (Number.isNaN(value)) return false;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 < 150;
}

function storeUrl(popup: AppPopup, button: PopupButton, kind: 'android' | 'ios'): string | null {
  const own = kind === 'android' ? popup.androidUrl : popup.iosUrl;
  return own || button.url || (kind === 'android' ? PLAY_STORE_FALLBACK : null);
}

/**
 * Shows the admin in-app popup for this member. The server already applies the schedule,
 * audience, targeting and frequency rules and returns at most one popup (highest priority first).
 */
export function AppPopupHost({ navigationRef }: Props) {
  const [popup, setPopup] = useState<AppPopup | null>(null);
  const handled = useRef<Set<number>>(new Set());
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [imageFailed, setImageFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchActivePopup();
      const next = res.notification || res.notifications?.[0] || null;
      const usable =
        next && !handled.current.has(next.id) && isPopupRelevant(next) ? next : null;
      setPopup((prev) => (prev && usable && prev.id === usable.id ? prev : usable));
    } catch {
      /* keep the current screen if the API is unreachable */
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void load());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      cancelAnimationFrame(frame);
      sub.remove();
    };
  }, [load]);

  useEffect(() => {
    setImageFailed(false);
  }, [popup?.id]);

  const design: PopupDesign = useMemo(
    () => ({ ...DEFAULT_DESIGN, ...(popup?.design || {}) }),
    [popup?.design],
  );
  const mandatory = popup ? isPopupMandatory(popup) : false;
  const isUpdate = popup?.type === 'app_update';

  const close = useCallback(async () => {
    if (!popup || handled.current.has(popup.id)) return;
    handled.current.add(popup.id);
    setPopup(null);
    try {
      await dismissPopup(popup.id);
    } catch {
      // The popup stays closed for this app session if the dismissal cannot sync.
    }
  }, [popup]);

  const requestClose = useCallback(() => {
    if (!mandatory) void close();
  }, [close, mandatory]);

  useEffect(() => {
    const seconds = design.autoCloseSeconds;
    if (!popup || mandatory || !seconds || seconds <= 0) return undefined;
    const timer = setTimeout(() => void close(), seconds * 1000);
    return () => clearTimeout(timer);
  }, [popup, design.autoCloseSeconds, mandatory, close]);

  const buttons: PopupButton[] = useMemo(() => {
    if (!popup) return [];
    let list = (popup.buttons || []).slice(0, 3);
    if (isUpdate && !list.some((b) => ['update', 'play_store', 'app_store'].includes(b.action))) {
      list = [{ text: 'Update now', style: 'primary', action: 'update' } as PopupButton, ...list].slice(0, 3);
    }
    if (list.length === 0) {
      list = [{ text: 'Got it', style: 'primary', action: 'close' }];
    }
    return list.filter((b) => {
      if (!mandatory) return true;
      if (b.action === 'later') return false;
      return !(isUpdate && b.action === 'close');
    });
  }, [popup, mandatory, isUpdate]);

  const openUrl = useCallback(async (url: string | null | undefined): Promise<boolean> => {
    if (!url) return false;
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      if (url.startsWith('market://')) {
        try {
          await Linking.openURL(PLAY_STORE_FALLBACK);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }, []);

  const onButton = useCallback(
    async (button: PopupButton) => {
      if (!popup) return;
      void trackPopupClick(popup.id).catch(() => undefined);

      let opened = true;
      switch (button.action) {
        case 'close':
        case 'later':
          break;
        case 'external_url':
          opened = await openUrl(button.url);
          break;
        case 'play_store':
          opened = await openUrl(storeUrl(popup, button, 'android'));
          break;
        case 'app_store':
          opened = await openUrl(storeUrl(popup, button, 'ios'));
          break;
        case 'update': {
          const kind = Platform.OS === 'ios' ? 'ios' : 'android';
          opened = await openUrl(storeUrl(popup, button, kind));
          break;
        }
        case 'route': {
          const key = String(button.route || '').replace(/\s+/g, '').toLowerCase();
          const handler = ROUTE_HANDLERS[key];
          if (handler && navigationRef?.isReady?.()) handler(navigationRef);
          else opened = false;
          break;
        }
        default:
          break;
      }

      // Mandatory popups stay up until the member actually leaves for the update / destination.
      if (mandatory && button.action !== 'close') return;
      if (opened || button.action === 'close' || button.action === 'later') await close();
    },
    [popup, mandatory, navigationRef, openUrl, close],
  );

  if (!popup) return null;

  const isBanner = design.displayStyle === 'banner';
  const isCenter = design.displayStyle === 'center';
  const maxWidth = SIZE_WIDTH[design.size] ?? SIZE_WIDTH.medium;
  const cardWidth = isBanner ? width - 20 : Math.min(width - 28, maxWidth);
  const bg = design.bgColor || colors.elev;
  const dark = design.bgColor ? isDarkColor(design.bgColor) : true;
  const titleColor = design.titleColor || (design.bgColor && !dark ? '#1a1016' : colors.heading);
  const bodyColor = design.bodyColor || (design.bgColor && !dark ? '#4a3a42' : colors.muted);
  const corner = design.rounded ? radius.xl : 4;
  const showImage = !!popup.imageUrl && !imageFailed;
  const version = currentAppVersion();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={requestClose}>
      <Pressable
        style={[
          styles.backdrop,
          isCenter && styles.backdropCenter,
          isBanner && [styles.backdropBanner, { paddingTop: insets.top + 8 }],
        ]}
        onPress={requestClose}
        accessibilityLabel={mandatory ? undefined : 'Dismiss'}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              width: cardWidth,
              backgroundColor: bg,
              borderRadius: corner,
              paddingBottom: isCenter || isBanner ? 16 : Math.max(insets.bottom, 14) + 8,
              maxHeight: '86%',
            },
            isBanner && styles.sheetBanner,
          ]}
          onPress={(e) => e.stopPropagation?.()}
        >
          {!isCenter && !isBanner ? <View style={styles.handle} /> : null}
          {design.showClose && !mandatory ? (
            <Pressable
              style={styles.closeButton}
              onPress={requestClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={20} color={titleColor} />
            </Pressable>
          ) : null}

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {showImage ? (
              <Image
                source={{ uri: popup.imageUrl as string }}
                style={[
                  styles.image,
                  { height: isBanner ? 90 : SIZE_IMAGE_HEIGHT[design.size], borderRadius: design.rounded ? radius.md : 2 },
                ]}
                resizeMode="cover"
                onError={() => setImageFailed(true)}
                accessibilityIgnoresInvertColors
              />
            ) : null}
            <Text style={[styles.title, { color: titleColor }]}>{popup.title}</Text>
            <Text style={[styles.body, { color: bodyColor }]}>{popup.body}</Text>
            {isUpdate && (popup.latestVersion || popup.releaseNotes) ? (
              <View style={styles.updateBox}>
                {popup.latestVersion ? (
                  <Text style={[styles.updateVersion, { color: titleColor }]}>
                    {version ? `Version ${version} → ${popup.latestVersion}` : `Version ${popup.latestVersion}`}
                  </Text>
                ) : null}
                {popup.releaseNotes ? (
                  <Text style={[styles.body, { color: bodyColor }]}>{popup.releaseNotes}</Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.buttonRow}>
            {buttons.map((button, index) => (
              <PopupActionButton
                key={`${button.action}-${index}`}
                button={button}
                popupBg={bg}
                rounded={design.rounded}
                onPress={() => void onButton(button)}
              />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function PopupActionButton({
  button,
  popupBg,
  rounded,
  onPress,
}: {
  button: PopupButton;
  popupBg: string;
  rounded: boolean;
  onPress: () => void;
}) {
  const custom = button.color || null;
  const base = {
    primary: { bg: custom || colors.accentBright, fg: custom ? (isDarkColor(custom) ? '#ffffff' : '#2a0a14') : '#2a0a14', border: 'transparent' },
    secondary: { bg: custom || 'rgba(255,255,255,0.12)', fg: custom ? (isDarkColor(custom) ? '#ffffff' : '#2a0a14') : colors.heading, border: 'transparent' },
    outline: { bg: 'transparent', fg: custom || colors.accentBright, border: custom || colors.accentBright },
    danger: { bg: custom || '#d6334a', fg: '#ffffff', border: 'transparent' },
    link: { bg: 'transparent', fg: custom || colors.muted, border: 'transparent' },
  }[button.style] || { bg: colors.accentBright, fg: '#2a0a14', border: 'transparent' };
  const fg =
    button.style === 'secondary' && !custom && !isDarkColor(popupBg) ? '#1a1016' : base.fg;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: base.bg,
          borderColor: base.border,
          borderWidth: base.border === 'transparent' ? 0 : 1.5,
          borderRadius: rounded ? radius.pill : 6,
        },
        button.style === 'link' && styles.buttonLink,
        pressed && styles.buttonPressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={button.text}
    >
      <Text style={[styles.buttonText, { color: fg }]}>{button.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 4, 8, 0.72)',
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: 14,
  },
  backdropCenter: {
    justifyContent: 'center',
  },
  backdropBanner: {
    justifyContent: 'flex-start',
    backgroundColor: 'rgba(8, 4, 8, 0.45)',
  },
  sheet: {
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 10,
  },
  sheetBanner: {
    paddingTop: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 6,
  },
  closeButton: {
    position: 'absolute',
    top: 10,
    right: 12,
    zIndex: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  content: {
    gap: 10,
    paddingRight: 4,
  },
  image: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    paddingRight: 28,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  updateBox: {
    gap: 6,
    paddingTop: 4,
  },
  updateVersion: {
    fontSize: 14,
    fontWeight: '700',
  },
  buttonRow: {
    gap: 8,
    marginTop: 4,
  },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonLink: {
    minHeight: 40,
  },
  buttonPressed: {
    opacity: 0.88,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
