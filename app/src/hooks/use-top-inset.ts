import { useContext, useSyncExternalStore } from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import { isIPad } from '@/lib/is-ipad';

function subscribeToSizeChanges(onChange: () => void) {
  const subscription = Dimensions.addEventListener('change', onChange);
  return () => subscription.remove();
}

/**
 * Whether this is an iPad window that does not cover the whole screen: a
 * floating window, a tiled one, or one sharing the screen in Split View. The
 * answer is a boolean on purpose: `useSyncExternalStore` needs a snapshot that
 * compares equal when nothing changed, and React Compiler would otherwise
 * remember one reading of `Dimensions` for good.
 */
function isSmallerThanScreen(): boolean {
  if (!isIPad()) return false;

  const window = Dimensions.get('window');
  const screen = Dimensions.get('screen');
  return window.width < screen.width || window.height < screen.height;
}

/**
 * The safe-area top inset, and whether the window controls need more room than
 * it gives. Without a safe-area provider, as in a unit test that does not care,
 * the inset counts as 0.
 */
function useTopInsetParts() {
  const safeAreaTop = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const floating = useSyncExternalStore(subscribeToSizeChanges, isSmallerThanScreen);

  return { safeAreaTop, floating };
}

/**
 * How far down from the top of the window content has to start to stay clear
 * of what the system draws there: the safe-area inset (status bar, and on an
 * iPad the floating tab bar), or in a floating iPad window at least the room
 * its window controls take, which the safe area does not include.
 */
export function useTopInset(): number {
  const { safeAreaTop, floating } = useTopInsetParts();

  return floating ? Math.max(safeAreaTop, WINDOW_CONTROLS_CLEARANCE) : safeAreaTop;
}

/**
 * What the window controls add on top of the safe-area inset: `useTopInset()`
 * minus the inset. For a view inside a native `SafeAreaView`, which pads the
 * inset itself, so only this part is still missing.
 */
export function useWindowControlsExtraInset(): number {
  const { safeAreaTop, floating } = useTopInsetParts();

  return floating ? Math.max(0, WINDOW_CONTROLS_CLEARANCE - safeAreaTop) : 0;
}
