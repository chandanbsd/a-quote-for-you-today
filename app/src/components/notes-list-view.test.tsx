import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH, WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import { Manuscript } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import type { Note } from '@/lib/notes/notes-core';
import {
  FLOATING_WINDOW,
  IPAD_SCREEN,
  mockIPadWindow,
  resetIPadWindow,
} from '@/test-utils/ipad-window';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { NotesListView } from './notes-list-view';

const SOCRATES_UUID = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';
const PEACE_UUID = '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33';

const NOTES: Note[] = [
  {
    quoteUuid: SOCRATES_UUID,
    text: 'Worth asking what I would stop doing.',
    createdAt: '2026-10-11T09:12:00.000Z',
    updatedAt: '2026-10-11T10:00:00.000Z',
    quote: {
      text: 'The unexamined life is not worth living.',
      author: 'Socrates',
      publishedOn: '2026-09-05',
    },
  },
  {
    quoteUuid: PEACE_UUID,
    text: 'Peace is a practice.',
    createdAt: '2026-10-10T09:12:00.000Z',
    updatedAt: '2026-10-10T10:00:00.000Z',
    quote: { text: 'Peace comes from within.', author: null, publishedOn: null },
  },
];

function handlers() {
  return { onOpen: jest.fn(), onExport: jest.fn(), onImport: jest.fn() };
}

describe('NotesListView', () => {
  it('explains that notes stay on the device when there are none, and disables Export', async () => {
    await render(<NotesListView notes={[]} {...handlers()} />);

    expect(screen.getByText('No notes yet')).toBeOnTheScreen();
    expect(
      screen.getByText('Your notes stay on this device. Export a backup now and then.')
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled();
  });

  it('lists each note with its quote, author and a preview, in the order given', async () => {
    await render(<NotesListView notes={NOTES} {...handlers()} />);

    expect(
      screen.getAllByText(/^(Worth asking what I would stop doing\.|Peace is a practice\.)$/)
        .map((node) => node.props.children)
    ).toEqual(['Worth asking what I would stop doing.', 'Peace is a practice.']);
    expect(screen.getByText('The unexamined life is not worth living.')).toBeOnTheScreen();
    expect(screen.getByText('— Socrates')).toBeOnTheScreen();
    expect(screen.queryByText('No notes yet')).not.toBeOnTheScreen();
  });

  it('opens the note that was pressed', async () => {
    const props = handlers();
    await render(<NotesListView notes={NOTES} {...props} />);

    await fireEvent.press(screen.getByText('Peace is a practice.'));

    expect(props.onOpen).toHaveBeenCalledWith(PEACE_UUID);
  });

  it('enables Export when there are notes, and reports Export and Import presses', async () => {
    const props = handlers();
    await render(<NotesListView notes={NOTES} {...props} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Export' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Import' }));

    expect(props.onExport).toHaveBeenCalledTimes(1);
    expect(props.onImport).toHaveBeenCalledTimes(1);
  });

  it('keeps its header and list in a centered, capped column', async () => {
    await render(<NotesListView notes={NOTES} {...handlers()} />);

    const style = StyleSheet.flatten(screen.getByTestId('notes-column').props.style);

    // flex: 1 keeps the column filling the screen below the header, as it did
    // before it was wrapped.
    expect(style).toMatchObject({
      maxWidth: CONTENT_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
      flex: 1,
    });
  });

  it('keeps each row the size it was before it had a border', async () => {
    await render(<NotesListView notes={NOTES} {...handlers()} />);

    const row = StyleSheet.flatten(screen.getByTestId(`note-row-${PEACE_UUID}`).props.style);

    // The border takes one point of the old padding, so rows do not grow.
    expect(row.padding + row.borderWidth).toBe(Spacing.three);
  });

  it('highlights the selected row, and moves the highlight when the selection changes', async () => {
    const view = await render(
      <NotesListView notes={NOTES} selectedUuid={SOCRATES_UUID} {...handlers()} />
    );
    const border = (uuid: string) =>
      StyleSheet.flatten(screen.getByTestId(`note-row-${uuid}`).props.style).borderColor;

    expect(border(SOCRATES_UUID)).toBe(Manuscript.cardBorder);
    expect(border(PEACE_UUID)).toBe('transparent');

    await view.rerender(
      <NotesListView notes={NOTES} selectedUuid={PEACE_UUID} {...handlers()} />
    );

    expect(border(SOCRATES_UUID)).toBe('transparent');
    expect(border(PEACE_UUID)).toBe(Manuscript.cardBorder);
  });
});

describe('NotesListView header and the window controls', () => {
  afterEach(resetIPadWindow);

  // The header sits inside a SafeAreaView that pads the safe-area inset itself,
  // so only what the window controls add on top of it shows up here.
  function headerTop(): number {
    return StyleSheet.flatten(screen.getByTestId('notes-header').props.style).paddingTop;
  }

  it('pushes the header below the window controls in a floating iPad window', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    const { repository } = createTestRepository();

    await renderWithNotes(<NotesListView notes={NOTES} {...handlers()} />, repository, {
      topInset: 10,
    });

    expect(headerTop()).toBe(Spacing.three + (WINDOW_CONTROLS_CLEARANCE - 10));
  });

  it('adds nothing when the safe area already clears the controls', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    const { repository } = createTestRepository();

    await renderWithNotes(<NotesListView notes={NOTES} {...handlers()} />, repository, {
      topInset: 96,
    });

    expect(headerTop()).toBe(Spacing.three);
  });

  it('leaves the header alone when the window fills the screen', async () => {
    mockIPadWindow(IPAD_SCREEN);
    const { repository } = createTestRepository();

    await renderWithNotes(<NotesListView notes={NOTES} {...handlers()} />, repository, {
      topInset: 96,
    });

    expect(headerTop()).toBe(Spacing.three);
  });

  it('leaves the header alone on a phone', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<NotesListView notes={NOTES} {...handlers()} />, repository, {
      topInset: 59,
    });

    expect(headerTop()).toBe(Spacing.three);
  });
});
