import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppRefreshControl } from '@/components/app-refresh-control';
import { EmptyDetail } from '@/components/empty-detail';
import { HistoryCard } from '@/components/history-card';
import { QuoteDetail } from '@/components/quote-detail';
import { RefreshButton } from '@/components/refresh-button';
import { RefreshFailedNotice } from '@/components/refresh-failed-notice';
import { SplitView } from '@/components/split-view';
import { ThemedText } from '@/components/themed-text';
import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useIsWide } from '@/hooks/use-is-wide';
import { useTopInset } from '@/hooks/use-top-inset';
import { resolveImageUrl } from '@/lib/api-client';
import { isIPad } from '@/lib/is-ipad';
import { pullToRefreshAvailable } from '@/lib/pull-to-refresh';
import { scrollListToEnd } from '@/lib/scroll-list-to-end';
import type { HistoryItem } from '@/types/quote';
import type { RefreshStatus } from '@/types/refresh';

const STAGGER_STEP_MS = 60;
const MAX_STAGGER_STEPS = 8;

/** Closer to the end than this, the reader counts as still at the newest quote. */
const END_FOLLOW_DISTANCE = 80;

export type HistoryBrowserProps = {
  status: 'loading' | 'success' | 'error';
  /** Newest first, as the API pages them. */
  items: HistoryItem[];
  isLoadingMore: boolean;
  loadMoreError: boolean;
  refreshStatus: RefreshStatus;
  loadMore: () => void;
  retry: () => void;
  /** Fetch the newest quotes again, keeping the list. Pulling down at the top of the list calls it. */
  refresh: () => void;
  /** Called when a quote is chosen on a window too narrow for two panes (otherwise it opens beside the list). */
  onOpen: (item: HistoryItem) => void;
};

