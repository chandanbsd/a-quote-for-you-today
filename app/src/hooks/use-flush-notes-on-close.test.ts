import { renderHook } from '@testing-library/react-native';

import { flushNotesOnClose } from '@/lib/notes/tauri-flush-on-close';

import { useFlushNotesOnClose } from './use-flush-notes-on-close';

jest.mock('@/lib/notes/tauri-flush-on-close', () => ({ flushNotesOnClose: jest.fn() }));

const flushNotesOnCloseMock = jest.mocked(flushNotesOnClose);
const marked = window as unknown as Record<string, unknown>;
const repository = { flush: jest.fn() };

describe('useFlushNotesOnClose', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.resetAllMocks();
  });

  it('does nothing outside the desktop shell', async () => {
    await renderHook(() => useFlushNotesOnClose(repository));

    expect(flushNotesOnCloseMock).not.toHaveBeenCalled();
  });

  it('registers once in the desktop shell and removes the handler on unmount', async () => {
    marked.__TAURI_INTERNALS__ = {};
    const stop = jest.fn();
    flushNotesOnCloseMock.mockResolvedValue(stop);

    const { unmount } = await renderHook(() => useFlushNotesOnClose(repository));
    await Promise.resolve();
    expect(flushNotesOnCloseMock).toHaveBeenCalledTimes(1);
    expect(flushNotesOnCloseMock).toHaveBeenCalledWith(repository);

    await unmount();

    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('removes the handler at once when the screen is gone before registration finished', async () => {
    marked.__TAURI_INTERNALS__ = {};
    const stop = jest.fn();
    let finishRegistering!: (stop: () => void) => void;
    flushNotesOnCloseMock.mockReturnValue(
      new Promise((resolve) => {
        finishRegistering = resolve;
      })
    );

    const { unmount } = await renderHook(() => useFlushNotesOnClose(repository));
    await unmount();
    finishRegistering(stop);
    await Promise.resolve();

    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('survives the window API being unavailable', async () => {
    marked.__TAURI_INTERNALS__ = {};
    flushNotesOnCloseMock.mockRejectedValue(new Error('not allowed'));

    await expect(renderHook(() => useFlushNotesOnClose(repository))).resolves.toBeDefined();
  });
});
