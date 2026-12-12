import React, { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme/styles';
import { showWalletPrompt, subscribeWalletPrompt, type WalletPrompt } from '../utils/coinAlerts';

export function WalletPromptHost() {
  const [prompt, setPrompt] = useState<WalletPrompt | null>(null);
  useEffect(() => subscribeWalletPrompt(setPrompt), []);
  const close = () => showWalletPrompt(null);
  const act = (callback?: () => void) => {
    close();
    callback?.();
  };

  const primaryLabel = prompt?.primaryLabel || (prompt?.onRecharge ? 'Recharge & Connect' : 'OK');

  return (
    <Modal visible={!!prompt} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.card} onPress={(event) => event.stopPropagation()}>
          <View style={styles.icon}>
            <Ionicons name="wallet" size={24} color="#fff" />
          </View>
          <Text style={styles.title}>{prompt?.title}</Text>
          <Text style={styles.message}>{prompt?.message}</Text>
          {prompt?.balanceLabel ? <Text style={styles.balance}>{prompt.balanceLabel}</Text> : null}
          {prompt?.onRecharge ? (
            <Pressable style={styles.primary} onPress={() => act(prompt.onRecharge)} accessibilityRole="button">
              <Text style={styles.primaryText}>{primaryLabel}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.dismiss} onPress={() => act(prompt?.onContinue)} accessibilityRole="button">
            <Text style={styles.dismissText}>Later</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,4,8,0.55)',
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: 16,
    paddingBottom: 28,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.heading, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  message: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  balance: { color: colors.heading, fontSize: 15, fontWeight: '700', marginBottom: 2 },
  primary: {
    width: '100%',
    minHeight: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBright,
    marginTop: 4,
  },
  primaryText: { color: '#2a0a14', fontSize: 15, fontWeight: '800' },
  dismiss: { paddingVertical: 8, paddingHorizontal: 18 },
  dismissText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
