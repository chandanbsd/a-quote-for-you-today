import type { FlatList } from 'react-native';

/** Scrolls a list to its end, without animation. The web version is `scroll-list-to-end.web.ts`. */
export function scrollListToEnd<T>(list: FlatList<T> | null): void {
  list?.scrollToEnd({ animated: false });
}
