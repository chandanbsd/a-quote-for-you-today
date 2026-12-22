import { cleanup, renderHook } from '@testing-library/react-native';

import { useRefreshShortcut } from './use-refresh-shortcut';

// The test environment has a `window` but no event system on it, so this is a small
// stand-in that keeps the listeners and lets a test press a key.
type KeyEventLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat: boolean;
  preventDefault: jest.Mock;
};
type Listener = (event: KeyEventLike) => void;

const fakeWindow = window as unknown as {
  addEventListener?: unknown;
  removeEventListener?: unknown;
  __TAURI_INTERNALS__?: unknown;
};

let listeners: Listener[];
let addEventListener: jest.Mock;

function press(key: string, modifiers: Partial<KeyEventLike> = {}): KeyEventLike {
  const event: KeyEventLike = {
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    preventDefault: jest.fn(),
    ...modifiers,
  };
  // Copy first: a listener may remove itself while the event is delivered.
  [...listeners].forEach((listener) => listener(event));
  return event;
}

describe('useRefreshShortcut', () => {
  beforeEach(() => {
    listeners = [];
    addEventListener = jest.fn((type: string, listener: Listener) => {
      if (type === 'keydown') listeners.push(listener);
    });
    fakeWindow.addEventListener = addEventListener;
    fakeWindow.removeEventListener = jest.fn((type: string, listener: Listener) => {
      if (type === 'keydown') listeners = listeners.filter((l) => l !== listener);
    });
    fakeWindow.__TAURI_INTERNALS__ = {}; // what the desktop window puts on the page
  });

  afterEach(async () => {
    // Remove the hook first: its clean-up calls the stand-ins below.
    await cleanup();
    delete fakeWindow.addEventListener;
    delete fakeWindow.removeEventListener;
    delete fakeWindow.__TAURI_INTERNALS__;
  });

  it.each([
    ['Command-R', 'r', { metaKey: true }],
    ['Control-R', 'r', { ctrlKey: true }],
    ['Command-R with caps lock on', 'R', { metaKey: true }],
    ['F5', 'F5', {}],
  ])('refreshes on %s', async (_name, key, modifiers) => {
    const onRefresh = jest.fn();
    await renderHook(() => useRefreshShortcut(onRefresh));

    press(key, modifiers);

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("stops the web view's own reload, which would throw the whole page away", async () => {
    await renderHook(() => useRefreshShortcut(jest.fn()));

    const event = press('r', { metaKey: true });

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['R on its own', 'r', {}],
    ['Command-Shift-R', 'r', { metaKey: true, shiftKey: true }],
    ['Command-Option-R', 'r', { metaKey: true, altKey: true }],
    ['Command-T', 't', { metaKey: true }],
    ['Shift-F5', 'F5', { shiftKey: true }],
  ])('does nothing on %s, and leaves the key to the system', async (_name, key, modifiers) => {
    const onRefresh = jest.fn();
    await renderHook(() => useRefreshShortcut(onRefresh));

    const event = press(key, modifiers);

    expect(onRefresh).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('refreshes once for a key that is held down', async () => {
    const onRefresh = jest.fn();
    await renderHook(() => useRefreshShortcut(onRefresh));

    press('r', { metaKey: true });
    const repeat = press('r', { metaKey: true, repeat: true });
    press('r', { metaKey: true, repeat: true });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    // The held key must not reach the system's own reload either.
    expect(repeat.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('leaves the browser alone: a plain browser reloads the page itself', async () => {
    delete fakeWindow.__TAURI_INTERNALS__;
    const onRefresh = jest.fn();
    await renderHook(() => useRefreshShortcut(onRefresh));

    const event = press('r', { metaKey: true });

    expect(addEventListener).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('is off while the screen is not the one shown, and on again when it is', async () => {
    const onRefresh = jest.fn();
    const { rerender } = await renderHook<void, { enabled: boolean }>(
      ({ enabled }) => useRefreshShortcut(onRefresh, enabled),
      { initialProps: { enabled: false } }
    );
    press('r', { metaKey: true });
    expect(onRefresh).not.toHaveBeenCalled();

    await rerender({ enabled: true });
    press('r', { metaKey: true });

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('calls the newest callback without listening again each time it changes', async () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = await renderHook<void, { onRefresh: () => void }>(
      ({ onRefresh }) => useRefreshShortcut(onRefresh),
      { initialProps: { onRefresh: first } }
    );

    await rerender({ onRefresh: second });
    press('r', { metaKey: true });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the screen goes away', async () => {
    const onRefresh = jest.fn();
    const { unmount } = await renderHook(() => useRefreshShortcut(onRefresh));

    await unmount();
    press('r', { metaKey: true });

    expect(onRefresh).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(0);
  });
});
