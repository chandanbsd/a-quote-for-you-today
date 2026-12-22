import { Alert } from 'react-native';

import { showAlert } from './show-alert';
import { showTauriAlert } from './tauri-alert';

jest.mock('./tauri-alert', () => ({ showTauriAlert: jest.fn() }));

const showTauriAlertMock = jest.mocked(showTauriAlert);
const marked = window as unknown as Record<string, unknown>;

describe('showAlert', () => {
  beforeEach(() => {
    showTauriAlertMock.mockReset();
    showTauriAlertMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
  });

  it('uses the system alert on a phone or tablet', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const buttons = [{ text: 'OK' }];

    showAlert('Title', 'Body', buttons);

    expect(alert).toHaveBeenCalledWith('Title', 'Body', buttons);
    expect(showTauriAlertMock).not.toHaveBeenCalled();
  });

  it('uses the desktop dialogs inside the desktop shell, because Alert does nothing on web', () => {
    marked.__TAURI_INTERNALS__ = {};
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const buttons = [{ text: 'OK' }];

    showAlert('Title', 'Body', buttons);

    expect(showTauriAlertMock).toHaveBeenCalledWith('Title', 'Body', buttons);
    expect(alert).not.toHaveBeenCalled();
  });

  it('swallows a failing desktop dialog instead of leaving an unhandled rejection', async () => {
    marked.__TAURI_INTERNALS__ = {};
    showTauriAlertMock.mockRejectedValue(new Error('not allowed'));

    expect(() => showAlert('Title')).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
  });
});
