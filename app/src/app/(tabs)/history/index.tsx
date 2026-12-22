import { useIsFocused, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { HistoryBrowser } from '@/components/history-browser';
import { useQuoteHistory } from '@/hooks/use-quote-history';
import { useRefreshShortcut } from '@/hooks/use-refresh-shortcut';
import { resolveImageUrl } from '@/lib/api-client';
import type { HistoryItem } from '@/types/quote';

export default function HistoryScreen() {
  const router = useRouter();
  const { status, items, isLoadingMore, loadMoreError, refreshStatus, loadMore, retry, refresh } =
    useQuoteHistory();
  // Every tab stays mounted behind the one shown, so the shortcut must go to this
  // screen only while it is the one in front.
  const focused = useIsFocused();
  useRefreshShortcut(refresh, focused);

  const openQuote = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/quote/[id]',
        params: {
          id: String(item.id),
          uuid: item.uuid ?? '',
          text: item.text,
          author: item.author ?? '',
          imageUrl: resolveImageUrl(item.image_url) ?? '',
          publishedOn: item.published_on,
        },
      });
    },
    [router]
  );

  return (
    <HistoryBrowser
      status={status}
      items={items}
      isLoadingMore={isLoadingMore}
      loadMoreError={loadMoreError}
      refreshStatus={refreshStatus}
      loadMore={loadMore}
      retry={retry}
      refresh={refresh}
      onOpen={openQuote}
    />
  );
}
