import { useWindowDimensions } from 'react-native';

import { WIDE_BREAKPOINT } from '@/constants/layout';

/**
 * True when the window is wide enough for a list and its detail side by side.
 * Based on the window's width, never on the kind of device: an iPad in Split
 * View or a small desktop window is narrow, and gets the single-pane layout.
 */
export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}
