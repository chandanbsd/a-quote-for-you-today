import { Platform } from 'react-native';

/**
 * Whether a scroll view here can be pulled down to refresh. Phones and tablets
 * can. React Native Web draws nothing for a `RefreshControl`, so a browser and
 * the desktop window (both report `web`) need a button instead.
 */
export function pullToRefreshAvailable(): boolean {
  return Platform.OS !== 'web';
}
