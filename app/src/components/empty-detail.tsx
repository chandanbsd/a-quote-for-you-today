import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';

/** What the detail pane says before anything is chosen in the list. */
export function EmptyDetail({ message }: { message: string }) {
  return (
    <View style={styles.container}>
      <ThemedText style={styles.text}>{message}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    backgroundColor: Manuscript.backgroundSolid,
  },
  text: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    color: Manuscript.sage,
    textAlign: 'center',
  },
});
