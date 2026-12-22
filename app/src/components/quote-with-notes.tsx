import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppRefreshControl } from '@/components/app-refresh-control';
import { NoteButton } from '@/components/note-button';
import { NotesPanel } from '@/components/notes-panel';
import { QuoteBackdrop } from '@/components/quote-backdrop';
import { StickyQuote } from '@/components/sticky-quote';
import { Spacing } from '@/constants/theme';
import { useNote } from '@/hooks/use-note';
import { useScrollToNotes } from '@/hooks/use-scroll-to-notes';
import { useTopInset } from '@/hooks/use-top-inset';
import type { QuoteRef } from '@/lib/notes/notes-core';

export type QuoteWithNotesProps = {
  quote: QuoteRef;
  imageUrl: string | null;
  /** Leave room in the sticky quote for the detail screen's back button. */
  reserveBackButton?: boolean;
  /** Called when the reader pulls down from the top. Without it, there is no pull to refresh. */
  onRefresh?: () => void;
  /** Whether the refresh `onRefresh` started is still running; the spinner shows while it is. */
  refreshing?: boolean;
};

/**
 * One vertical scroll with two parts: the quote exactly as before (the hero),
 * then a notes area whose quote header sticks to the top. The feather button
 * floats bottom-right, scrolls to the notes area when tapped, and fades out as
 * the notes area comes into view.
 */
export function QuoteWithNotes({
  quote,
  imageUrl,
  reserveBackButton = false,
  onRefresh,
  refreshing = false,
}: QuoteWithNotesProps) {
  const insets = useSafeAreaInsets();
  // The quote runs under the status bar, so the spinner has to start below it.
  const topInset = useTopInset();
  const { note } = useNote(quote);
  const [pageHeight, setPageHeight] = useState(0);
  const [heroHeight, setHeroHeight] = useState(0);
  const [stickyHeight, setStickyHeight] = useState(0);
  const [buttonActive, setButtonActive] = useState(true);
  const scrollY = useRef(new Animated.Value(0)).current;

  // The hero is at least one page tall; a very long text-only quote makes it taller.
  const notesOffset = Math.max(pageHeight, heroHeight);
  const { scrollRef, scrollToNotes } =
    useScrollToNotes<ScrollView>(notesOffset);

  const fade = scrollY.interpolate({
    inputRange: [0, Math.max(notesOffset * 0.5, 1)],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  // Whether the view last came to rest on the notes area. A scroll view keeps
  // its offset in points, so when rotating the device (or resizing an iPad
  // window) changes `notesOffset`, a view parked on the notes area would be
  // left short of its new start, with the tail of the hero showing above it.
  const parkedOnNotes = useRef(false);

  useEffect(() => {
    if (parkedOnNotes.current) {
      scrollRef.current?.scrollTo({ y: notesOffset, animated: false });
    }
  }, [notesOffset, scrollRef]);

  const updateButtonActive = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const parked = event.nativeEvent.contentOffset.y >= notesOffset / 2;
    parkedOnNotes.current = parked;
    setButtonActive(!parked);
  };

  return (
    <View
      testID="quote-with-notes"
      style={styles.root}
      onLayout={(event: LayoutChangeEvent) => setPageHeight(event.nativeEvent.layout.height)}>
      {pageHeight > 0 && (
        <>
          <Animated.ScrollView
            testID="quote-scroll"
            ref={scrollRef}
            stickyHeaderIndices={[1]}
            snapToOffsets={[0, notesOffset]}
            snapToEnd={false}
            decelerationRate="fast"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
              useNativeDriver: false,
            })}
            onScrollEndDrag={updateButtonActive}
            onMomentumScrollEnd={updateButtonActive}
            refreshControl={
              onRefresh ? (
                <AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} offset={topInset} />
              ) : undefined
            }>
            <View
              style={{ minHeight: pageHeight }}
              onLayout={(event: LayoutChangeEvent) => setHeroHeight(event.nativeEvent.layout.height)}>
              <QuoteBackdrop
                text={quote.text}
                author={quote.author}
                imageUrl={imageUrl}
                reserveActionSpace
                scrollable={false}
              />
            </View>
            <StickyQuote
              text={quote.text}
              author={quote.author}
              reserveBackButton={reserveBackButton}
              onLayout={(event: LayoutChangeEvent) => setStickyHeight(event.nativeEvent.layout.height)}
            />
            {/* Tall enough that scrolling to the notes area can pin the sticky quote at the top. */}
            <NotesPanel quote={quote} minHeight={Math.max(pageHeight - stickyHeight, 0)} />
          </Animated.ScrollView>

          <Animated.View
            pointerEvents={buttonActive ? 'box-none' : 'none'}
            style={[
              styles.buttonSlot,
              { right: Spacing.three, bottom: insets.bottom + Spacing.three, opacity: fade },
            ]}>
            <NoteButton hasNote={note !== undefined} onPress={scrollToNotes} />
          </Animated.View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  buttonSlot: {
    position: 'absolute',
  },
});
