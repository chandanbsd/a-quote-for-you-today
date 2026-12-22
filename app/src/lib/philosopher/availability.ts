import { Platform } from 'react-native';

/**
 * Whether the Weeping Philosopher tab exists here. It is for iPhone and iPad only:
 * the only model it may use is the one the operating system provides, and the
 * others come later (the desktop window and Android each need their own answer).
 * `Platform.OS` is `'ios'` on an iPad too. The desktop window reports `'web'`.
 *
 * A question about a capability, as `notesSupportedHere()` is, so the tab bar and the
 * route ask this and never test the platform themselves.
 */
export function philosopherSupportedHere(): boolean {
  return Platform.OS === 'ios';
}
