import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/styles';

type Props = {
  visible: boolean;
  onClose: () => void;
  onCamera: () => void;
  onGallery: () => void;
};

export function AddPhotoSheet({ visible, onClose, onCamera, onGallery }: Props) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const sheetWidth = Math.min(width - 16, 420);
  const maxSheet = Math.min(height * 0.25, 210);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss">
        <Pressable
          style={[
            styles.sheet,
            {
              width: sheetWidth,
              maxHeight: maxSheet,
              paddingBottom: Math.max(insets.bottom, 10) + 8,
            },
          ]}
          onPress={(e) => e.stopPropagation?.()}
        >
          <View style={styles.handle} />
          <Text style={styles.title}>Add Photo</Text>
          <View style={styles.row}>
            <Pressable
              style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
              onPress={() => {
                onClose();
                // Wait for the sheet modal to finish closing before opening the system picker.
                setTimeout(() => onCamera(), 320);
              }}
              accessibilityRole="button"
              accessibilityLabel="Camera"
            >
              <View style={styles.iconWrap}>
                <Ionicons name="camera-outline" size={26} color={colors.accentBright} />
              </View>
              <Text style={styles.optionText}>Camera</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
              onPress={() => {
                onClose();
                setTimeout(() => onGallery(), 320);
              }}
              accessibilityRole="button"
              accessibilityLabel="Gallery"
            >
              <View style={styles.iconWrap}>
                <Ionicons name="images-outline" size={26} color={colors.accentBright} />
              </View>
              <Text style={styles.optionText}>Gallery</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 10, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  sheet: {
    borderRadius: 20,
    paddingTop: 8,
    paddingHorizontal: 14,
    backgroundColor: '#1c141c',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 205, 0.18)',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 8,
  },
  title: {
    color: colors.heading,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
  },
  row: { flexDirection: 'row', gap: 10 },
  option: {
    flex: 1,
    minHeight: 88,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 180, 205, 0.22)',
    paddingVertical: 14,
  },
  optionPressed: { opacity: 0.88, backgroundColor: 'rgba(255,75,145,0.12)' },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.14)',
  },
  optionText: { color: colors.heading, fontSize: 13, fontWeight: '700' },
});
