import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useQuoteHistory } from './use-quote-history';

function mockPage(items: unknown[], nextCursor: string | null) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({ items, next_cursor: nextCursor }),
  });
}

function mockFailure(status = 500) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status, json: async () => ({}) });
}

// A response the test answers later, to look at the state in between.
function pendingPage() {
  let respond!: (response: unknown) => void;
  (global.fetch as jest.Mock).mockReturnValueOnce(
    new Promise((resolve) => {
      respond = resolve;
    })
  );
  return {
    answer: (items: unknown[], nextCursor: string | null) =>
      respond({ ok: true, status: 200, json: async () => ({ items, next_cursor: nextCursor }) }),
    fail: () => respond({ ok: false, status: 500, json: async () => ({}) }),
  };
}

const ITEM_A = { id: 3, text: 'A', author: null, image_url: null, published_on: '2026-09-05' };
const ITEM_B = { id: 2, text: 'B', author: null, image_url: null, published_on: '2026-09-04' };
const ITEM_C = { id: 1, text: 'C', author: null, image_url: null, published_on: '2026-09-03' };

describe('useQuoteHistory', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('loads the first page on mount', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');

    const { result } = await renderHook(() => useQuoteHistory());

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
  });

  it('surfaces an error status when the first page fails', async () => {
    mockFailure();

    const { result } = await renderHook(() => useQuoteHistory());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.items).toEqual([]);
  });

  it('loadMore appends the next page and advances past it', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('success'));

    mockPage([ITEM_C], null);
    await act(async () => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.items).toEqual([ITEM_A, ITEM_B, ITEM_C]));
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('loadMore failure sets loadMoreError and leaves existing items untouched', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('success'));

    mockFailure();
    await act(async () => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.loadMoreError).toBe(true));
    expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
  });

  it('loadMore is a no-op once there are no more pages', async () => {
    mockPage([ITEM_A], null);
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('success'));

    const fetchCallsBefore = (global.fetch as jest.Mock).mock.calls.length;
    await act(async () => {
      result.current.loadMore();
    });

    expect((global.fetch as jest.Mock).mock.calls.length).toBe(fetchCallsBefore);
  });

  it('retry() re-runs the initial load and can recover from error', async () => {
    mockFailure();
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('error'));

    mockPage([ITEM_A], null);
    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.items).toEqual([ITEM_A]);
  });

  it('loadMore requests the next page using the returned cursor', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('success'));

    mockPage([ITEM_C], null);
    await act(async () => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.items).toEqual([ITEM_A, ITEM_B, ITEM_C]));
    expect((global.fetch as jest.Mock).mock.calls[1][0]).toContain('before=2026-09-04');
  });

  it('a loadMore in flight when retry() is called does not corrupt post-retry state', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    const { result } = await renderHook(() => useQuoteHistory());
    await waitFor(() => expect(result.current.status).toBe('success'));

    // Start loadMore, but keep its fetch pending so we control exactly when
    // it resolves relative to the retry() below.
    let resolveLoadMore: (value: { ok: boolean; status: number; json: () => Promise<unknown> }) => void;
    (global.fetch as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLoadMore = resolve;
        })
    );
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.isLoadingMore).toBe(true));

    // retry() while the loadMore fetch above is still unresolved. Its own
    // fetch resolves first.
    mockPage([ITEM_A], null);
    await act(async () => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.items).toEqual([ITEM_A]);

    // Now let the stale loadMore fetch resolve. Because it started before
    // retry() reset everything, it must be ignored rather than appending
    // its page or flipping loadMoreError on top of the post-retry state.
    await act(async () => {
      resolveLoadMore({ ok: true, status: 200, json: async () => ({ items: [ITEM_C], next_cursor: null }) });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.items).toEqual([ITEM_A]);
    expect(result.current.nextCursor).toBeNull();
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.loadMoreError).toBe(false);
  });

  describe('refresh()', () => {
    const NEWEST = { id: 4, text: 'N', author: null, image_url: null, published_on: '2026-09-06' };
    // Published far beyond ITEM_A: a page of these does not meet the quotes already shown.
    const FAR_1 = { id: 31, text: 'F1', author: null, image_url: null, published_on: '2026-09-30' };
    const FAR_2 = { id: 30, text: 'F2', author: null, image_url: null, published_on: '2026-09-29' };

    async function showFirstPage() {
      mockPage([ITEM_A, ITEM_B], '2026-09-04');
      const hook = await renderHook(() => useQuoteHistory());
      await waitFor(() => expect(hook.result.current.status).toBe('success'));
      return hook;
    }

    it('starts idle', async () => {
      const { result } = await showFirstPage();

      expect(result.current.refreshStatus).toBe('idle');
    });

    it('keeps the list on screen while it fetches, then puts the new quote in front', async () => {
      const { result } = await showFirstPage();
      const request = pendingPage();

      await act(async () => {
        result.current.refresh();
      });

      expect(result.current.status).toBe('success');
      expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.answer([NEWEST, ITEM_A], '2026-09-05');
      });

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      expect(result.current.refreshStatus).toBe('idle');
      // The older quote still on the list keeps its cursor.
      expect(result.current.nextCursor).toBe('2026-09-04');
    });

    it('asks for the first page, not the one after the last loaded', async () => {
      const { result } = await showFirstPage();
      mockPage([ITEM_A, ITEM_B], '2026-09-04');

      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.refreshStatus).toBe('idle'));
      const url = (global.fetch as jest.Mock).mock.calls[1][0] as string;
      expect(url).toContain('/api/v1/quotes/history?limit=20');
      expect(url).not.toContain('before=');
    });

    it('keeps the older pages that were loaded, and the end of the list', async () => {
      const { result } = await showFirstPage();
      mockPage([ITEM_C], null);
      await act(async () => {
        result.current.loadMore();
      });
      await waitFor(() => expect(result.current.items).toEqual([ITEM_A, ITEM_B, ITEM_C]));
      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');

      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B, ITEM_C]));
      expect(result.current.nextCursor).toBeNull();
    });

    it('keeps the list and says so when the refresh fails', async () => {
      const { result } = await showFirstPage();
      mockFailure();

      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      expect(result.current.status).toBe('success');
      expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
    });

    it('clears the failure as soon as the next refresh starts, and recovers', async () => {
      const { result } = await showFirstPage();
      mockFailure();
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      const request = pendingPage();

      await act(async () => {
        result.current.refresh();
      });
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.answer([NEWEST, ITEM_A], '2026-09-05');
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('idle'));
      expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]);
    });

    it('does not start a second request while one refresh is out', async () => {
      const { result } = await showFirstPage();
      pendingPage();
      await act(async () => {
        result.current.refresh();
      });

      await act(async () => {
        result.current.refresh();
      });

      // The first page and the one refresh.
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('starts over when the newest page does not reach the quotes already loaded', async () => {
      const { result } = await showFirstPage();
      const request = pendingPage();
      await act(async () => {
        result.current.refresh();
      });
      // The list is loaded again from the first page: this is that answer.
      mockPage([FAR_1, FAR_2], '2026-09-29');

      await act(async () => {
        request.answer([FAR_1, FAR_2], '2026-09-29');
      });

      await waitFor(() => expect(result.current.items).toEqual([FAR_1, FAR_2]));
      expect(result.current.status).toBe('success');
      expect(result.current.refreshStatus).toBe('idle');
      expect(result.current.nextCursor).toBe('2026-09-29');
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('adds an older page that was still on its way when the refresh landed', async () => {
      const { result } = await showFirstPage();
      const olderPage = pendingPage();
      await act(async () => {
        result.current.loadMore();
      });
      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      // The older page is still on its way, so its spinner stays.
      expect(result.current.isLoadingMore).toBe(true);

      await act(async () => {
        olderPage.answer([ITEM_C], null);
      });

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B, ITEM_C]));
      expect(result.current.isLoadingMore).toBe(false);
    });

    it('drops an older page that was still on its way when the refresh started the list over', async () => {
      const { result } = await showFirstPage();
      const olderPage = pendingPage();
      await act(async () => {
        result.current.loadMore();
      });
      const refreshed = pendingPage();
      await act(async () => {
        result.current.refresh();
      });
      mockPage([FAR_1, FAR_2], '2026-09-29');
      await act(async () => {
        refreshed.answer([FAR_1, FAR_2], '2026-09-29');
      });
      await waitFor(() => expect(result.current.items).toEqual([FAR_1, FAR_2]));

      await act(async () => {
        olderPage.answer([ITEM_C], null);
      });

      expect(result.current.items).toEqual([FAR_1, FAR_2]);
      expect(result.current.nextCursor).toBe('2026-09-29');
      expect(result.current.isLoadingMore).toBe(false);
    });

    it('ignores an answer that arrives after the list was loaded again', async () => {
      const { result } = await showFirstPage();
      const request = pendingPage();
      await act(async () => {
        result.current.refresh();
      });
      mockPage([ITEM_A], null);
      await act(async () => {
        result.current.retry();
      });
      await waitFor(() => expect(result.current.items).toEqual([ITEM_A]));

      await act(async () => {
        request.answer([NEWEST, ITEM_A, ITEM_B], '2026-09-04');
      });

      expect(result.current.items).toEqual([ITEM_A]);
      expect(result.current.refreshStatus).toBe('idle');
    });

    it('does not report a failure that arrives after the list was loaded again', async () => {
      const { result } = await showFirstPage();
      const request = pendingPage();
      await act(async () => {
        result.current.refresh();
      });
      mockPage([ITEM_A], null);
      await act(async () => {
        result.current.retry();
      });
      await waitFor(() => expect(result.current.items).toEqual([ITEM_A]));

      await act(async () => {
        request.fail();
      });

      expect(result.current.refreshStatus).toBe('idle');
      expect(result.current.items).toEqual([ITEM_A]);
    });

    it('recovers from the error screen', async () => {
      mockFailure();
      const { result } = await renderHook(() => useQuoteHistory());
      await waitFor(() => expect(result.current.status).toBe('error'));
      mockPage([ITEM_A], null);

      await act(async () => {
        result.current.refresh();
      });

      await waitFor(() => expect(result.current.status).toBe('success'));
      expect(result.current.items).toEqual([ITEM_A]);
    });

    it('forgets an earlier failed refresh when the first page is loaded again', async () => {
      mockFailure();
      const { result } = await renderHook(() => useQuoteHistory());
      await waitFor(() => expect(result.current.status).toBe('error'));
      mockFailure();
      await act(async () => {
        result.current.refresh();
      });
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      mockPage([ITEM_A], null);

      await act(async () => {
        result.current.retry();
      });

      await waitFor(() => expect(result.current.status).toBe('success'));
      expect(result.current.refreshStatus).toBe('idle');
    });
  });

  describe('when the app comes back to the front', () => {
    const NEWEST = { id: 4, text: 'N', author: null, image_url: null, published_on: '2026-09-06' };
    const NEWER = { id: 5, text: 'M', author: null, image_url: null, published_on: '2026-09-07' };
    // Published far beyond ITEM_A: a page of these does not meet the quotes already shown.
    const FAR_1 = { id: 31, text: 'F1', author: null, image_url: null, published_on: '2026-09-30' };
    const FAR_2 = { id: 30, text: 'F2', author: null, image_url: null, published_on: '2026-09-29' };

    // RN's jest setup already mocks AppState, so spyOn returns that same mock with the call
    // history of earlier tests. Clear it, so the only registration left is the one this
    // test's hook makes.
    const addListener = jest.spyOn(AppState, 'addEventListener');

    beforeEach(() => {
      addListener.mockClear();
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    /** The app is brought back to the front, as the system reports it. */
    async function comeBack() {
      const registration = addListener.mock.calls.find(([event]) => event === 'change');
      expect(registration).toBeDefined();
      const handler = registration![1] as (state: AppStateStatus) => void;
      await act(async () => handler('active'));
    }

    /** Show the first page, loaded at `loadedAt`, then move the clock to `now`. */
    async function showFirstPage(loadedAt: string, now: string) {
      jest.setSystemTime(new Date(loadedAt));
      mockPage([ITEM_A, ITEM_B], '2026-09-04');
      const hook = await renderHook(() => useQuoteHistory());
      await waitFor(() => expect(hook.result.current.status).toBe('success'));
      jest.setSystemTime(new Date(now));
      return hook;
    }

    it('fetches the newest page on a later UTC day, keeping the list on screen and laying the page over it', async () => {
      const { result } = await showFirstPage('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      const request = pendingPage();

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
      expect(result.current.refreshStatus).toBe('refreshing');

      await act(async () => {
        request.answer([NEWEST, ITEM_A], '2026-09-05');
      });

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      expect(result.current.refreshStatus).toBe('idle');
    });

    it('does not fetch when it comes back on the day the list was fetched on, however often it does', async () => {
      await showFirstPage('2026-10-15T08:00:00.000Z', '2026-10-15T23:59:00.000Z');

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('fetches once for the new day, then leaves the list alone until the day after', async () => {
      const { result } = await showFirstPage('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockPage([NEWEST, ITEM_A], '2026-09-05');
      await comeBack();
      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('tries again the next time it comes back when the refresh failed, until one works', async () => {
      const { result } = await showFirstPage('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockFailure();
      await comeBack();
      await waitFor(() => expect(result.current.refreshStatus).toBe('failed'));
      expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
      mockPage([NEWEST, ITEM_A], '2026-09-05');

      await comeBack();

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('fetches again if midnight passed while the first page was out', async () => {
      // The request left on day one, so the answer may be day one's list even though it arrived on day two.
      jest.setSystemTime(new Date('2026-10-15T23:59:50.000Z'));
      const firstPage = pendingPage();
      const { result } = await renderHook(() => useQuoteHistory());
      jest.setSystemTime(new Date('2026-10-16T00:00:10.000Z'));
      await act(async () => {
        firstPage.answer([ITEM_A, ITEM_B], '2026-09-04');
      });
      await waitFor(() => expect(result.current.status).toBe('success'));
      mockPage([NEWEST, ITEM_A], '2026-09-05');

      await comeBack();

      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('fetches again if midnight passed while a refresh was out', async () => {
      const { result } = await showFirstPage('2026-10-14T08:00:00.000Z', '2026-10-15T23:59:50.000Z');
      const request = pendingPage();
      await comeBack();
      // The refresh left on the 15th, so its answer may be the 15th's list even though it arrived on the 16th.
      jest.setSystemTime(new Date('2026-10-16T00:00:10.000Z'));
      await act(async () => {
        request.answer([NEWEST, ITEM_A], '2026-09-05');
      });
      await waitFor(() => expect(result.current.items).toEqual([NEWEST, ITEM_A, ITEM_B]));
      mockPage([NEWER, NEWEST], '2026-09-06');

      await comeBack();

      await waitFor(() => expect(result.current.items).toEqual([NEWER, NEWEST, ITEM_A, ITEM_B]));
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('does not fetch after a first load that failed: the error screen has its own "Try again"', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      mockFailure();
      const { result } = await renderHook(() => useQuoteHistory());
      await waitFor(() => expect(result.current.status).toBe('error'));
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('does not start another request while a refresh has started the list over', async () => {
      const { result } = await showFirstPage('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      const refreshed = pendingPage();
      await comeBack();
      // The newest page does not reach what is shown, so the list is loaded again from the first page.
      const reload = pendingPage();
      await act(async () => {
        refreshed.answer([FAR_1, FAR_2], '2026-09-29');
      });
      await waitFor(() => expect(result.current.status).toBe('loading'));

      await comeBack();

      // The first page, the refresh, and the reload it started.
      expect(global.fetch).toHaveBeenCalledTimes(3);

      await act(async () => {
        reload.answer([FAR_1, FAR_2], '2026-09-29');
      });
      await waitFor(() => expect(result.current.items).toEqual([FAR_1, FAR_2]));
    });
  });
});
