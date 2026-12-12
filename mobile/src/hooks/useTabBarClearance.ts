import { useSystemBottomInset } from './useSystemBottomInset';

const TAB_BAR_HEIGHT = 64;
const TAB_BAR_GAP = 10;

/** Extra bottom padding so content clears the floating tab bar + system nav. */
export function useTabBarClearance(extra = 24) {
  const bottomInset = useSystemBottomInset();
  return TAB_BAR_HEIGHT + TAB_BAR_GAP + bottomInset + extra;
}

export { TAB_BAR_HEIGHT, TAB_BAR_GAP };
