import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { createExpoBackupDeps } from './expo-backup-deps';

jest.mock('expo-file-system', () => ({
  File: Object.assign(jest.fn(), { pickFileAsync: jest.fn() }),
  Paths: { cache: 'cache' },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

const pickFileAsync = File.pickFileAsync as jest.Mock;

function requestedMimeTypes(): string[] {
  const { mimeTypes } = pickFileAsync.mock.calls[0][0];
  return [mimeTypes].flat();
}

describe('createExpoBackupDeps().pickJsonFile', () => {
  beforeEach(() => {
    pickFileAsync.mockReset();
    pickFileAsync.mockResolvedValue({ canceled: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks the system picker for a single JSON file and reports a cancel', async () => {
    const picked = await createExpoBackupDeps().pickJsonFile();

    expect(picked).toEqual({ canceled: true });
    expect(pickFileAsync).toHaveBeenCalledWith(expect.objectContaining({ multipleFiles: false }));
    expect(requestedMimeTypes()).toContain('application/json');
  });

  // Android document providers often label a .json file text/plain or
  // application/octet-stream, which would hide the backup from the picker.
  // Import is the only way to restore, and the content is validated anyway.
  it('also lets Android users pick a backup that a provider labels as text or binary', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await createExpoBackupDeps().pickJsonFile();

    expect(requestedMimeTypes()).toEqual(
      expect.arrayContaining(['application/json', 'text/plain', 'application/octet-stream'])
    );
  });

  it('returns the picked file’s size and a reader for its text', async () => {
    const text = jest.fn().mockResolvedValue('{"a":1}');
    pickFileAsync.mockResolvedValue({ canceled: false, result: { size: 7, text } });

    const picked = await createExpoBackupDeps().pickJsonFile();

    expect(picked.canceled).toBe(false);
    if (picked.canceled) return;
    expect(picked.size).toBe(7);
    await expect(picked.text()).resolves.toBe('{"a":1}');
  });
});
