import { useEffect, useState } from 'react';
import { AppState, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ContentColumn } from '@/components/content-column';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useNote } from '@/hooks/use-note';
import { showAlert } from '@/lib/show-alert';
import type { QuoteRef } from '@/lib/notes/notes-core';
import type { SaveState } from '@/lib/notes/notes-repository';

export type NotesPanelProps = {
  quote: QuoteRef;
  /** The panel is at least this tall so it reads as a page of its own. */
  minHeight: number;
  /** Called after the user confirms Delete note, for screens that have nothing left to show. */
  onDeleted?: () => void;
};

function statusLabel(state: SaveState, hasNote: boolean): string {
  switch (state) {
    case 'saving':
      return 'Saving…';
    case 'saved':
      return 'Saved ✓';
    case 'error':
      return "Couldn't save · Retry";
    default:
      return hasNote ? 'Saved ✓' : '';
  }
}

/** Status row (status, Save, Delete note) and the notepad for one quote. */
export function NotesPanel({ quote, minHeight, onDeleted }: NotesPanelProps) {
  const { note, saveState, save, remove, flush } = useNote(quote);
  const [draft, setDraft] = useState(note?.text ?? '');
  const [focused, setFocused] = useState(false);
  const hasNote = note !== undefined;

  // Pick up changes made elsewhere (an import, or the same quote open in another
  // screen) as long as the user is not in the middle of typing.
  useEffect(() => {
    if (!focused) setDraft(note?.text ?? '');
  }, [note?.text, focused]);

  // Never lose the last keystrokes: flush on unmount and when the app leaves
  // the foreground. (Blur and Save flush below.)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flush();
    });
    return () => {
      subscription.remove();
      void flush();
    };
  }, [flush]);

  const onChangeText = (text: string) => {
    setDraft(text);
    save(text);
  };

  const onSave = () => {
    void flush();
    Keyboard.dismiss();
  };

  const confirmDelete = () => {
    showAlert('Delete this note?', "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void remove();
          setDraft('');
          onDeleted?.();
        },
      },
    ]);
  };

  const failed = saveState === 'error';

  return (
    <View testID="notes-panel" style={[styles.panel, { minHeight }]}>
      <ContentColumn testID="notes-panel-column" style={styles.column}>
        <View style={styles.row}>
          <Pressable
            disabled={!failed}
            onPress={() => void flush()}
            accessibilityRole={failed ? 'button' : undefined}>
            <ThemedText style={[styles.status, failed && styles.statusError]}>
              {statusLabel(saveState, hasNote)}
            </ThemedText>
          </Pressable>

          <View style={styles.actions}>
            {focused && (
              <Pressable accessibilityRole="button" onPress={onSave} hitSlop={8}>
                <ThemedText style={styles.action}>Save</ThemedText>
              </Pressable>
            )}
            {hasNote && (
              <Pressable accessibilityRole="button" onPress={confirmDelete} hitSlop={8}>
                <ThemedText style={[styles.action, styles.destructive]}>Delete note</ThemedText>
              </Pressable>
            )}
          </View>
        </View>

        <TextInput
          accessibilityLabel="Your note"
          multiline
          scrollEnabled={false}
          textAlignVertical="top"
          value={draft}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            void flush();
          }}
          placeholder="Write your thoughts…"
          placeholderTextColor={Manuscript.sage}
          selectionColor={Manuscript.gold}
          style={styles.input}
        />
      </ContentColumn>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: Manuscript.backgroundSolid,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.six,
  },
  // The status row and notepad sit in a capped, centered column while the
  // panel around it keeps the full-width background and minimum height.
  column: {
    flex: 1,
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 24,
  },
  status: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    color: Manuscript.sage,
  },
  statusError: {
    color: Manuscript.gold,
    textDecorationLine: 'underline',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  action: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 14,
    color: Manuscript.gold,
  },
  destructive: {
    color: '#e08a7a',
  },
  input: {
    flexGrow: 1,
    padding: 0,
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    lineHeight: 26,
    color: Manuscript.ivory,
  },
});
