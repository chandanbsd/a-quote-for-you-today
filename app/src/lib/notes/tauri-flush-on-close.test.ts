import { getCurrentWindow } from '@tauri-apps/api/window';

import { CLOSE_FLUSH_TIMEOUT_MS, flushNotesOnClose } from './tauri-flush-on-close';

jest.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: jest.fn() }));

type CloseHandler = (event: unknown) => Promise<void>;

function fakeWindow() {
  const unlisten = jest.fn();
  let handler: CloseHandler | undefined;
  const onCloseRequested = jest.fn(async (registered: CloseHandler) => {
    handler = registered;
    return unlisten;
  });
  jest.mocked(getCurrentWindow).mockReturnValue({ onCloseRequested } as never);
  return {
    unlisten,
    onCloseRequested,
    /** What Tauri does when the user closes the window: run the handler and wait for it. */
    requestClose: () => (handler as CloseHandler)({}),
  };
}

describe('flushNotesOnClose', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it('saves the pending edits and only then lets the window close', async () => {
    const win = fakeWindow();
    const order: string[] = [];
    const flush = jest.fn(async () => {
      order.push('flush started');
      await Promise.resolve();
      order.push('flush finished');
    });

    await flushNotesOnClose({ flush });
    await win.requestClose();
    order.push('window may close');

    expect(order).toEqual(['flush started', 'flush finished', 'window may close']);
  });

  it('still lets the window close when the save fails', async () => {
    const win = fakeWindow();

    await flushNotesOnClose({ flush: () => Promise.reject(new Error('disk full')) });

    await expect(win.requestClose()).resolves.toBeUndefined();
  });

  it('lets the window close after a few seconds when the save never finishes', async () => {
    jest.useFakeTimers();
    const win = fakeWindow();
    await flushNotesOnClose({ flush: () => new Promise<void>(() => undefined) });

    let closed = false;
    void win.requestClose().then(() => {
      closed = true;
    });
    await jest.advanceTimersByTimeAsync(CLOSE_FLUSH_TIMEOUT_MS - 1);
    expect(closed).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    expect(closed).toBe(true);
  });

  it('hands back the function that removes the handler', async () => {
    const win = fakeWindow();

    const stop = await flushNotesOnClose({ flush: jest.fn() });
    stop();

    expect(win.unlisten).toHaveBeenCalledTimes(1);
  });
});
