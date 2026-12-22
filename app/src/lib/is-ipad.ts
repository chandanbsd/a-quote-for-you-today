import { Platform } from 'react-native';

/**
 * True on an iPad. `isPad` exists on iOS only, so it is read behind the OS test.
 * For the things only an iPad draws over an app (a floating tab bar, window
 * controls); layout that depends on room still goes by window width.
 */
export function isIPad(): boolean {
  return Platform.OS === 'ios' && Platform.isPad;
}
