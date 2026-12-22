import type { FlatList } from 'react-native';

import { scrollListToEnd } from './scroll-list-to-end';

describe('scrollListToEnd', () => {
  it("asks the list to scroll to its end, without animation", () => {
    const scrollToEnd = jest.fn();

    scrollListToEnd({ scrollToEnd } as unknown as FlatList<unknown>);

    expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
  });

  it('does nothing before the list exists', () => {
    expect(() => scrollListToEnd(null)).not.toThrow();
  });
});
