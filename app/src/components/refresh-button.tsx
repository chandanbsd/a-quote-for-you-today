import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { Manuscript } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useTopInset } from '@/hooks/use-top-inset';
import type { RefreshStatus } from '@/types/refresh';

const FAILED_LABEL = "Couldn't refresh. Try again.";

export type RefreshButtonProps = {
  status: RefreshStatus;
  onRefresh: () => void;
};

/**
 * The translucent circular button, top right, that refreshes the screen it
 * floats over: for the web, where there is no pull to refresh. It turns into a
 * spinner while it works, and into a warning, which pressing tries again, when
 * the last refresh failed. The failure stays on the button instead of in a
 * message of its own, because the web's tab bar already takes the top centre.
 */
export function RefreshButton({ status, onRefresh }: RefreshButtonProps) {
  const topInset = useTopInset();
  const refreshing = status === 'refreshing';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status === 'failed' ? FAILED_LABEL : 'Refresh'}
      accessibilityState={{ busy: refreshing, disabled: refreshing }}
      disabled={refreshing}
      onPress={onRefresh}
      style={[styles.button, { top: topInset + Spacing.two }]}
      hitSlop={Spacing.two}>
      {refreshing ? (
        <ActivityIndicator color={Manuscript.gold} size="small" />
      ) : (
        <SymbolView
          tintColor={status === 'failed' ? Manuscript.gold : Manuscript.ivory}
          name={
            status === 'failed'
              ? { ios: 'exclamationmark.arrow.circlepath', android: 'sync_problem', web: 'sync_problem' }
              : { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }
          }
          size={20}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: Spacing.three,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
