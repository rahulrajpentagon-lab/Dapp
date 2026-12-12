import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

type Props = {
  read?: boolean;
  pending?: boolean;
};

/**
 * WhatsApp-style receipts (outgoing only):
 * single tick = delivered, blue double = read.
 */
export function MsgTicks({ read = false, pending = false }: Props) {
  if (read) {
    return (
      <View style={styles.wrap}>
        <Ionicons name="checkmark-done" size={16} color="#34B7F1" />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, pending && styles.pending]}>
      <Ionicons name="checkmark" size={14} color="rgba(255,255,255,0.9)" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginLeft: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pending: { opacity: 0.45 },
});
