import React, { useState, useSyncExternalStore } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { colors, radius } from '../theme/styles';
import { hasAppFailure, setAppFailure, subscribeAppFailure } from '../utils/appFailure';
import { Button } from './Button';

export class AppFailureBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    setAppFailure(true);
  }

  render() {
    return this.state.failed ? <View style={styles.fallback} /> : this.props.children;
  }
}

export function AppFailureHost({ onRefresh }: { onRefresh: () => void | Promise<void> }) {
  const visible = useSyncExternalStore(subscribeAppFailure, hasAppFailure);
  const [reloading, setReloading] = useState(false);
  const versionLabel = String(
    Constants.expoConfig?.android?.versionCode
      ?? Constants.nativeBuildVersion
      ?? Constants.expoConfig?.version
      ?? '',
  );

  const refresh = async () => {
    if (reloading) return;
    setReloading(true);
    setAppFailure(false);
    try {
      await Promise.resolve(onRefresh());
    } catch {
      // Remount/recovery already attempted; keep the modal closed so the user can continue.
    } finally {
      setReloading(false);
      setAppFailure(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setAppFailure(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Connection issue</Text>
          <Text style={styles.message}>
            Could not reach Ixoya. Check your internet, then tap Retry. You can also dismiss and continue.
          </Text>
          {versionLabel ? <Text style={styles.version}>Build {versionLabel}</Text> : null}
          <Button title="Retry" block loading={reloading} onPress={() => void refresh()} />
          <Button title="Dismiss" variant="ghost" block disabled={reloading} onPress={() => setAppFailure(false)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(8,4,8,0.55)',
  },
  card: {
    width: '100%', maxWidth: 310, padding: 18, gap: 10, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.elev,
  },
  title: { color: colors.heading, fontSize: 18, fontWeight: '800' },
  message: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  version: { color: colors.softText, fontSize: 12 },
  fallback: { flex: 1, backgroundColor: colors.elev },
});
