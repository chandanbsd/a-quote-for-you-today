import { useCallback, useRef } from 'react';

type Scrollable = {
  scrollTo(options: { y: number; animated: boolean }): void;
};

/** Holds a scroll view's ref and a function that scrolls to the start of the notes area. */
export function useScrollToNotes<T extends Scrollable>(notesOffset: number) {
  const scrollRef = useRef<T | null>(null);

  const scrollToNotes = useCallback(() => {
    scrollRef.current?.scrollTo({ y: notesOffset, animated: true });
  }, [notesOffset]);

  return { scrollRef, scrollToNotes };
}
