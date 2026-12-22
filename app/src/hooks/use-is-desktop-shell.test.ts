import { renderHook } from '@testing-library/react-native';

import { useIsDesktopShell } from './use-is-desktop-shell';

const marked = window as unknown as Record<string, unknown>;

describe('useIsDesktopShell', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
  });

  it('is false in a plain browser or on a phone', async () => {
    const { result } = await renderHook(() => useIsDesktopShell());

    expect(result.current).toBe(false);
  });

  it('is true inside the desktop shell', async () => {
    marked.__TAURI_INTERNALS__ = {};

    const { result } = await renderHook(() => useIsDesktopShell());

    expect(result.current).toBe(true);
  });
});
