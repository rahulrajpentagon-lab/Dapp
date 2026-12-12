import React from 'react';
import {
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '../components/Brand';
import { openLegalDoc } from '../navigation/openLegal';
import type { AuthStackParamList, LegalDocParam } from '../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Welcome'>;

const welcomeImage = require('../../assets/welcome-couple-hot.jpg');

const WELCOME_LEGAL: { label: string; doc: LegalDocParam }[] = [
  { label: 'About', doc: 'about' },
  { label: 'Terms', doc: 'terms' },
  { label: 'Privacy', doc: 'privacy' },
  { label: 'Support', doc: 'support' },
];

/** Logged-out home: couple photo, Ixoya logo, focused Register / Log in. */
export function WelcomeScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ImageBackground source={welcomeImage} style={styles.image} resizeMode="cover">
        <LinearGradient
          colors={['rgba(12,6,10,0.45)', 'transparent', 'rgba(12,6,10,0.55)', 'rgba(12,6,10,0.96)']}
          locations={[0, 0.28, 0.58, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={[styles.logoWrap, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
          <Brand size="lg" />
        </View>

        <View
          style={[
            styles.ctaWrap,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
        >
          <Pressable
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            onPress={() => navigation.navigate('Register')}
            accessibilityRole="button"
            accessibilityLabel="Register"
          >
            <Text style={styles.primaryText}>Register</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="button"
            accessibilityLabel="Log in"
          >
            <Text style={styles.secondaryText}>Log in</Text>
          </Pressable>
          <View style={styles.legalRow}>
            {WELCOME_LEGAL.map((item, i) => (
              <React.Fragment key={item.doc}>
                {i > 0 ? <Text style={styles.legalDot}>·</Text> : null}
                <Pressable onPress={() => openLegalDoc(navigation, item.doc)} hitSlop={8}>
                  <Text style={styles.legalLink}>{item.label}</Text>
                </Pressable>
              </React.Fragment>
            ))}
          </View>
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0c060a',
  },
  image: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
  logoWrap: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  ctaWrap: {
    paddingHorizontal: 22,
    gap: 14,
  },
  primaryBtn: {
    minHeight: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ff4b91',
    shadowColor: '#ff4b91',
    shadowOpacity: 0.55,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  primaryText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  secondaryBtn: {
    minHeight: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  secondaryText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },
  legalRow: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  legalLink: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12,
    fontWeight: '600',
  },
  legalDot: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 12,
  },
});
