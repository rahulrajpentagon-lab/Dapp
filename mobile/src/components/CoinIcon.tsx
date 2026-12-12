import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/** Gold coin mark for wallet / plan rows (no native SVG dependency). */
export function CoinIcon({ size = 28, style }: Props) {
  const inner = Math.round(size * 0.72);
  const fontSize = Math.max(10, Math.round(size * 0.42));
  return (
    <View style={[{ width: size, height: size }, style]}>
      <View style={[styles.outer, { width: size, height: size, borderRadius: size / 2 }]}>
        <View
          style={[
            styles.inner,
            {
              width: inner,
              height: inner,
              borderRadius: inner / 2,
            },
          ]}
        >
          <Text style={[styles.mark, { fontSize, lineHeight: fontSize + 2 }]}>₹</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5C14A',
    borderWidth: 1.5,
    borderColor: '#A66B12',
    shadowColor: '#C8841A',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFE7A3',
    borderWidth: 1,
    borderColor: '#D9A032',
  },
  mark: {
    color: '#8B5A0F',
    fontWeight: '800',
    includeFontPadding: false,
  },
});
