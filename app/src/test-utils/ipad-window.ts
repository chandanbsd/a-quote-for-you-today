import { act } from '@testing-library/react-native';
import { Dimensions, Platform } from 'react-native';

type Size = { width: number; height: number; scale: number; fontScale: number };

/** The screen of an iPad Pro 11-inch, in points. */
export const IPAD_SCREEN: Size = { width: 834, height: 1210, scale: 2, fontScale: 1 };

/** A narrow floating window on that screen: smaller than it, so the OS draws window controls. */
export const FLOATING_WINDOW: Size = { ...IPAD_SCREEN, width: 375, height: 1146 };

// `isPad` exists on iOS only, so the cross-platform `Platform` type leaves it out.
const platformWithIsPad = Platform as unknown as { isPad: boolean };

const ORIGINAL_DIMENSIONS = {
  window: Dimensions.get('window'),
  screen: Dimensions.get('screen'),
};

/**
 * Makes the app believe it runs on an iPad whose window is `window` on
 * IPAD_SCREEN (the whole screen unless said otherwise). Pair with
 * `resetIPadWindow` in `afterEach`.
 */
export function mockIPadWindow(window: Size = IPAD_SCREEN) {
  jest.spyOn(platformWithIsPad, 'isPad', 'get').mockReturnValue(true);
  Dimensions.set({ window, screen: IPAD_SCREEN });
}

/** Undoes `mockIPadWindow`. Async because components still mounted hear the size change. */
export async function resetIPadWindow() {
  jest.restoreAllMocks();
  await act(async () => Dimensions.set(ORIGINAL_DIMENSIONS));
}
