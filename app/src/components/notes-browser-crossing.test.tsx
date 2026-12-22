import { act } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import type { QuoteRef } from '@/lib/notes/notes-core';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { NotesBrowser } from './notes-browser';

// Counts how many times a list row is mounted. If the list is torn down and
// rebuilt when the window crosses the breakpoint, every row mounts again and
// the list loses its scroll position (and, for History, restarts its paging).
let mockRowMounts = 0;

jest.mock('./notes-list-row', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    NotesListRow: ({ note }: { note: { text: string } }) => {
      React.useEffect(() => {
        mockRowMounts += 1;
      }, []);
      return React.createElement(Text, null, note.text);
    },
  };
});

const SOCRATES: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};
const BUDDHA: QuoteRef = {
  uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33',
  text: 'Peace comes from within.',
  author: 'Buddha',
  publishedOn: '2026-09-04',
};

async function resizeTo(width: number) {
  const window = { width, height: 800, scale: 2, fontScale: 1 };
  jest.spyOn(Dimensions, 'get').mockReturnValue(window);
  await act(async () => {
    Dimensions.set({ window, screen: window });
  });
}

describe('NotesBrowser across the breakpoint', () => {
  beforeEach(() => {
    mockRowMounts = 0;
    jest.useFakeTimers();
  });

  afterEach(async () => {
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps the same list mounted when the window widens and narrows again', async () => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 500, height: 800, scale: 2, fontScale: 1 });
    const { repository } = createTestRepository();
    await repository.load();
    await act(async () => {
      repository.saveNote(SOCRATES, 'Worth asking what I would stop doing.');
      repository.saveNote(BUDDHA, 'Peace is a practice.');
      await repository.flush();
    });
    await renderWithNotes(
      <NotesBrowser
        notes={repository.listNotes()}
        onOpenNarrow={jest.fn()}
        onExport={jest.fn()}
        onImport={jest.fn()}
      />,
      repository
    );
    expect(mockRowMounts).toBe(2);

    await resizeTo(1200);
    expect(mockRowMounts).toBe(2);

    await resizeTo(500);
    expect(mockRowMounts).toBe(2);
  });
});
