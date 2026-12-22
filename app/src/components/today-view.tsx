import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { QuoteDetail } from '@/components/quote-detail';
import { RefreshButton } from '@/components/refresh-button';
import { RefreshFailedNotice } from '@/components/refresh-failed-notice';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import type { TodayQuoteState } from '@/hooks/use-today-quote';
import { resolveImageUrl } from '@/lib/api-client';
import { pullToRefreshAvailable } from '@/lib/pull-to-refresh';
import type { RefreshStatus } from '@/types/refresh';

export type TodayViewProps = TodayQuoteState & {
  refreshStatus: RefreshStatus;
  retry: () => void;
  refresh: () => void;
};

/** Today's quote and its loading and error states. Takes plain props so it can be tested. */
export function TodayView({ status, quote, refreshStatus, retry, refresh }: TodayViewProps) {
  if (status === 'success') {
    return (
      <View style={styles.fill}>
        <QuoteDetail
          // A new day's quote starts at the top with its own note, not where the last one was left.
          key={quote.id}
          text={quote.text}
          author={quote.author ?? null}
          imageUrl={resolveImageUrl(quote.image_url)}
          uuid={quote.uuid}
          // The Today endpoint returns no date.
          publishedOn={null}
          refreshing={refreshStatus === 'refreshing'}
          onRefresh={refresh}
        />
        {pullToRefreshAvailable() ? (
          refreshStatus === 'failed' && <RefreshFailedNotice onRetry={refresh} />
        ) : (
          // The web has no pull to refresh, so a button does it and shows a failure itself.
          <RefreshButton status={refreshStatus} onRefresh={refresh} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.centered}>
      {status === 'loading' && <ActivityIndicator color={Manuscript.gold} size="large" />}
      {status === 'error' && (
        <View style={styles.errorContent}>
          <ThemedText style={styles.errorText}>The day&apos;s wisdom is taking a moment to arrive.</ThemedText>
          <Pressable onPress={retry}>
            <ThemedText style={styles.retryText}>Try again.</ThemedText>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  centered: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
  },
  errorContent: {
    alignItems: 'center',
    gap: Spacing.three,
  },
  errorText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    color: Manuscript.ivory,
    textAlign: 'center',
  },
  retryText: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 16,
    color: Manuscript.gold,
    textDecorationLine: 'underline',
  },
});
