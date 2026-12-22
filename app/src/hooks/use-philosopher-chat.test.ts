import { act, renderHook, waitFor } from '@testing-library/react-native';

import type { Classification } from '@/lib/philosopher/classifier';
import type { Library } from '@/lib/philosopher/compose-reply';
import { greeting } from '@/lib/philosopher/persona';
import type { HistoryItem } from '@/types/quote';

import { usePhilosopherChat } from './use-philosopher-chat';

function quote(id: number, themes: string[]): HistoryItem {
  return { id, text: `Quote ${id}`, author: null, image_url: null, published_on: `2026-09-0${id}`, themes };
}

const LIBRARY: Library = { status: 'ready', items: [quote(2, ['hope']), quote(1, ['courage'])] };

function classifying(theme: string | null) {
  return jest.fn(async (_request: string, _themes: string[]): Promise<Classification> => ({ theme, by: 'keyword' }));
}

/** A classification the test answers later, to look at the chat in between. */
function pendingClassification() {
  let answer!: (classification: Classification) => void;
  const classify = jest.fn(
    () =>
      new Promise<Classification>((resolve) => {
        answer = resolve;
      })
  );
  return { classify, answer: (theme: string | null) => answer({ theme, by: 'keyword' }) };
}

describe('usePhilosopherChat', () => {
  it('opens with the philosopher greeting, and is not thinking', async () => {
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: classifying(null) }));

    expect(result.current.messages).toEqual([{ id: 0, from: 'philosopher', text: greeting(), quotes: [] }]);
    expect(result.current.thinking).toBe(false);
  });

  it('puts the request and then the reply with its quotes on the list', async () => {
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: classifying('hope') }));

    await act(async () => {
      await result.current.send('Show me hope');
    });

    const [, person, philosopher] = result.current.messages;
    expect(person).toEqual({ id: 1, from: 'person', text: 'Show me hope' });
    expect(philosopher.from).toBe('philosopher');
    expect(philosopher.id).toBe(2);
    expect(philosopher.from === 'philosopher' && philosopher.quotes.map((q) => q.id)).toEqual([2]);
    expect(result.current.thinking).toBe(false);
  });

  it('shows the request at once and is thinking until the classifier answers', async () => {
    const request = pendingClassification();
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: request.classify }));

    await act(async () => {
      void result.current.send('Show me hope');
    });

    expect(result.current.thinking).toBe(true);
    expect(result.current.messages.map((m) => m.from)).toEqual(['philosopher', 'person']);

    await act(async () => {
      request.answer('hope');
    });

    await waitFor(() => expect(result.current.thinking).toBe(false));
    expect(result.current.messages.map((m) => m.from)).toEqual(['philosopher', 'person', 'philosopher']);
  });

  it('trims what was typed, and ignores a request with nothing in it', async () => {
    const classify = classifying('hope');
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify }));

    await act(async () => {
      await result.current.send('   ');
      await result.current.send('');
    });
    expect(result.current.messages).toHaveLength(1);
    expect(classify).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.send('  Show me hope  ');
    });
    expect(result.current.messages[1]).toMatchObject({ from: 'person', text: 'Show me hope' });
  });

  it('ignores a second request while the first is still being answered', async () => {
    const request = pendingClassification();
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: request.classify }));
    await act(async () => {
      void result.current.send('first');
    });

    await act(async () => {
      await result.current.send('second');
    });

    expect(request.classify).toHaveBeenCalledTimes(1);
    expect(result.current.messages.filter((m) => m.from === 'person')).toHaveLength(1);
    await act(async () => {
      request.answer(null);
    });
  });

  it('answers again once the first answer is in', async () => {
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: classifying('hope') }));

    await act(async () => {
      await result.current.send('first');
    });
    await act(async () => {
      await result.current.send('second');
    });

    expect(result.current.messages.map((m) => m.from)).toEqual([
      'philosopher',
      'person',
      'philosopher',
      'person',
      'philosopher',
    ]);
    expect(new Set(result.current.messages.map((m) => m.id)).size).toBe(5);
  });

  it('does not word its answers the same way every time: the turn moves on with each reply', async () => {
    const { result } = await renderHook(() => usePhilosopherChat({ library: LIBRARY, classify: classifying('hope') }));

    await act(async () => {
      await result.current.send('first');
    });
    await act(async () => {
      await result.current.send('second');
    });

    expect(result.current.messages[2].text).not.toBe(result.current.messages[4].text);
  });

  it('answers from the library as it is when the request is sent, not as it was when the chat opened', async () => {
    let library: Library = { status: 'loading', items: [] };
    const { result, rerender } = await renderHook(() => usePhilosopherChat({ library, classify: classifying('hope') }));
    await act(async () => {
      await result.current.send('hope');
    });
    const loadingAnswer = result.current.messages[2];

    library = LIBRARY;
    await rerender({});
    await act(async () => {
      await result.current.send('hope');
    });
    const readyAnswer = result.current.messages[4];

    expect(loadingAnswer.from === 'philosopher' && loadingAnswer.quotes).toEqual([]);
    expect(readyAnswer.from === 'philosopher' && readyAnswer.quotes.map((q) => q.id)).toEqual([2]);
  });
});
