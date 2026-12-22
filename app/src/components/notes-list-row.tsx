import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { formatUpdatedAt } from '@/lib/format-date';
import type { Note } from '@/lib/notes/notes-core';

export function NotesListRow({
  note,
  onPress,
  selected = false,
}: {
  note: Note;
  onPress: () => void;
  /** Highlighted when this note is open in the pane beside the list. */
  selected?: boolean;
}) {
  return (
    <Pressable
      testID={`note-row-${note.quoteUuid}`}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.row, selected && styles.rowSelected]}>
      <ThemedText style={styles.date}>{formatUpdatedAt(note.updatedAt)}</ThemedText>
      <ThemedText style={styles.quote} numberOfLines={2}>
        {note.quote.text}
      </ThemedText>
      {note.quote.author && <ThemedText style={styles.author}>— {note.quote.author}</ThemedText>}
      <ThemedText style={styles.preview} numberOfLines={2}>
        {note.text}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.half,
    // One less than the usual padding: the border below takes that point, so
    // rows are exactly the size they were before they had a border.
    padding: Spacing.three - 1,
    marginHorizontal: Spacing.three,
    marginVertical: Spacing.one,
    borderRadius: Spacing.three,
    backgroundColor: Manuscript.cardBackground,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowSelected: {
    borderColor: Manuscript.cardBorder,
  },
  date: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 12,
    color: Manuscript.sage,
    textTransform: 'uppercase',
  },
  quote: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Manuscript.sage,
  },
  author: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 13,
    fontStyle: 'italic',
    color: Manuscript.sage,
  },
  preview: {
    marginTop: Spacing.one,
    fontFamily: ManuscriptFonts.regular,
    fontSize: 17,
    lineHeight: 24,
    color: Manuscript.ivory,
  },
});
