import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useTopInset } from '@/hooks/use-top-inset';

const MESSAGE = "Couldn't refresh. Try again.";

/** Long enough to read and press, short enough not to sit over a quote that is fine. */
const VISIBLE_FOR_MS = 6_000;

/**
 * A pill at the top of the screen saying a refresh failed; pressing it tries
 * again. It hides itself after a few seconds, and a later failure mounts a new
 * one, so the parent only has to show it while the refresh status is 'failed'.
 */
export function RefreshFailedNotice({ onRetry }: { onRetry: () => void }) {
  // Below the status bar, and in a floating iPad window below its window controls.
  const topInset = useTopInset();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), VISIBLE_FOR_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <View
      testID="refresh-failed-notice"
      // The slot spans the width to centre the pill, but only the pill takes touches.
      pointerEvents="box-none"
      style={[styles.slot, { top: topInset + Spacing.two }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={MESSAGE} onPress={onRetry} style={styles.pill}>
        <ThemedText style={styles.text}>{MESSAGE}</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pill: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
  },
  text: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 15,
    color: Manuscript.ivory,
  },
});
