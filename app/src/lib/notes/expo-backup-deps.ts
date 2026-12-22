import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { BackupDeps } from './notes-backup';

// Android document providers often label a .json file text/plain or
// application/octet-stream, which would hide the backup from a picker that
// asks only for application/json. Import is the only way to restore, and the
// content is validated either way. iOS derives the type from the extension.
function backupMimeTypes(): string | string[] {
  return Platform.OS === 'android'
    ? ['application/json', 'text/plain', 'application/octet-stream']
    : 'application/json';
}

/** `BackupDeps` over the system share sheet and file picker. */
export function createExpoBackupDeps(): BackupDeps {
  return {
    async writeCacheFile(name, content) {
      const file = new File(Paths.cache, name);
      file.create({ overwrite: true });
      file.write(content);
      return file.uri;
    },

    isShareAvailable: () => Sharing.isAvailableAsync(),

    async share(uri) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
        dialogTitle: 'Export notes',
      });
    },

    async pickJsonFile() {
      const picked = await File.pickFileAsync({
        mimeTypes: backupMimeTypes(),
        multipleFiles: false,
      });
      if (picked.canceled) return { canceled: true };
      const file = picked.result;
      return { canceled: false, size: file.size, text: () => file.text() };
    },
  };
}
