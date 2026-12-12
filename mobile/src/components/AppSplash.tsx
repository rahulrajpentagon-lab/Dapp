import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Brand } from './Brand';

export function AppSplash() {
  return (
    <View style={styles.root} accessibilityLabel="Ixoya">
      <Brand size="lg" imageStyle={styles.logo} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#120a12',
    paddingHorizontal: 28,
  },
  logo: {
    height: 112,
    width: Math.round(112 * (1252 / 624)),
  },
});
