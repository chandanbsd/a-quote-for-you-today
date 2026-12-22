import { LinearGradient } from 'expo-linear-gradient';
import { Image as ExpoImage } from 'expo-image';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';

/** How far the image layout's text is lifted to clear a floating action button. */
const ACTION_SPACE = 56;

export type QuoteBackdropProps = {
  text: string;
  author: string | null;
  imageUrl: string | null;
  /** Lift the image layout's text clear of a floating button in the bottom-right corner. */
  reserveActionSpace?: boolean;
  /**
   * Whether the text-only layout scrolls on its own when a quote outgrows the
   * screen. Turn off when a parent scroll view already provides the scrolling.
   */
  scrollable?: boolean;
};

export function QuoteBackdrop({
  text,
  author,
  imageUrl,
  reserveActionSpace = false,
  scrollable = true,
}: QuoteBackdropProps) {
  if (!imageUrl) {
    return <TextOnlyQuote text={text} author={author} scrollable={scrollable} />;
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={Manuscript.backgroundGradient} style={StyleSheet.absoluteFill} />

      <ExpoImage source={{ uri: imageUrl }} contentFit="cover" transition={400} style={StyleSheet.absoluteFill} />

      <LinearGradient
        colors={Manuscript.overlayGradient}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <SafeAreaView
        testID="quote-text-block"
        style={[styles.textWrap, reserveActionSpace && styles.textWrapWithAction]}
        edges={['bottom', 'left', 'right']}>
        <ThemedText style={styles.quoteText}>{text}</ThemedText>
        {author && <ThemedText style={styles.author}>— {author}</ThemedText>}
      </SafeAreaView>
    </View>
  );
}

// With no image to carry the screen the quote is the focal point: set large and
// centred on the gradient, scrolling only if it outgrows the screen.
function TextOnlyQuote({
  text,
  author,
  scrollable,
}: {
  text: string;
  author: string | null;
  scrollable: boolean;
}) {
  const content = (
    <View testID="quote-text-only" style={styles.textOnlyColumn}>
      <ThemedText style={styles.textOnlyQuote}>{text}</ThemedText>
      {author && <ThemedText style={styles.textOnlyAuthor}>— {author}</ThemedText>}
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient colors={Manuscript.backgroundGradient} style={StyleSheet.absoluteFill} />

      {scrollable ? (
        <SafeAreaView style={styles.fill}>
          <ScrollView contentContainerStyle={styles.textOnlyContent} showsVerticalScrollIndicator={false}>
            {content}
          </ScrollView>
        </SafeAreaView>
      ) : (
        <SafeAreaView style={styles.grow}>
          <View style={styles.textOnlyContent}>{content}</View>
        </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // flexGrow (not flex: 1) so the backdrop also grows with its content when a
  // parent gives it only a minimum height.
  container: {
    flexGrow: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  // Bounded by the container, so its scroll view can scroll.
  fill: {
    flex: 1,
  },
  // Sized by its content, at least filling the container.
  grow: {
    flexGrow: 1,
  },
  textWrap: {
    marginTop: 'auto',
    // Capped and centered so a wide window does not stretch the line length.
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: Spacing.five,
    paddingBottom: Spacing.five,
    gap: Spacing.two,
  },
  textWrapWithAction: {
    paddingBottom: Spacing.five + ACTION_SPACE,
  },
  quoteText: {
    fontFamily: ManuscriptFonts.medium,
    fontSize: 28,
    lineHeight: 38,
    color: Manuscript.ivory,
  },
  author: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 16,
    fontStyle: 'italic',
    color: Manuscript.sage,
  },
  textOnlyContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.six,
  },
  // Capped and centered like the image layout's text. The gap between the
  // quote and its author moved here from textOnlyContent.
  textOnlyColumn: {
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.three,
  },
  textOnlyQuote: {
    fontFamily: ManuscriptFonts.medium,
    fontSize: 38,
    lineHeight: 52,
    textAlign: 'center',
    color: Manuscript.ivory,
  },
  textOnlyAuthor: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 20,
    fontStyle: 'italic',
    textAlign: 'center',
    color: Manuscript.sage,
  },
});
