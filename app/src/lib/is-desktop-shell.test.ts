import { isDesktopShell } from './is-desktop-shell';

const marked = window as unknown as Record<string, unknown>;

describe('isDesktopShell', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
  });

  it('is false in a plain browser or on a phone, where Tauri has not marked the window', () => {
    expect(isDesktopShell()).toBe(false);
  });

  it('is true once Tauri has put its internals on the window', () => {
    marked.__TAURI_INTERNALS__ = {};

    expect(isDesktopShell()).toBe(true);
  });

  it('is false, and does not throw, where there is no window (the static export runs in Node)', () => {
    jest.replaceProperty(globalThis as { window?: unknown }, 'window', undefined);

    expect(isDesktopShell()).toBe(false);
  });
});
