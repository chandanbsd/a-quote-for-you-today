import { ask, message } from '@tauri-apps/plugin-dialog';

import { showTauriAlert } from './tauri-alert';

jest.mock('@tauri-apps/plugin-dialog', () => ({ ask: jest.fn(), message: jest.fn() }));

const askMock = jest.mocked(ask);
const messageMock = jest.mocked(message);

describe('showTauriAlert', () => {
  beforeEach(() => {
    askMock.mockReset();
    messageMock.mockReset();
    messageMock.mockResolvedValue('Ok');
  });

  it('shows a plain message, then runs the only button', async () => {
    const onPress = jest.fn();

    await showTauriAlert('Import complete', '2 added', [{ text: 'OK', onPress }]);

    expect(messageMock).toHaveBeenCalledWith('2 added', { title: 'Import complete', kind: 'info' });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(askMock).not.toHaveBeenCalled();
  });

  it('shows a title-only alert with no buttons', async () => {
    await showTauriAlert('Nothing exported', undefined);

    expect(messageMock).toHaveBeenCalledWith('', { title: 'Nothing exported', kind: 'info' });
  });

  it('asks a question for two buttons, labelled with the buttons, and runs the confirm button', async () => {
    askMock.mockResolvedValue(true);
    const onCancel = jest.fn();
    const onDelete = jest.fn();

    await showTauriAlert('Delete this note?', "This can't be undone.", [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);

    expect(askMock).toHaveBeenCalledWith("This can't be undone.", {
      title: 'Delete this note?',
      kind: 'warning',
      okLabel: 'Delete',
      cancelLabel: 'Cancel',
    });
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('runs the cancel button, and not the confirm button, when the question is declined', async () => {
    askMock.mockResolvedValue(false);
    const onCancel = jest.fn();
    const onDelete = jest.fn();

    await showTauriAlert('Delete this note?', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('finds the cancel button wherever it sits in the list', async () => {
    askMock.mockResolvedValue(true);
    const onDelete = jest.fn();

    await showTauriAlert('Delete?', 'Sure?', [
      { text: 'Delete', onPress: onDelete },
      { text: 'Keep', style: 'cancel' },
    ]);

    expect(askMock).toHaveBeenCalledWith('Sure?', expect.objectContaining({ okLabel: 'Delete', cancelLabel: 'Keep' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('runs no button when the dialog itself fails, so a delete is never assumed', async () => {
    askMock.mockRejectedValue(new Error('dialog:allow-ask not granted'));
    const onDelete = jest.fn();

    await expect(
      showTauriAlert('Delete?', 'Sure?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDelete },
      ])
    ).rejects.toThrow('not granted');

    expect(onDelete).not.toHaveBeenCalled();
  });
});
