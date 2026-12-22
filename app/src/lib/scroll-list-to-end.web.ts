import type { FlatList } from 'react-native';

/**
 * On web `FlatList.scrollToEnd` works from estimated card sizes and stops short of
 * the real end: by about 57 points in the desktop window, which left the newest
 * card cut off. The element that scrolls knows where its content really ends.
 */
export function scrollListToEnd<T>(list: FlatList<T> | null): void {
  const element = list?.getScrollableNode() as HTMLElement | null | undefined;
  if (element) element.scrollTop = element.scrollHeight;
}
