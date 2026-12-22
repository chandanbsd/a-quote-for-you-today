import { renderHook } from '@testing-library/react-native';

import { useScrollToNotes } from './use-scroll-to-notes';

type FakeScrollable = { scrollTo: jest.Mock };

describe('useScrollToNotes', () => {
  it('scrolls to the notes offset with animation', async () => {
    const { result } = await renderHook(() => useScrollToNotes<FakeScrollable>(800));
    const scrollTo = jest.fn();
    result.current.scrollRef.current = { scrollTo };

    result.current.scrollToNotes();

    expect(scrollTo).toHaveBeenCalledWith({ y: 800, animated: true });
  });

  it('does nothing before the scroll view is attached', async () => {
    const { result } = await renderHook(() => useScrollToNotes<FakeScrollable>(800));

    expect(() => result.current.scrollToNotes()).not.toThrow();
  });

  it('follows a changed offset', async () => {
    const { result, rerender } = await renderHook(
      ({ offset }: { offset: number }) => useScrollToNotes<FakeScrollable>(offset),
      { initialProps: { offset: 800 } }
    );
    const scrollTo = jest.fn();
    result.current.scrollRef.current = { scrollTo };

    await rerender({ offset: 1200 });
    result.current.scrollToNotes();

    expect(scrollTo).toHaveBeenCalledWith({ y: 1200, animated: true });
  });
});
