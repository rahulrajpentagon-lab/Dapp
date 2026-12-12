import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

type Measurable = {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

/** Only compensate for the part of a viewport that Android did not resize. */
export function useAndroidKeyboardOverlap(getViewport: () => Measurable | null | undefined) {
  const [overlap, setOverlap] = useState(0);
  const measureVersion = useRef(0);

  const measure = useCallback(() => {
    if (Platform.OS !== 'android') return;
    const keyboard = Keyboard.metrics();
    const version = ++measureVersion.current;
    if (!keyboard) {
      setOverlap(0);
      return;
    }
    getViewport()?.measureInWindow((_x, top, _width, height) => {
      if (version === measureVersion.current) {
        setOverlap(Math.max(0, Math.ceil(top + height - keyboard.screenY)));
      }
    });
  }, [getViewport]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', measure);
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      measureVersion.current += 1;
      setOverlap(0);
    });
    measure();
    return () => {
      measureVersion.current += 1;
      show.remove();
      hide.remove();
    };
  }, [measure]);

  return { overlap, measure };
}
