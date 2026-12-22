import { Image as ExpoImage } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { formatPublishedOn } from '@/lib/format-date';
import type { HistoryItem } from '@/types/quote';

export type HistoryCardProps = {
  item: HistoryItem;
  imageUrl: string | null;
  highlighted: boolean;
  entranceDelay: number;
  onPress: () => void;
};

export function HistoryCard({ item, imageUrl, highlighted, entranceDelay, onPress }: HistoryCardProps) {
  return (
    // Reanimated's FadeInUp/FadeInDown naming refers to the direction motion
    // originates FROM, not the direction it moves: FadeInDown starts below
    // and rises up, which is what we want here (FadeInUp would start above
    // and fall down) — see reanimated's Fade.ts source for confirmation.
    <Animated.View entering={FadeInDown.delay(entranceDelay).duration(400)}>
      <Pressable
        testID={`history-card-${item.id}`}
        onPress={onPress}
        style={[styles.card, highlighted && styles.cardHighlighted]}>
        {imageUrl && (
          <View style={styles.thumbnail}>
            <ExpoImage
              source={{ uri: imageUrl }}
              contentFit="cover"
              transition={300}
              style={StyleSheet.absoluteFill}
            />
          </View>
        )}
        <View style={styles.textColumn}>
          <ThemedText style={styles.date}>{formatPublishedOn(item.published_on)}</ThemedText>
          {/* No thumbnail to share the row with, so the quote gets the room and the type. */}
          <ThemedText
            style={imageUrl ? styles.excerpt : [styles.excerpt, styles.excerptWithoutImage]}
            numberOfLines={imageUrl ? 2 : 3}>
            {item.text}
          </ThemedText>
          {item.author && <ThemedText style={styles.author}>— {item.author}</ThemedText>}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three,
    marginHorizontal: Spacing.three,
    marginVertical: Spacing.one,
    borderRadius: Spacing.three,
    backgroundColor: Manuscript.cardBackground,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cardHighlighted: {
    borderColor: Manuscript.cardBorder,
  },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: Spacing.two,
    overflow: 'hidden',
    backgroundColor: Manuscript.backgroundSolid,
  },
  textColumn: {
    flex: 1,
    gap: Spacing.half,
  },
  date: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 12,
    color: Manuscript.sage,
    textTransform: 'uppercase',
  },
  excerpt: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 16,
    lineHeight: 22,
    color: Manuscript.ivory,
  },
  excerptWithoutImage: {
    fontSize: 20,
    lineHeight: 28,
  },
  author: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 13,
    fontStyle: 'italic',
    color: Manuscript.sage,
  },
});
