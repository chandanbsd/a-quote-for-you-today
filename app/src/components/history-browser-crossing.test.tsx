import { act } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import type { HistoryItem } from '@/types/quote';

import { HistoryBrowser } from './history-browser';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

// Counts how many times a history card is mounted. If the list is torn down
// and rebuilt when the window crosses the breakpoint, every card mounts again,
// the list starts at the top instead of where the reader was, and it asks for
// older quotes straight away.
let mockCardMounts = 0;

jest.mock('./history-card', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    HistoryCard: ({ item }: { item: { text: string } }) => {
      React.useEffect(() => {
        mockCardMounts += 1;
      }, []);
      return React.createElement(Text, null, item.text);
    },
  };
});

const ITEMS: HistoryItem[] = [
  {
    id: 2,
    uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33',
    text: 'Peace comes from within.',
    author: 'Buddha',
    image_url: null,
    published_on: '2026-09-05',
  },
  {
    id: 1,
    uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
    text: 'The unexamined life is not worth living.',
    author: 'Socrates',
    image_url: null,
    published_on: '2026-09-04',
  },
];

async function resizeTo(width: number) {
  const window = { width, height: 800, scale: 2, fontScale: 1 };
  jest.spyOn(Dimensions, 'get').mockReturnValue(window);
  await act(async () => {
    Dimensions.set({ window, screen: window });
  });
}

describe('HistoryBrowser across the breakpoint', () => {
  beforeEach(() => {
    mockCardMounts = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the same list mounted when the window widens and narrows again', async () => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 500, height: 800, scale: 2, fontScale: 1 });
    const { repository } = createTestRepository();
    await renderWithNotes(
      <HistoryBrowser
        status="success"
        items={ITEMS}
        isLoadingMore={false}
        loadMoreError={false}
        refreshStatus="idle"
        loadMore={jest.fn()}
        retry={jest.fn()}
        refresh={jest.fn()}
        onOpen={jest.fn()}
      />,
      repository
    );
    expect(mockCardMounts).toBe(2);

    await resizeTo(1200);
    expect(mockCardMounts).toBe(2);

    await resizeTo(500);
    expect(mockCardMounts).toBe(2);
  });
});
