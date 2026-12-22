import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ContentColumn } from '@/components/content-column';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useTopInset } from '@/hooks/use-top-inset';

/** Kept clear on the left for the detail screen's back button (40 wide, 16 from the edge, plus a gap). */
const BACK_BUTTON_SPACE = 56;

export type StickyQuoteProps = {
  text: string;
  author: string | null;
  /** Leave room for the back button the detail screen floats at the top left. */
  reserveBackButton?: boolean;
  /** Reports the rendered size, so a parent can size what sits below the pinned quote. */
  onLayout?: (event: LayoutChangeEvent) => void;
};

/** The quote, compact, pinned above the notepad while the notes area scrolls. */
export function StickyQuote({
  text,
  author,
  reserveBackButton = false,
  onLayout,
}: StickyQuoteProps) {
  const topInset = useTopInset();

  return (
    <View
      testID="sticky-quote"
      onLayout={onLayout}
      style={[
        styles.container,
        {
          paddingTop: topInset + Spacing.two,
          paddingLeft: Spacing.four + (reserveBackButton ? BACK_BUTTON_SPACE : 0),
        },
      ]}>
      <ContentColumn testID="sticky-quote-column" style={styles.column}>
        <ThemedText style={styles.text} numberOfLines={3}>
          {text}
        </ThemedText>
        {author && (
          <ThemedText style={styles.author} numberOfLines={1}>
            — {author}
          </ThemedText>
        )}
      </ContentColumn>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Manuscript.backgroundSolid,
    paddingRight: Spacing.four,
    paddingBottom: Spacing.three,
    borderBottomWidth: 1,
    borderBottomColor: Manuscript.cardBorder,
  },
  // The text sits in a capped, centered column while the view around it keeps
  // the full-width background and the border.
  column: {
    gap: Spacing.one,
  },
  text: {
    fontFamily: ManuscriptFonts.medium,
    fontSize: 18,
    lineHeight: 26,
    color: Manuscript.ivory,
  },
  author: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    fontStyle: 'italic',
    color: Manuscript.sage,
  },
});
