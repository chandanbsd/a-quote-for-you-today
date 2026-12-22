import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ContentColumn } from '@/components/content-column';
import { NotesListRow } from '@/components/notes-list-row';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useWindowControlsExtraInset } from '@/hooks/use-top-inset';
import type { Note } from '@/lib/notes/notes-core';

export type NotesListViewProps = {
  notes: readonly Note[];
  /** The note open in the pane beside the list, when there is one. */
  selectedUuid?: string;
  onOpen: (quoteUuid: string) => void;
  onExport: () => void;
  onImport: () => void;
};

/** The Notes tab's presentation: header actions, the list, or the empty state. */
export function NotesListView({
  notes,
  selectedUuid,
  onOpen,
  onExport,
  onImport,
}: NotesListViewProps) {
  const empty = notes.length === 0;
  // The SafeAreaView below pads the safe-area inset; in a floating iPad window
  // the window controls need a little more than that.
  const controlsExtra = useWindowControlsExtraInset();

  return (
    <SafeAreaView edges={['top']} style={styles.container}>
      <ContentColumn testID="notes-column" style={styles.column}>
        <View
          testID="notes-header"
          style={[styles.header, { paddingTop: Spacing.three + controlsExtra }]}>
          <ThemedText style={styles.title}>Notes</ThemedText>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: empty }}
              disabled={empty}
              onPress={onExport}
              hitSlop={8}>
              <ThemedText style={[styles.action, empty && styles.actionDisabled]}>Export</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onImport} hitSlop={8}>
              <ThemedText style={styles.action}>Import</ThemedText>
            </Pressable>
          </View>
        </View>

        {empty ? (
          <View style={styles.empty}>
            <ThemedText style={styles.emptyTitle}>No notes yet</ThemedText>
            <ThemedText style={styles.emptyBody}>
              Your notes stay on this device. Export a backup now and then.
            </ThemedText>
          </View>
        ) : (
          <FlatList
            data={notes}
            // A guard: rows must re-render when only the selection changes. Today
            // that happens anyway because renderItem is a new closure each render;
            // this keeps it true if renderItem is ever memoized without it.
            extraData={selectedUuid}
            keyExtractor={(note) => note.quoteUuid}
            renderItem={({ item }) => (
              <NotesListRow
                note={item}
                selected={item.quoteUuid === selectedUuid}
                onPress={() => onOpen(item.quoteUuid)}
              />
            )}
            contentContainerStyle={styles.listContent}
          />
        )}
      </ContentColumn>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  column: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  title: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 28,
    lineHeight: 34,
    color: Manuscript.ivory,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
  action: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 16,
    color: Manuscript.gold,
  },
  actionDisabled: {
    opacity: 0.4,
  },
  listContent: {
    paddingTop: Spacing.one,
    paddingBottom: BottomTabInset + Spacing.three,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.five,
  },
  emptyTitle: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 20,
    color: Manuscript.ivory,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 16,
    lineHeight: 24,
    color: Manuscript.sage,
    textAlign: 'center',
  },
});
