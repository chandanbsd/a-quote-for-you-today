import { ask, message } from '@tauri-apps/plugin-dialog';
import type { AlertButton } from 'react-native';

/**
 * `Alert.alert` for the desktop window, over the system's own dialogs. Like the
 * original it covers the two shapes this app uses: one button (or none) is a
 * message, and two buttons are a question whose "no" is the one styled `cancel`.
 *
 * It rejects when the dialog itself fails. No button runs then, so a delete is
 * never assumed to have been confirmed.
 */
export async function showTauriAlert(
  title: string,
  text: string | undefined,
  buttons: AlertButton[] = []
): Promise<void> {
  if (buttons.length < 2) {
    await message(text ?? '', { title, kind: 'info' });
    buttons[0]?.onPress?.();
    return;
  }

  const cancel = buttons.find((button) => button.style === 'cancel') ?? buttons[0];
  const confirm = buttons.find((button) => button !== cancel) ?? buttons[1];

  const confirmed = await ask(text ?? '', {
    title,
    kind: confirm.style === 'destructive' ? 'warning' : 'info',
    okLabel: confirm.text ?? 'OK',
    cancelLabel: cancel.text ?? 'Cancel',
  });

  (confirmed ? confirm : cancel).onPress?.();
}