/** The History list and its loading, error and empty states. Takes plain props so it can be tested. */
export function HistoryBrowser({
  status,
  items,
  isLoadingMore,
  loadMoreError,
  refreshStatus,
  loadMore,
  retry,
  refresh,
  onOpen,
}: HistoryBrowserProps) {
  const listRef = useRef<FlatList<HistoryItem>>(null);
  const hasScrolledToEnd = useRef(false);
  // The list opens at the newest quote and stays there while it grows around the
  // reader (pictures finishing loading make the cards taller after the first
  // layout, and a one-off scroll to the end then stops short), until they scroll
  // up on purpose. It follows the end again when they scroll back to it.
  const followingEnd = useRef(true);
  const lastOffset = useRef(0);

  // A refresh puts the quotes published since at the bottom, and the reader pulled
  // down at the top, so they would see nothing happen. When the newest quote changes
  // (to another, or to none while the list loads again), follow the end again: the
  // list is about to grow there. A layout effect, so that it has run before the
  // platform reports the new size, which is when the list scrolls.
  const newestId = items[0]?.id;
  const previousNewestId = useRef(newestId);
  useLayoutEffect(() => {
    if (previousNewestId.current !== undefined && newestId !== previousNewestId.current) {
      followingEnd.current = true;
    }
    previousNewestId.current = newestId;
  }, [newestId]);

  // `useQuoteHistory` keeps items newest-first (matching the API's own
  // pagination order). The feed displays oldest-at-top, newest-at-bottom,
  // so the display order is simply the reverse of the fetched order.
  //
  // We deliberately do NOT use FlatList's `inverted` prop to achieve the
  // "opens scrolled to the bottom" effect: on this RN/iOS setup, `inverted`
  // was found (via a real on-device screenshot comparison — see git history
  // for this file) to composite every rendered cell with a uniform dark
  // tint/reduced opacity, independent of any of this screen's own styling.
  // A plain FlatList with reversed data + an explicit scroll-to-end achieves
  // the same visual result without that rendering bug.
  const displayItems = useMemo(() => [...items].reverse(), [items]);

  // On a wide window the chosen quote opens in a pane beside the list; which
  // one is local state, so routes and the narrow behaviour are unchanged.
  const isWide = useIsWide();
  // What the system draws at the top decides how the list starts there.
  // - An iPad's floating tab bar sits over the list, and in a floating window so
  //   do the window controls. That chrome is meant to float over content: the
  //   cards start below it and scroll underneath.
  // - Anywhere else (a phone's status bar, notch or Dynamic Island, an Android
  //   cutout) nothing is meant to float over the cards, and a card under the
  //   clock or the island is unreadable. The list itself stops below it, so
  //   cards are cut off at that edge instead of running under it.
  const topInset = useTopInset();
  const onIPad = isIPad();
  const listTop = onIPad ? topInset : 0;
  const viewportTop = onIPad ? 0 : topInset;
  const [selectedId, setSelectedId] = useState<number | undefined>(undefined);
  const selected = items.find((item) => item.id === selectedId);
  // Where the list cannot be pulled down (the web), a button in its corner refreshes it
  // and shows a failure itself, and no notice is needed.
  const canPull = pullToRefreshAvailable();
  const refreshButton = canPull ? null : <RefreshButton status={refreshStatus} onRefresh={refresh} />;

  if (status === 'loading') {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={Manuscript.gold} size="large" />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.centered}>
        <ThemedText style={styles.messageText}>The day&apos;s wisdom is taking a moment to arrive.</ThemedText>
        <Pressable onPress={retry}>
          <ThemedText style={styles.retryText}>Try again.</ThemedText>
        </Pressable>
      </View>
    );
  }

  if (displayItems.length === 0) {
    return (
      <View style={styles.centered}>
        <ThemedText style={styles.flourish}>{Manuscript.flourish}</ThemedText>
        <ThemedText style={styles.messageText}>Your history will gather here.</ThemedText>
        {refreshButton}
      </View>
    );
  }

  const list = (
    <FlatList
      testID="history-list"
      ref={listRef}
      // Guards the highlight: rows must re-render when only the selection changes.
      extraData={selectedId}
      // The strip above the list shows the row behind it, which has the same background.
      style={[styles.list, { marginTop: viewportTop }]}
      contentContainerStyle={[styles.listContent, { paddingTop: listTop + Spacing.three }]}
      data={displayItems}
      keyExtractor={(item) => String(item.id)}
      renderItem={({ item, index }) => {
        const distanceFromBottom = displayItems.length - 1 - index;
        return (
          <HistoryCard
            item={item}
            imageUrl={resolveImageUrl(item.image_url)}
            // Narrow: the newest quote is marked. Wide: the open quote is.
            highlighted={isWide ? item.id === selectedId : index === displayItems.length - 1}
            entranceDelay={Math.min(distanceFromBottom, MAX_STAGGER_STEPS) * STAGGER_STEP_MS}
            onPress={() => (isWide ? setSelectedId(item.id) : onOpen(item))}
          />
        );
      }}
      onStartReached={() => {
        // Before the initial scrollToEnd below runs, the list sits at
        // offset 0 (the top) by default, which would otherwise fire this
        // immediately on mount and trigger a spurious "load more" before
        // the user has scrolled anywhere.
        if (hasScrolledToEnd.current) {
          loadMore();
        }
      }}
      onStartReachedThreshold={0.4}
      onScroll={(event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
        if (distanceFromEnd <= END_FOLLOW_DISTANCE) {
          followingEnd.current = true;
        } else if (contentOffset.y < lastOffset.current) {
          // Moving up is the reader leaving the end. Being far from the end is not:
          // a list that has just grown is far from its end with nobody scrolling,
          // and its scroll event can arrive before its size change does.
          followingEnd.current = false;
        }
        lastOffset.current = contentOffset.y;
      }}
      scrollEventThrottle={16}
      onContentSizeChange={() => {
        hasScrolledToEnd.current = true;
        if (followingEnd.current) {
          scrollListToEnd(listRef.current);
        }
      }}
      // Pulling down at the top, which is where the oldest quotes are.
      refreshControl={
        <AppRefreshControl refreshing={refreshStatus === 'refreshing'} onRefresh={refresh} offset={listTop} />
      }
      ListHeaderComponent={
        loadMoreError ? (
          <Pressable onPress={loadMore} style={styles.retryRow}>
            <ThemedText style={styles.retryText}>Couldn&apos;t load older quotes. Tap to retry.</ThemedText>
          </Pressable>
        ) : isLoadingMore ? (
          <ActivityIndicator color={Manuscript.gold} style={styles.loadingMoreIndicator} />
        ) : null
      }
    />
  );

  // Always a SplitView, with no detail on a narrow window: the list then stays
  // mounted (keeping its scroll position and its paging state) when the window
  // crosses the breakpoint, instead of being rebuilt inside a different parent.
  let detail = null;
  if (isWide) {
    detail =
      selected === undefined ? (
        <EmptyDetail message="Choose a quote to read it and add a note." />
      ) : (
        // `key` resets the detail's scroll position and note state when another quote is chosen.
        <QuoteDetail
          key={selected.id}
          text={selected.text}
          author={selected.author}
          imageUrl={resolveImageUrl(selected.image_url)}
          uuid={selected.uuid}
          publishedOn={selected.published_on}
        />
      );
  }

  return (
    <View style={styles.fill}>
      <SplitView
        list={
          <>
            {list}
            {refreshButton}
          </>
        }
        detail={detail}
      />
      {canPull && refreshStatus === 'failed' && <RefreshFailedNotice onRetry={refresh} />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  list: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  listContent: {
    paddingBottom: BottomTabInset + Spacing.three,
    // Capped and centered so cards do not stretch across a wide window.
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
  },
  centered: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.five,
  },
  flourish: {
    fontSize: 48,
    lineHeight: 55,
    color: Manuscript.gold,
  },
  messageText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    color: Manuscript.ivory,
    textAlign: 'center',
  },
  retryText: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 15,
    color: Manuscript.gold,
    textDecorationLine: 'underline',
  },
  retryRow: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
  loadingMoreIndicator: {
    paddingVertical: Spacing.three,
  },
});
