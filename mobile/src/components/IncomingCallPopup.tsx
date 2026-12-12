import React, { useEffect, useState } from 'react';
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CallSession } from '../api/calls';
import { colors } from '../theme/styles';
import { profileImageSource } from '../utils/profilePhotos';

type Props = {
  call: CallSession;
  onAnswer: () => void;
  onDecline: () => void;
};

/** Full-screen incoming call UI (WhatsApp-style) with vibrate ring cue. */
export function IncomingCallPopup({ call, onAnswer, onDecline }: Props) {
  const insets = useSafeAreaInsets();
  const isVideo = call.kind === 'video';
  const name = call.profile?.name || 'Someone';
  const photo = call.profile?.photos?.[0];
  const [keyboardH, setKeyboardH] = useState(0);

  // Always dismiss the chat keyboard so Decline/Answer are not covered.
  useEffect(() => {
    Keyboard.dismiss();
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardH(e.endCoordinates?.height ?? 0),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardH(0),
    );
    // Re-dismiss in case a Text-focus races the overlay.
    const t = setTimeout(() => Keyboard.dismiss(), 80);
    return () => {
      show.remove();
      hide.remove();
      clearTimeout(t);
    };
  }, [call.id]);

  useEffect(() => {
    const pattern = Platform.OS === 'ios' ? [0, 400, 200, 400] : [0, 400, 200, 400, 200, 600];
    try {
      Vibration.vibrate(pattern, true);
    } catch {
      /* ignore */
    }
    return () => {
      try {
        Vibration.cancel();
      } catch {
        /* ignore */
      }
    };
  }, [call.id]);

  const bottomPad = Math.max(insets.bottom, 12) + (keyboardH > 0 ? keyboardH : 0) + 16;

  return (
    <View
      style={[styles.overlay, { paddingTop: insets.top + 24, paddingBottom: bottomPad }]}
      pointerEvents="auto"
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={profileImageSource(photo, call.profile?.gender)} style={styles.bgImg} blurRadius={18} />
        <LinearGradient
          colors={['rgba(8,4,10,0.55)', 'rgba(8,4,10,0.35)', 'rgba(8,4,10,0.82)']}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <Text style={styles.eyebrow}>
        <Ionicons
          name={isVideo ? 'videocam' : 'call'}
          size={14}
          color="rgba(255,255,255,0.85)"
        />{' '}
        Incoming {isVideo ? 'video' : 'voice'} call
      </Text>

      <View style={styles.mid}>
        <View style={styles.avatarWrap}>
          <Image source={profileImageSource(photo, call.profile?.gender)} style={styles.avatar} />
          <View style={[styles.ring, styles.ring1]} />
          <View style={[styles.ring, styles.ring2]} />
        </View>

        <Text style={styles.name}>{name}</Text>
        <Text style={styles.sub}>is calling you now</Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            onDecline();
          }}
          style={styles.actionWrap}
          accessibilityLabel="Decline"
          hitSlop={12}
        >
          <View style={[styles.actionBtn, styles.decline]}>
            <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
          </View>
          <Text style={styles.actionLabel}>Decline</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            onAnswer();
          }}
          style={styles.actionWrap}
          accessibilityLabel="Answer"
          hitSlop={12}
        >
          <View style={[styles.actionBtn, styles.answer]}>
            <Ionicons name={isVideo ? 'videocam' : 'call'} size={28} color="#fff" />
          </View>
          <Text style={styles.actionLabel}>Answer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 5000,
    elevation: 5000,
    backgroundColor: '#0c070b',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bgImg: { width: '100%', height: '100%' },
  bgFallback: {
    flex: 1,
    backgroundColor: '#2a1824',
  },
  eyebrow: {
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.3,
  },
  mid: {
    alignItems: 'center',
    flexShrink: 1,
  },
  avatarWrap: {
    width: 168,
    height: 168,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.9)',
    zIndex: 1,
  },
  avatarLetter: {
    backgroundColor: colors.plumSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: { color: colors.plumMid, fontSize: 52, fontWeight: '800' },
  ring: {
    position: 'absolute',
    width: 168,
    height: 168,
    borderRadius: 84,
    borderWidth: 2,
    borderColor: 'rgba(125,222,176,0.45)',
  },
  ring1: { opacity: 0.7 },
  ring2: { transform: [{ scale: 1.12 }], opacity: 0.35 },
  name: {
    color: '#fff',
    fontSize: 32,
    fontWeight: '800',
    marginTop: 18,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  sub: {
    color: 'rgba(255,255,255,0.7)',
    fontWeight: '600',
    fontSize: 15,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    width: '100%',
    paddingHorizontal: 28,
    paddingTop: 12,
  },
  actionWrap: { alignItems: 'center', gap: 10 },
  actionBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  decline: { backgroundColor: '#e11d48' },
  answer: { backgroundColor: '#16a34a' },
  actionLabel: { color: 'rgba(255,255,255,0.9)', fontWeight: '700', fontSize: 13 },
});
