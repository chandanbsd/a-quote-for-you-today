import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { NotesPanel } from '@/components/notes-panel';
import { StickyQuote } from '@/components/sticky-quote';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useStoredNote } from '@/hooks/use-note';
import { notesSupportedHere } from '@/lib/notes/availability';

export type NoteDetailProps = {
  uuid: string | undefined;
  /** Leave this screen (back button, or nothing left to show). */
  onClose: () => void;
  /** Shown inside a pane next to a list: no back button and no room reserved for one. */
  embedded?: boolean;
};

/** The notes area on its own, opened from the Notes tab: sticky quote, status row, notepad. */
export function NoteDetail({ uuid, onClose, embedded = false }: NoteDetailProps) {
  const stored = useStoredNote(uuid);
  const { height } = useWindowDimensions();

  // Clearing the field removes the note from the store, but the editor must
  // stay so the note can be rewritten: keep showing the last note this screen
  // saw. The screen closes only when the user confirms Delete note.
  const [note, setNote] = useState(stored);
  if (stored !== undefined && stored !== note) setNote(stored);

  if (!notesSupportedHere() || note === undefined) {
    return (
      <View style={styles.missing}>
        <ThemedText style={styles.missingText}>This note isn&apos;t here any more.</ThemedText>
        <Pressable onPress={onClose}>
          <ThemedText style={styles.backLink}>Back to notes.</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        stickyHeaderIndices={[0]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}>
        <StickyQuote text={note.quote.text} author={note.quote.author} reserveBackButton={!embedded} />
        <NotesPanel
          quote={{
            uuid: note.quoteUuid,
            text: note.quote.text,
            author: note.quote.author,
            publishedOn: note.quote.publishedOn,
          }}
          minHeight={height * 0.6}
          onDeleted={onClose}
        />
      </ScrollView>
      {!embedded && <BackButton onPress={onClose} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  missing: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.five,
  },
  missingText: {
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
