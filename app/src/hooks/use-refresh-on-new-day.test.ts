import { act, cleanup, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useRefreshOnNewDay } from './use-refresh-on-new-day';

type Props = { loadedOn: string | null; refresh: () => void };

// RN's jest setup already mocks AppState, so spyOn returns that same mock with the call
// history of earlier tests. Each test clears it, so the only registration left is the
// one the hook under test made.
const addListener = jest.spyOn(AppState, 'addEventListener');

// The test environment has a `window` but no event system on it (as on a phone), so this is a
// small stand-in that keeps the listeners and lets a test move the window's focus.
const fakeWindow = window as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
let windowListeners: Record<string, (() => void)[]>;

function installWindowEvents() {
  windowListeners = {};
  fakeWindow.addEventListener = jest.fn((type: string, listener: () => void) => {
    (windowListeners[type] ??= []).push(listener);
  });
  fakeWindow.removeEventListener = jest.fn((type: string, listener: () => void) => {
    windowListeners[type] = (windowListeners[type] ?? []).filter((l) => l !== listener);
  });
}

/** The window gets the keyboard focus back. */
async function focusWindow() {
  await act(async () => [...(windowListeners.focus ?? [])].forEach((listener) => listener()));
}

/** The 'change' handler the hook gave to AppState, and the subscription AppState handed back. */
function registered() {
  const index = addListener.mock.calls.findIndex(([event]) => event === 'change');
  expect(index).toBeGreaterThanOrEqual(0);
  return {
    handler: addListener.mock.calls[index][1] as (state: AppStateStatus) => void,
    subscription: addListener.mock.results[index].value as { remove: jest.Mock },
  };
}

/** The app moves to `state`, as the system reports it. */
async function moveTo(state: AppStateStatus) {
  const { handler } = registered();
  await act(async () => handler(state));
}

async function render(initialProps: Props) {
  return renderHook<void, Props>(({ loadedOn, refresh }) => useRefreshOnNewDay(loadedOn, refresh), {
    initialProps,
  });
}

describe('useRefreshOnNewDay', () => {
  beforeEach(() => {
    addListener.mockClear();
    jest.useFakeTimers();
  });

  afterEach(async () => {
    // Remove the hook first: its clean-up calls the window stand-ins that are deleted below.
    await cleanup();
    jest.useRealTimers();
    delete fakeWindow.addEventListener;
    delete fakeWindow.removeEventListener;
  });

  it('refreshes when the app comes back on a later UTC day than the data is from', async () => {
    jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
    const refresh = jest.fn();
    await render({ loadedOn: '2026-10-15', refresh });

    await moveTo('active');

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the app comes back on the same UTC day, however often it does', async () => {
    jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
    const refresh = jest.fn();
    await render({ loadedOn: '2026-10-15', refresh });

    await moveTo('active');
    await moveTo('background');
    await moveTo('active');

    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(['background', 'inactive'] as const)(
    'does nothing when the app goes to %s, even if the day has changed',
    async (state) => {
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      const refresh = jest.fn();
      await render({ loadedOn: '2026-10-15', refresh });

      await moveTo(state);

      expect(refresh).not.toHaveBeenCalled();
    }
  );

  it('does nothing while there is no data yet: loading, or a first load that failed, has its own way back', async () => {
    jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
    const refresh = jest.fn();
    await render({ loadedOn: null, refresh });

    await moveTo('active');

    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks again each time the app comes back while the data is still from an earlier day', async () => {
    jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
    const refresh = jest.fn();
    await render({ loadedOn: '2026-10-15', refresh });

    // A refresh that fails leaves `loadedOn` where it was, so the next return tries again.
    await moveTo('active');
    await moveTo('active');

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('stops asking once the data is from the new day', async () => {
    jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
    const refresh = jest.fn();
    const { rerender } = await render({ loadedOn: '2026-10-15', refresh });
    await moveTo('active');

    await rerender({ loadedOn: '2026-10-16', refresh });
    await moveTo('active');

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('counts any other day as a new one, so a device clock set back is asked about too', async () => {
    jest.setSystemTime(new Date('2026-10-14T12:00:00.000Z'));
    const refresh = jest.fn();
    await render({ loadedOn: '2026-10-15', refresh });

    await moveTo('active');

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('calls the newest refresh and reads the newest day without registering again each time they change', async () => {
    jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = await render({ loadedOn: '2026-10-15', refresh: first });

    await rerender({ loadedOn: '2026-10-15', refresh: second });
    await moveTo('active');

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(addListener.mock.calls.filter(([event]) => event === 'change')).toHaveLength(1);
  });

  it('stops listening when the screen goes away', async () => {
    const { unmount } = await render({ loadedOn: '2026-10-15', refresh: jest.fn() });
    const { subscription } = registered();

    await unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });

  describe('when the window gets the focus back', () => {
    // A web page or a desktop window can stay visible while another window has the focus. Then
    // AppState, which the web builds on `visibilitychange`, reports nothing, but `focus` fires.
    beforeEach(() => {
      installWindowEvents();
    });

    it('refreshes on a later UTC day than the data is from', async () => {
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      const refresh = jest.fn();
      await render({ loadedOn: '2026-10-15', refresh });

      await focusWindow();

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('does nothing on the day the data is from, however often it happens', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      const refresh = jest.fn();
      await render({ loadedOn: '2026-10-15', refresh });

      await focusWindow();
      await focusWindow();

      expect(refresh).not.toHaveBeenCalled();
      // It is listening: this test would otherwise pass for a hook that never does.
      expect(windowListeners.focus).toHaveLength(1);
    });

    it('does nothing while there is no data yet', async () => {
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      const refresh = jest.fn();
      await render({ loadedOn: null, refresh });

      await focusWindow();

      expect(refresh).not.toHaveBeenCalled();
      // It is listening: the test above would otherwise pass for a hook that never does.
      expect(windowListeners.focus).toHaveLength(1);
    });

    it('calls the newest refresh and reads the newest day without listening again each time they change', async () => {
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      const first = jest.fn();
      const second = jest.fn();
      const { rerender } = await render({ loadedOn: '2026-10-15', refresh: first });

      await rerender({ loadedOn: '2026-10-15', refresh: second });
      await focusWindow();

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
      expect(fakeWindow.addEventListener).toHaveBeenCalledTimes(1);
    });

    it('stops listening when the screen goes away', async () => {
      const { unmount } = await render({ loadedOn: '2026-10-15', refresh: jest.fn() });
      expect(windowListeners.focus).toHaveLength(1);

      await unmount();

      expect(windowListeners.focus).toHaveLength(0);
    });

    it('is left out where the window has no event system, as on a phone, and the app state still works', async () => {
      delete fakeWindow.addEventListener;
      delete fakeWindow.removeEventListener;
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      const refresh = jest.fn();
      const { unmount } = await render({ loadedOn: '2026-10-15', refresh });

      await moveTo('active');
      await unmount();

      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });
});
