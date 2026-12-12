import React, { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

const ICONS = [
  'heart-outline',
  'chatbubble-outline',
  'flower-outline',
  'sparkles-outline',
  'star-outline',
  'musical-notes-outline',
  'paw-outline',
  'cafe-outline',
  'airplane-outline',
  'gift-outline',
] as const;

/** Soft doodle wallpaper behind the chat thread (design mock). */
export function ChatWallpaper() {
  const { width, height } = useWindowDimensions();
  const cells = useMemo(() => {
    const col = Math.max(6, Math.ceil(width / 56));
    const row = Math.max(10, Math.ceil(height / 56));
    const items: { key: string; name: (typeof ICONS)[number]; left: number; top: number; rot: number }[] = [];
    for (let r = 0; r < row; r += 1) {
      for (let c = 0; c < col; c += 1) {
        const i = (r * col + c) % ICONS.length;
        items.push({
          key: `${r}-${c}`,
          name: ICONS[i],
          left: c * 56 + (r % 2 === 0 ? 8 : 28),
          top: r * 56 + 10,
          rot: ((r + c) % 5) * 8 - 16,
        });
      }
    }
    return items;
  }, [height, width]);

  return (
    <View pointerEvents="none" style={styles.wrap} accessibilityElementsHidden>
      {cells.map((cell) => (
        <View
          key={cell.key}
          style={[
            styles.icon,
            { left: cell.left, top: cell.top, transform: [{ rotate: `${cell.rot}deg` }] },
          ]}
        >
          <Ionicons name={cell.name} size={16} color="rgba(255,180,205,0.09)" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#16080f',
    overflow: 'hidden',
  },
  icon: {
    position: 'absolute',
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
