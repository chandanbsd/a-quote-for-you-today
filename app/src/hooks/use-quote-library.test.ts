import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useQuoteLibrary } from './use-quote-library';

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
  };
}

/** The address of the n-th request the hook made (counting from 1). */
function requestedUrl(n: number): string {
  return (global.fetch as jest.Mock).mock.calls[n - 1][0] as string;
}

function quote(id: number, published_on: string, themes: string[] = []) {
  return { id, text: `Quote ${id}`, author: null, image_url: null, published_on, themes };
}

const ITEM_A = quote(3, '2026-09-05', ['hope']);
const ITEM_B = quote(2, '2026-09-04', ['wisdom']);
const ITEM_C = quote(1, '2026-09-03');

describe('useQuoteLibrary', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('starts loading, with nothing in the library', async () => {
    (global.fetch as jest.Mock).mockReturnValue(new Promise(() => {}));

    const { result } = await renderHook(() => useQuoteLibrary());

    expect(result.current.status).toBe('loading');
    expect(result.current.items).toEqual([]);
  });

  it('is ready after one page when the API has no more', async () => {
    mockPage([ITEM_A, ITEM_B], null);

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('asks for pages of 50, the most the API gives, newest first', async () => {
    mockPage([ITEM_A], null);

    await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(requestedUrl(1)).toContain('/api/v1/quotes/history?limit=50');
    expect(requestedUrl(1)).not.toContain('before=');
  });

  it('reads page after page with the cursor each one hands over, and is ready only after the last', async () => {
    mockPage([ITEM_A], '2026-09-05');
    const last = pendingPage();

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    expect(requestedUrl(2)).toContain('limit=50');
    expect(requestedUrl(2)).toContain('before=2026-09-05');
    // One page is in, and the library is not ready: a half-read library would answer "nothing found".
    expect(result.current.status).toBe('loading');
    expect(result.current.items).toEqual([]);

    await act(async () => {
      last.answer([ITEM_B, ITEM_C], null);
    });

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items).toEqual([ITEM_A, ITEM_B, ITEM_C]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('is ready with nothing in it when the API has no quotes', async () => {
    mockPage([], null);

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items).toEqual([]);
  });

  it('hands over each quote as the API sent it, themes included', async () => {
    mockPage([ITEM_A], null);

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items[0].themes).toEqual(['hope']);
  });

  it('reports an error when the first page fails, with nothing in the library', async () => {
    mockFailure();

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.items).toEqual([]);
  });

  it('reports an error when a later page fails, and keeps what was loaded', async () => {
    mockPage([ITEM_A], '2026-09-05');
    mockFailure();

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.items).toEqual([ITEM_A]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('reads the library again from the start on retry(), and recovers', async () => {
    mockPage([ITEM_A], '2026-09-05');
    mockFailure();
    const { result } = await renderHook(() => useQuoteLibrary());
    await waitFor(() => expect(result.current.status).toBe('error'));

    mockPage([ITEM_A], '2026-09-05');
    mockPage([ITEM_B], null);
    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items).toEqual([ITEM_A, ITEM_B]);
    expect(requestedUrl(3)).not.toContain('before=');
  });

  it('puts a quote in once when a later page repeats it, as when a quote moved while the pages loaded', async () => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    mockPage([ITEM_B, ITEM_C], null);

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items.map((q) => q.id)).toEqual([3, 2, 1]);
  });

  it.each([
    ['the same cursor again', '2026-09-04'],
    ['a newer cursor', '2026-09-30'],
  ])('stops with an error when a page answers with %s, instead of asking for ever', async (_name, cursor) => {
    mockPage([ITEM_A, ITEM_B], '2026-09-04');
    mockPage([ITEM_C], cursor);

    const { result } = await renderHook(() => useQuoteLibrary());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(result.current.items.map((q) => q.id)).toEqual([3, 2, 1]);
  });

  it('asks for no more pages once the screen is gone', async () => {
    const first = pendingPage();
    const { unmount } = await renderHook(() => useQuoteLibrary());
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    await unmount();
    await act(async () => {
      first.answer([ITEM_A], '2026-09-05');
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  describe('when the app comes back to the front', () => {
    const NEWEST = quote(4, '2026-09-06', ['peace']);
    // Published far beyond ITEM_A: a page of these does not meet the quotes already loaded.
    const FAR_1 = quote(31, '2026-09-30');
    const FAR_2 = quote(30, '2026-09-29');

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

    /** Read a library of three quotes over two pages at `loadedAt`, then move the clock to `now`. */
    async function readLibrary(loadedAt: string, now: string) {
      jest.setSystemTime(new Date(loadedAt));
      mockPage([ITEM_A, ITEM_B], '2026-09-04');
      mockPage([ITEM_C], null);
      const hook = await renderHook(() => useQuoteLibrary());
      await waitFor(() => expect(hook.result.current.status).toBe('ready'));
      jest.setSystemTime(new Date(now));
      return hook;
    }

    it('fetches the newest page on a later UTC day and lays it over the library, keeping the older pages', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');

      await comeBack();

      await waitFor(() => expect(result.current.items.map((q) => q.id)).toEqual([4, 3, 2, 1]));
      expect(result.current.status).toBe('ready');
      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect(requestedUrl(3)).toContain('/api/v1/quotes/history?limit=50');
      expect(requestedUrl(3)).not.toContain('before=');
    });

    it('keeps the library in front of the reader while it fetches', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      pendingPage();

      await comeBack();

      expect(result.current.status).toBe('ready');
      expect(result.current.items.map((q) => q.id)).toEqual([3, 2, 1]);
    });

    it('does not fetch when it comes back on the day the library was read on, however often it does', async () => {
      await readLibrary('2026-10-15T08:00:00.000Z', '2026-10-15T23:59:00.000Z');

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('fetches once for the new day, then leaves the library alone until the day after', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');
      await comeBack();
      await waitFor(() => expect(result.current.items).toHaveLength(4));

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('keeps the library and tries again the next time it comes back when the refresh failed', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      mockFailure();
      await comeBack();
      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
      expect(result.current.status).toBe('ready');
      expect(result.current.items.map((q) => q.id)).toEqual([3, 2, 1]);

      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');
      await comeBack();

      await waitFor(() => expect(result.current.items.map((q) => q.id)).toEqual([4, 3, 2, 1]));
      expect(global.fetch).toHaveBeenCalledTimes(4);
    });

    it('does not start a second request while one is out', async () => {
      await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      pendingPage();

      await comeBack();
      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('reads the library again from the start when the newest page does not reach the quotes it holds', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      // More quotes were published than one page holds: this page leaves a gap before ITEM_A.
      mockPage([FAR_1, FAR_2], '2026-09-29');
      mockPage([FAR_1, FAR_2], '2026-09-29');
      mockPage([ITEM_A, ITEM_B, ITEM_C], null);

      await comeBack();

      await waitFor(() => expect(result.current.items.map((q) => q.id)).toEqual([31, 30, 3, 2, 1]));
      expect(result.current.status).toBe('ready');
      // The refresh, then the whole library again: the first page, and the page after its cursor.
      expect(global.fetch).toHaveBeenCalledTimes(5);
      expect(requestedUrl(4)).not.toContain('before=');
      expect(requestedUrl(5)).toContain('before=2026-09-29');
    });

    it('counts the day the read started on, so a read that crossed midnight is refreshed at the next return', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      const first = pendingPage();
      const { result } = await renderHook(() => useQuoteLibrary());
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      await act(async () => {
        first.answer([ITEM_A], null);
      });
      await waitFor(() => expect(result.current.status).toBe('ready'));
      // The page was asked for on the 15th and may lack the quote of the 16th.
      mockPage([NEWEST, ITEM_A], null);

      await comeBack();

      await waitFor(() => expect(result.current.items.map((q) => q.id)).toEqual([4, 3]));
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('counts the day a refresh was asked on, so one that crossed midnight is repeated at the next return', async () => {
      const { result } = await readLibrary('2026-10-15T23:59:00.000Z', '2026-10-16T00:01:00.000Z');
      const refresh = pendingPage();
      await comeBack(); // asked on the 16th
      jest.setSystemTime(new Date('2026-10-17T00:01:00.000Z'));
      await act(async () => {
        refresh.answer([NEWEST, ITEM_A, ITEM_B], '2026-09-04');
      });
      await waitFor(() => expect(result.current.items).toHaveLength(4));
      mockPage([NEWEST, ITEM_A, ITEM_B], '2026-09-04');

      await comeBack(); // the 17th: that page may lack the quote of the 17th

      expect(global.fetch).toHaveBeenCalledTimes(4);
    });

    it('does not fetch after a read that failed: the error has its own retry', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      mockFailure();
      const { result } = await renderHook(() => useQuoteLibrary());
      await waitFor(() => expect(result.current.status).toBe('error'));
      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));

      await comeBack();

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });
});
