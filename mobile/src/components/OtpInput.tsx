import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors } from '../theme/styles';

type Props = {
  value: string;
  onChange: (code: string) => void;
  length?: number;
  autoFocus?: boolean;
  onFocus?: TextInputProps['onFocus'];
};

export function OtpInput({ value, onChange, length = 6, autoFocus = true, onFocus }: Props) {
  const refs = useRef<Array<{ focus: () => void } | null>>([]);
  const [rowWidth, setRowWidth] = useState(0);
  const digits = value.padEnd(length, ' ').slice(0, length).split('');
  const gap = 8;
  const boxWidth = rowWidth > 0
    ? Math.min(48, Math.max(32, (rowWidth - gap * (length - 1)) / length))
    : 48;

  useEffect(() => {
    if (!autoFocus) return;
    const id = setTimeout(() => {
      refs.current[0]?.focus();
    }, 80);
    return () => clearTimeout(id);
  }, [autoFocus]);

  const setAt = (index: number, char: string) => {
    const next = value.split('');
    while (next.length < length) next.push('');
    next[index] = char;
    onChange(next.join('').replace(/\s/g, '').slice(0, length));
  };

  return (
    <View style={styles.row} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
      {digits.map((digit, index) => (
        <TextInput
          key={index}
          ref={(el: any) => {
            refs.current[index] = el;
          }}
          style={[styles.box, { width: boxWidth, fontSize: Math.min(22, boxWidth * 0.48) }]}
          value={digit.trim()}
          keyboardType="number-pad"
          onFocus={onFocus}
          maxLength={1}
          autoFocus={autoFocus && index === 0}
          selectTextOnFocus
          onChangeText={(text) => {
            const cleaned = text.replace(/\D/g, '').slice(-1);
            setAt(index, cleaned);
            if (cleaned && index < length - 1) {
              refs.current[index + 1]?.focus();
            }
          }}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'Backspace' && !digit.trim() && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    width: '100%',
  },
  box: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    color: colors.heading,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
  },
});
