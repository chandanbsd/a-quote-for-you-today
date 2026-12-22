import { Platform } from 'react-native';

import { notesAvailable, notesSupportedHere } from './availability';

const UUID = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';

const marked = window as unknown as Record<string, unknown>;

describe('notesAvailable', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
  });

  it('is true on a native platform when the quote has a uuid', () => {
    expect(notesAvailable(UUID)).toBe(true);
  });

  it.each([
    [undefined],
    [null],
    [''],
    ['not-a-uuid'],
    ['3F2B8C1E-5D44-4A1B-9A6E-0C7D2E9F1A10'],
  ])('is false when the uuid is %p', (uuid) => {
    expect(notesAvailable(uuid)).toBe(false);
  });

  it('is false on web even when the quote has a uuid', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(notesAvailable(UUID)).toBe(false);
  });

  it('is true on web inside the desktop shell when the quote has a uuid', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    marked.__TAURI_INTERNALS__ = {};

    expect(notesAvailable(UUID)).toBe(true);
  });

  it('is still false inside the desktop shell when the quote has no uuid', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    marked.__TAURI_INTERNALS__ = {};

    expect(notesAvailable(undefined)).toBe(false);
  });
});

describe('notesSupportedHere', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
  });

  it('is true on a phone or tablet', () => {
    expect(notesSupportedHere()).toBe(true);
  });

  it('is false in a plain browser', () => {
    jest.replaceProperty(Platform, 'OS', 'web');

    expect(notesSupportedHere()).toBe(false);
  });

  it('is true in the desktop shell, which reports itself as web', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    marked.__TAURI_INTERNALS__ = {};

    expect(notesSupportedHere()).toBe(true);
  });
});
