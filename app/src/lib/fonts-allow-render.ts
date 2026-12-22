import { isDesktopShell } from '@/lib/is-desktop-shell';

/**
 * Whether the app may draw its first screen as far as fonts go.
 *
 * Phones and browsers wait for the fonts, so text never appears in the wrong
 * face and then jumps. The desktop shell does not wait: its window is a WKWebView,
 * which does not call itself Safari, so expo-font watches each font with a
 * FontFaceObserver, and WebKit never settles some of those promises while the
 * font file is still being fetched. `useFonts` then stays false until its
 * 12 second timeout and the window is blank for all of it. The fonts ship inside
 * the app and load in milliseconds, and the browser swaps them in when they do.
 */
export function fontsAllowRender({
  fontsLoaded,
  fontError,
}: {
  fontsLoaded: boolean;
  fontError: Error | null;
}): boolean {
  return isDesktopShell() || fontsLoaded || fontError !== null;
}
