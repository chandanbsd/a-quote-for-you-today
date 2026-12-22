import { Platform } from 'react-native';

import { philosopherSupportedHere } from './availability';

const marked = window as unknown as Record<string, unknown>;

describe('philosopherSupportedHere', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
  });

  it('is true on an iPhone or iPad, which are both Platform.OS "ios"', () => {
    expect(Platform.OS).toBe('ios');
    expect(philosopherSupportedHere()).toBe(true);
  });

  it.each(['android', 'web'] as const)('is false on %s', (os) => {
    jest.replaceProperty(Platform, 'OS', os);

    expect(philosopherSupportedHere()).toBe(false);
  });

  it('is false in the desktop window, which reports itself as web', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    marked.__TAURI_INTERNALS__ = {};

    expect(philosopherSupportedHere()).toBe(false);
  });
});
