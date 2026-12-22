import type { FlatList } from 'react-native';

import { scrollListToEnd } from './scroll-list-to-end.web';

function listScrolling(element: { scrollTop: number; scrollHeight: number } | null) {
  return { getScrollableNode: () => element, scrollToEnd: jest.fn() } as unknown as FlatList<unknown> & {
    scrollToEnd: jest.Mock;
  };
}

describe('scrollListToEnd on web', () => {
  it("scrolls the element to where its content really ends, not to where the list estimates it does", () => {
    const element = { scrollTop: 0, scrollHeight: 4502 };
    const list = listScrolling(element);

    scrollListToEnd(list);

    expect(element.scrollTop).toBe(4502);
    expect(list.scrollToEnd).not.toHaveBeenCalled();
  });

  it('does nothing before the list exists or has an element', () => {
    expect(() => scrollListToEnd(null)).not.toThrow();
    expect(() => scrollListToEnd(listScrolling(null))).not.toThrow();
  });
});
