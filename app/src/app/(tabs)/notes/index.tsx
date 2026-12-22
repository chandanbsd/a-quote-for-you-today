import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { NotesBrowser } from '@/components/notes-browser';
import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useNotesList } from '@/hooks/use-notes-list';
import { isDesktopShell } from '@/lib/is-desktop-shell';
import { notesSupportedHere } from '@/lib/notes/availability';
import { createExpoBackupDeps } from '@/lib/notes/expo-backup-deps';
import {
  describeExportFailure,
  describeImportFailure,
  exportNotes,
  formatImportSummary,
  importNotes,
} from '@/lib/notes/notes-backup';
import { useNotesRepository } from '@/lib/notes/notes-context';
import { createTauriBackupDeps } from '@/lib/notes/tauri-backup-deps';
import { showAlert } from '@/lib/show-alert';

export default function NotesTabScreen() {
  const router = useRouter();
  const notes = useNotesList();
  const repository = useNotesRepository();
  // The desktop window has dialogs, not a share sheet.
  const backupDeps = useMemo(
    () => (isDesktopShell() ? createTauriBackupDeps() : createExpoBackupDeps()),
    []
  );

  if (!notesSupportedHere()) {
    return (
      <View style={styles.unavailable}>
        <ThemedText style={styles.unavailableText}>
          Notes aren&apos;t available on the web version yet.
        </ThemedText>
      </View>
    );
  }

  const onExport = async () => {
    try {
      const outcome = await exportNotes(repository, backupDeps);
      if (!outcome.ok) showAlert('Nothing exported', describeExportFailure(outcome.reason));
    } catch {
      showAlert('Nothing exported', "The notes couldn't be exported. Please try again.");
    }
  };

  const onImport = async () => {
    const outcome = await importNotes(repository, backupDeps);
    if (outcome.ok) {
      showAlert('Import complete', formatImportSummary(outcome.summary));
    } else if (outcome.reason !== 'canceled') {
      showAlert("Couldn't import", describeImportFailure(outcome.reason));
    }
  };

  return (
    <NotesBrowser
      notes={notes}
      onOpenNarrow={(uuid) => router.push({ pathname: '/note/[uuid]', params: { uuid } })}
      onExport={onExport}
      onImport={onImport}
    />
  );
}

const styles = StyleSheet.create({
  unavailable: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
  },
  unavailableText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 18,
    color: Manuscript.ivory,
    textAlign: 'center',
  },
});
