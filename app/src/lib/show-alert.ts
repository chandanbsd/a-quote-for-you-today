import { Alert, type AlertButton } from 'react-native';

import { isDesktopShell } from '@/lib/is-desktop-shell';
import { showTauriAlert } from '@/lib/tauri-alert';

/**
 * `Alert.alert` that also works in the desktop shell. React Native's own Alert
 * is a no-op on web, which is what the desktop window reports itself as, so a
 * confirmation shown through it would never appear and its button never run.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (!isDesktopShell()) {
    Alert.alert(title, message, buttons);
    return;
  }

  showTauriAlert(title, message, buttons).catch(() => {
    // The dialog could not be shown. Nothing was confirmed, so nothing runs.
  });
}
