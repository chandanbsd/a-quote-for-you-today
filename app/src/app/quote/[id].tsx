import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { QuoteDetail } from '@/components/quote-detail';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';

export default function QuoteDetailScreen() {
  const { text, author, imageUrl, uuid, publishedOn } = useLocalSearchParams<{
    text?: string;
    author?: string;
    imageUrl?: string;
    uuid?: string;
    publishedOn?: string;
  }>();
  const router = useRouter();

  // A cold deep link (e.g. myquoteforyoutoday://quote/999) has no back-stack
  // entry, so router.back() would be a no-op and strand the user here with
  // no way out. Fall back to replacing with the History tab in that case.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/history'));

  if (!text) {
    return (
      <View style={styles.notFound}>
        <ThemedText style={styles.notFoundText}>This page has slipped from the archive.</ThemedText>
        <Pressable onPress={goBack}>
          <ThemedText style={styles.backLink}>Back to history.</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <QuoteDetail
        text={text}
        author={author || null}
        imageUrl={imageUrl || null}
        uuid={uuid}
        publishedOn={publishedOn || null}
        reserveBackButton
      />
      <BackButton onPress={goBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  notFound: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.five,
  },
  notFoundText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    color: Manuscript.ivory,
    textAlign: 'center',
  },
  backLink: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 16,
    color: Manuscript.gold,
    textDecorationLine: 'underline',
  },
});
