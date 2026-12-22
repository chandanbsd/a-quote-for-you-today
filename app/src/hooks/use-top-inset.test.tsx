import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import {
  FLOATING_WINDOW,
  IPAD_SCREEN,
  mockIPadWindow,
  resetIPadWindow,
} from '@/test-utils/ipad-window';

import { useTopInset, useWindowControlsExtraInset } from './use-top-inset';

/** Renders `hook` inside safe-area metrics whose top inset is `top`. */
function renderInSafeArea<T>(hook: () => T, top: number) {
  const metrics = {
    frame: { x: 0, y: 0, width: 834, height: 1210 },
    insets: { top, left: 0, right: 0, bottom: 20 },
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SafeAreaProvider initialMetrics={metrics}>{children}</SafeAreaProvider>
  );
  return renderHook(hook, { wrapper });
}

const renderTopInset = (top: number) => renderInSafeArea(useTopInset, top);
const renderExtraInset = (top: number) => renderInSafeArea(useWindowControlsExtraInset, top);

describe('useTopInset', () => {
  afterEach(resetIPadWindow);

  it('is the safe-area inset when the window fills the screen', async () => {
    mockIPadWindow(IPAD_SCREEN);

    const { result } = await renderTopInset(32);

    expect(result.current).toBe(32);
  });

  it('leaves room for the window controls in a window smaller than the screen', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    const { result } = await renderTopInset(10);

    expect(result.current).toBe(WINDOW_CONTROLS_CLEARANCE);
  });

  it('does not shrink a safe-area inset that already clears the controls', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    const { result } = await renderTopInset(140);

    expect(result.current).toBe(140);
  });

  it('follows the window as it is resized', async () => {
    mockIPadWindow(IPAD_SCREEN);
    const { result } = await renderTopInset(10);
    expect(result.current).toBe(10);

    await act(async () => mockIPadWindow(FLOATING_WINDOW));
    expect(result.current).toBe(WINDOW_CONTROLS_CLEARANCE);

    await act(async () => mockIPadWindow(IPAD_SCREEN));
    expect(result.current).toBe(10);
  });

  it('treats a window that is only shorter than the screen as floating', async () => {
    mockIPadWindow({ ...IPAD_SCREEN, height: 900 });

    const { result } = await renderTopInset(10);

    expect(result.current).toBe(WINDOW_CONTROLS_CLEARANCE);
  });

  it('is only the safe-area inset away from an iPad, whatever the window size', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    jest.spyOn(Platform as unknown as { isPad: boolean }, 'isPad', 'get').mockReturnValue(false);

    const { result } = await renderTopInset(10);

    expect(result.current).toBe(10);
  });
});

describe('useWindowControlsExtraInset', () => {
  afterEach(resetIPadWindow);

  it('is what the controls need beyond the safe-area inset in a floating window', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    const { result } = await renderExtraInset(10);

    expect(result.current).toBe(WINDOW_CONTROLS_CLEARANCE - 10);
  });

  it('is 0 when the safe-area inset already clears the controls', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    const { result } = await renderExtraInset(96);

    expect(result.current).toBe(0);
  });

  it('is 0 when the window fills the screen', async () => {
    mockIPadWindow(IPAD_SCREEN);

    const { result } = await renderExtraInset(10);

    expect(result.current).toBe(0);
  });

  it('is 0 away from an iPad, whatever the window size', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    jest.spyOn(Platform as unknown as { isPad: boolean }, 'isPad', 'get').mockReturnValue(false);

    const { result } = await renderExtraInset(10);

    expect(result.current).toBe(0);
  });
});
