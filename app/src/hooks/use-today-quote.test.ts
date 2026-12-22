import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useTodayQuote } from './use-today-quote';

function mockFetchOnce(response: { ok: boolean; status?: number; json?: () => Promise<unknown> }) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: response.ok,
    status: response.status ?? (response.ok ? 200 : 500),
    json: response.json ?? (async () => ({})),
  });
}

// A fetch that stays pending until the test answers it, to look at the state in between.
function pendingFetch() {
  let respond!: (response: unknown) => void;
  (global.fetch as jest.Mock).mockReturnValueOnce(
    new Promise((resolve) => {
      respond = resolve;
    })
  );
  return {
    succeedWith: (quote: unknown) => respond({ ok: true, status: 200, json: async () => quote }),
    fail: () => respond({ ok: false, status: 500, json: async () => ({}) }),
  };
}

describe('useTodayQuote', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('starts in the loading state', async () => {
    // Mock fetch with a delayed response to catch the loading state
    (global.fetch as jest.Mock).mockResolvedValueOnce(
      new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            status: 200,
            json: async () => ({ id: 1, text: 'x', author: null, image_url: null }),
          });
        }, 100);
      })
    );

    const { result } = await renderHook(() => useTodayQuote());

    // Check the state immediately - request is still pending
    expect(result.current.status).toBe('loading');

    // waitFor advances fake timers internally within its own act() wrapper
    await waitFor(() => expect(result.current.status).not.toBe('loading'));
  });

  it('transitions to success with the fetched quote', async () => {
    const quote = { id: 1, text: 'Know thyself.', author: 'Socrates', image_url: null };
    mockFetchOnce({ ok: true, json: async () => quote });

    const { result } = await renderHook(() => useTodayQuote());

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.quote).toEqual(quote);
  });

  it('transitions to error when the response is not ok', async () => {
    mockFetchOnce({ ok: false, status: 404 });

    const { result } = await renderHook(() => useTodayQuote());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.quote).toBeNull();
  });

  it('transitions to error when fetch rejects outright', async () => {
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('network down'));

    const { result } = await renderHook(() => useTodayQuote());

    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('retry() re-fetches and can recover from error to success', async () => {
    mockFetchOnce({ ok: false, status: 500 });
    const { result } = await renderHook(() => useTodayQuote());
    await waitFor(() => expect(result.current.status).toBe('error'));

    const quote = { id: 2, text: 'This too shall pass.', author: null, image_url: null };
    mockFetchOnce({ ok: true, json: async () => quote });

    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.quote).toEqual(quote);
  });

  describe('refresh()', () => {
    const TODAY = { id: 1, text: 'Know thyself.', author: 'Socrates', image_url: null };
    const TOMORROW = { id: 2, text: 'This too shall pass.', author: null, image_url: null };

    async function showToday() {
      mockFetchOnce({ ok: true, json: async () => TODAY });
      const hook = await renderHook(() => useTodayQuote());
      await waitFor(() => expect(hook.result.current.status).toBe('success'));
      return hook;
    }

    it('starts idle', async () => {
      const { result } = await showToday();

      expect(result.current.refreshStatus).toBe('idle');
    });

    it('keeps the quote on screen while it fetches, then shows the new one', async () => {
      const { result } = await showToday();
      const request = pendingFetch();

      await act(async () => {
        result.current.refresh();
      });

      expect(result.current.status).toBe('success');
      expect(result.current.quote).toEqual(TODAY);
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.succeedWith(TOMORROW);
      });

      await waitFor(() => expect(result.current.quote).toEqual(TOMORROW));
      expect(result.current.status).toBe('success');
      expect(result.current.refreshStatus).toBe('idle');
    });

    it('keeps the quote and says so when the refresh fails', async () => {
      const { result } = await showToday();
      const request = pendingFetch();
      await act(async () => {
        result.current.refresh();
      });

      await act(async () => {
        request.fail();
      });

      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      expect(result.current.status).toBe('success');
      expect(result.current.quote).toEqual(TODAY);
    });

    it('clears the failure as soon as the next refresh starts, and recovers', async () => {
      const { result } = await showToday();
      mockFetchOnce({ ok: false, status: 500 });
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      const request = pendingFetch();

      await act(async () => {
        result.current.refresh();
      });
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.succeedWith(TOMORROW);
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('idle'));
      expect(result.current.quote).toEqual(TOMORROW);
    });

    it('does not start a second request while one refresh is out', async () => {
      const { result } = await showToday();
      pendingFetch();
      await act(async () => {
        result.current.refresh();
      });

      await act(async () => {
        result.current.refresh();
      });

      // The first load and the one refresh.
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('can be pressed again once a refresh has finished', async () => {
      const { result } = await showToday();
      mockFetchOnce({ ok: true, json: async () => TOMORROW });
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.quote).toEqual(TOMORROW));

      mockFetchOnce({ ok: true, json: async () => TODAY });
      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.quote).toEqual(TODAY));
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('recovers from the error screen without showing a spinner first', async () => {
      mockFetchOnce({ ok: false, status: 500 });
      const { result } = await renderHook(() => useTodayQuote());
      await waitFor(() => expect(result.current.status).toBe('error'));
      mockFetchOnce({ ok: true, json: async () => TODAY });

      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.status).toBe('success'));
      expect(result.current.quote).toEqual(TODAY);
    });

    it('forgets an earlier failed refresh when retry() loads the quote again', async () => {
      mockFetchOnce({ ok: false, status: 500 });
      const { result } = await renderHook(() => useTodayQuote());
      await waitFor(() => expect(result.current.status).toBe('error'));
      mockFetchOnce({ ok: false, status: 500 });
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      mockFetchOnce({ ok: true, json: async () => TODAY });

      await act(async () => {
        result.current.retry();
      });

      await waitFor(() => expect(result.current.status).toBe('success'));
      expect(result.current.refreshStatus).toBe('idle');
    });
  });

  describe('when the app comes back to the front', () => {
    const DAY_ONE = { id: 1, text: 'Know thyself.', author: 'Socrates', image_url: null };
    const DAY_TWO = { id: 2, text: 'This too shall pass.', author: null, image_url: null };
    const DAY_THREE = { id: 3, text: 'Nothing in excess.', author: null, image_url: null };

    // RN's jest setup already mocks AppState, so spyOn returns that same mock with the call
    // history of earlier tests. Clear it, so the only registration left is the one this
    // test's hook makes.
    const addListener = jest.spyOn(AppState, 'addEventListener');

    beforeEach(() => {
      addListener.mockClear();
    });

    /** The app is brought back to the front, as the system reports it. */
    async function comeBack() {
      const registration = addListener.mock.calls.find(([event]) => event === 'change');
      expect(registration).toBeDefined();
      const handler = registration![1] as (state: AppStateStatus) => void;
      await act(async () => handler('active'));
    }

    /** Show the first day's quote, loaded at `loadedAt`, then move the clock to `now`. */
    async function showDayOne(loadedAt: string, now: string) {
      jest.setSystemTime(new Date(loadedAt));
      mockFetchOnce({ ok: true, json: async () => DAY_ONE });
      const hook = await renderHook(() => useTodayQuote());
      await waitFor(() => expect(hook.result.current.status).toBe('success'));
      jest.setSystemTime(new Date(now));
      return hook;
    }

    it('fetches the new quote on a later UTC day, keeping the old one on screen until it arrives', async () => {
      const { result } = await showDayOne('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      const request = pendingFetch();

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(result.current.quote).toEqual(DAY_ONE);
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.succeedWith(DAY_TWO);
      });

      await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));
      expect(result.current.refreshStatus).toBe('idle');
    });

    it('does not fetch when it comes back on the day the quote was fetched on, however often it does', async () => {
      await showDayOne('2026-10-15T08:00:00.000Z', '2026-10-15T23:59:00.000Z');

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('fetches once for the new day, then leaves the quote alone until the day after', async () => {
      const { result } = await showDayOne('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockFetchOnce({ ok: true, json: async () => DAY_TWO });
      await comeBack();
      await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('tries again the next time it comes back when the refresh failed, until one works', async () => {
      const { result } = await showDayOne('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockFetchOnce({ ok: false, status: 500 });
      await comeBack();
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      expect(result.current.quote).toEqual(DAY_ONE);
      mockFetchOnce({ ok: true, json: async () => DAY_TWO });

      await comeBack();

      await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('fetches again if midnight passed while the request for the quote was out', async () => {
      // The request left on day one, so the answer may be day one's quote even though it arrived on day two.
      jest.setSystemTime(new Date('2026-10-15T23:59:50.000Z'));
      const firstRequest = pendingFetch();
      const { result } = await renderHook(() => useTodayQuote());
      jest.setSystemTime(new Date('2026-10-16T00:00:10.000Z'));
      await act(async () => {
        firstRequest.succeedWith(DAY_ONE);
      });
      await waitFor(() => expect(result.current.status).toBe('success'));
      mockFetchOnce({ ok: true, json: async () => DAY_TWO });

      await comeBack();

      await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('fetches again if midnight passed while a refresh was out', async () => {
      const { result } = await showDayOne('2026-10-14T08:00:00.000Z', '2026-10-15T23:59:50.000Z');
      const request = pendingFetch();
      await comeBack();
      // The refresh left on the 15th, so its answer may be the 15th's quote even though it arrived on the 16th.
      jest.setSystemTime(new Date('2026-10-16T00:00:10.000Z'));
      await act(async () => {
        request.succeedWith(DAY_TWO);
      });
      await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));
      mockFetchOnce({ ok: true, json: async () => DAY_THREE });

      await comeBack();

      await waitFor(() => expect(result.current.quote).toEqual(DAY_THREE));
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    describe('and the window gets the focus at the same time, as on a tab switch', () => {
      // The test environment has a `window` but no event system on it: a small stand-in.
      const fakeWindow = window as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
      let focusListeners: (() => void)[];

      beforeEach(() => {
        focusListeners = [];
        fakeWindow.addEventListener = jest.fn((type: string, listener: () => void) => {
          if (type === 'focus') focusListeners.push(listener);
        });
        fakeWindow.removeEventListener = jest.fn();
      });

      afterEach(async () => {
        // Remove the hook first: its clean-up calls the stand-ins that are deleted below.
        await cleanup();
        delete fakeWindow.addEventListener;
        delete fakeWindow.removeEventListener;
      });

      it('sends one request, not one for each', async () => {
        const { result } = await showDayOne('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
        const request = pendingFetch();

        // The page becomes visible, and then the window gets the focus.
        await comeBack();
        await act(async () => focusListeners.forEach((listener) => listener()));

        expect(focusListeners).toHaveLength(1);
        expect(global.fetch).toHaveBeenCalledTimes(2);

        await act(async () => {
          request.succeedWith(DAY_TWO);
        });
        await waitFor(() => expect(result.current.quote).toEqual(DAY_TWO));
      });
    });

    it('does not fetch after a first load that failed: the error screen has its own "Try again"', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      mockFetchOnce({ ok: false, status: 500 });
      const { result } = await renderHook(() => useTodayQuote());
      await waitFor(() => expect(result.current.status).toBe('error'));
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('does not start a second request while retry() is loading the quote from scratch', async () => {
      const { result } = await showDayOne('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      pendingFetch();
      await act(async () => {
        result.current.retry();
      });

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });
});
