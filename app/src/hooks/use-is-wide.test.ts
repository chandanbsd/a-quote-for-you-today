import { act, renderHook } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { WIDE_BREAKPOINT } from '@/constants/layout';

import { useIsWide } from './use-is-wide';

function setWindowWidth(width: number) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 2, fontScale: 1 });
}

describe('useIsWide', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is false just below the breakpoint', async () => {
    setWindowWidth(WIDE_BREAKPOINT - 1);

    const { result } = await renderHook(() => useIsWide());

    expect(result.current).toBe(false);
  });

  it('is true at the breakpoint', async () => {
    setWindowWidth(WIDE_BREAKPOINT);

    const { result } = await renderHook(() => useIsWide());

    expect(result.current).toBe(true);
  });

  it('follows the window as it is resized', async () => {
    setWindowWidth(500);
    const { result } = await renderHook(() => useIsWide());
    expect(result.current).toBe(false);

    setWindowWidth(1200);
    await act(async () => {
      const window = { width: 1200, height: 800, scale: 2, fontScale: 1 };
      Dimensions.set({ window, screen: window });
    });

    expect(result.current).toBe(true);
  });
});
