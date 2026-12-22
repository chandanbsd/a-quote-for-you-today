import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { NotesProvider, useNotesRepository } from '@/lib/notes/notes-context';
import type { QuoteRef } from '@/lib/notes/notes-core';
import type { NotesRepository } from '@/lib/notes/notes-repository';
import { createTestRepository } from '@/test-utils/test-repository';

import { useNote, useStoredNote } from './use-note';
import { useNotesList } from './use-notes-list';

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

function providerFor(repository: NotesRepository) {
  return function NotesRepositoryProvider({ children }: { children: ReactNode }) {
    return <NotesProvider repository={repository}>{children}</NotesProvider>;
  };
}

describe('useNote', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    // The debounced save completes asynchronously and notifies subscribed
    // hooks, so let it finish inside act().
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    jest.useRealTimers();
  });

  it('has no note until one is saved, then reflects it', async () => {
    const { repository } = createTestRepository();
    const { result } = await renderHook(() => useNote(QUOTE), {
      wrapper: providerFor(repository),
    });
    expect(result.current.note).toBeUndefined();

    await act(async () => {
      result.current.save('A thought');
    });

    expect(result.current.note?.text).toBe('A thought');
    expect(result.current.saveState).toBe('saving');
  });

  it('removes the note', async () => {
    const { repository } = createTestRepository();
    const { result } = await renderHook(() => useNote(QUOTE), {
      wrapper: providerFor(repository),
    });
    await act(async () => {
      result.current.save('A thought');
    });
    expect(result.current.note?.text).toBe('A thought');

    await act(async () => {
      await result.current.remove();
    });

    expect(result.current.note).toBeUndefined();
  });

  it('moves the save state on to saved once the write lands', async () => {
    const { repository } = createTestRepository();
    const { result } = await renderHook(() => useNote(QUOTE), {
      wrapper: providerFor(repository),
    });
    expect(result.current.saveState).toBe('idle');

    await act(async () => {
      result.current.save('A thought');
      await result.current.flush();
    });

    expect(result.current.saveState).toBe('saved');
  });

  it('keeps save, remove and flush stable across re-renders', async () => {
    const { repository } = createTestRepository();
    const { result, rerender } = await renderHook(() => useNote(QUOTE), {
      wrapper: providerFor(repository),
    });
    const first = {
      save: result.current.save,
      remove: result.current.remove,
      flush: result.current.flush,
    };

    await rerender(undefined);

    expect(result.current.save).toBe(first.save);
    expect(result.current.remove).toBe(first.remove);
    expect(result.current.flush).toBe(first.flush);
  });
});

describe('useStoredNote', () => {
  it('returns the stored note for a uuid and undefined for an unknown or missing uuid', async () => {
    const { repository } = createTestRepository();
    repository.saveNote(QUOTE, 'stored');
    await repository.flush();

    const known = await renderHook(() => useStoredNote(QUOTE.uuid), {
      wrapper: providerFor(repository),
    });
    const unknown = await renderHook(() => useStoredNote('9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33'), {
      wrapper: providerFor(repository),
    });
    const missing = await renderHook(() => useStoredNote(undefined), {
      wrapper: providerFor(repository),
    });

    expect(known.result.current?.text).toBe('stored');
    expect(unknown.result.current).toBeUndefined();
    expect(missing.result.current).toBeUndefined();
  });

  it('follows the note as it is added and removed after the first render', async () => {
    const { repository } = createTestRepository();
    const { result } = await renderHook(() => useStoredNote(QUOTE.uuid), {
      wrapper: providerFor(repository),
    });
    expect(result.current).toBeUndefined();

    await act(async () => {
      repository.saveNote(QUOTE, 'added later');
      await repository.flush();
    });
    expect(result.current?.text).toBe('added later');

    await act(async () => {
      await repository.removeNote(QUOTE.uuid);
    });
    expect(result.current).toBeUndefined();
  });
});

describe('useNotesList', () => {
  it('lists notes most recently edited first and updates when notes change', async () => {
    let clock = new Date('2026-10-11T09:00:00.000Z');
    const { repository } = createTestRepository({ now: () => clock });
    const other: QuoteRef = { ...QUOTE, uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33' };
    const { result } = await renderHook(() => useNotesList(), {
      wrapper: providerFor(repository),
    });
    expect(result.current).toEqual([]);

    await act(async () => {
      repository.saveNote(QUOTE, 'older');
      clock = new Date('2026-10-11T10:00:00.000Z');
      repository.saveNote(other, 'newer');
      await repository.flush();
    });

    expect(result.current.map((note) => note.text)).toEqual(['newer', 'older']);
  });
});

describe('useNotesRepository', () => {
  it('throws a clear error outside a NotesProvider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(renderHook(() => useNotesRepository())).rejects.toThrow('inside <NotesProvider>');

    jest.restoreAllMocks();
  });
});
