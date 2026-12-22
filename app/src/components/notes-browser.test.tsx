import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, Dimensions, StyleSheet } from 'react-native';

import { Manuscript } from '@/constants/manuscript';
import type { QuoteRef } from '@/lib/notes/notes-core';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { NotesBrowser } from './notes-browser';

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

function setWindowWidth(width: number) {
  const window = { width, height: 800, scale: 2, fontScale: 1 };
  jest.spyOn(Dimensions, 'get').mockReturnValue(window);
  return window;
}

async function setup(width: number) {
  setWindowWidth(width);
  const test = createTestRepository();
  await test.repository.load();
  await act(async () => {
    test.repository.saveNote(SOCRATES, 'Worth asking what I would stop doing.');
    test.repository.saveNote(BUDDHA, 'Peace is a practice.');
    await test.repository.flush();
  });
  const handlers = { onOpenNarrow: jest.fn(), onExport: jest.fn(), onImport: jest.fn() };
  await renderWithNotes(
    <NotesBrowser notes={test.repository.listNotes()} {...handlers} />,
    test.repository
  );
  return { ...test, ...handlers };
}

describe('NotesBrowser', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    // The debounced save completes asynchronously and notifies subscribed
    // components, so let it finish inside act().
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('on a narrow window', () => {
    it('shows only the list and hands a chosen note to the caller to open', async () => {
      const { onOpenNarrow } = await setup(500);

      await fireEvent.press(screen.getByText('Peace is a practice.'));

      expect(onOpenNarrow).toHaveBeenCalledWith(BUDDHA.uuid);
      expect(screen.queryByLabelText('Your note')).not.toBeOnTheScreen();
    });
  });

  describe('after the window widens', () => {
    it('opens a chosen note beside the list', async () => {
      await setup(500);
      const window = setWindowWidth(1200);
      await act(async () => {
        Dimensions.set({ window, screen: window });
      });

      await fireEvent.press(screen.getByText('Peace is a practice.'));

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue('Peace is a practice.');
    });
  });

  describe('on a wide window', () => {
    it('shows the list beside a prompt until a note is chosen', async () => {
      await setup(1200);

      expect(screen.getByText('Peace is a practice.')).toBeOnTheScreen();
      expect(screen.getByText('Choose a note to read or edit it.')).toBeOnTheScreen();
    });

    it('opens the chosen note in the editor beside the list, without leaving the screen', async () => {
      const { onOpenNarrow } = await setup(1200);

      await fireEvent.press(screen.getByText('Peace is a practice.'));

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue('Peace is a practice.');
      expect(onOpenNarrow).not.toHaveBeenCalled();
    });

    it('switching notes shows the other note, not the previous one', async () => {
      await setup(1200);
      await fireEvent.press(screen.getByText('Peace is a practice.'));

      await fireEvent.press(screen.getByText('Worth asking what I would stop doing.'));

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue(
        'Worth asking what I would stop doing.'
      );
    });

    it('does not carry half-typed text into the next note when the choice changes without a blur', async () => {
      const { repository } = await setup(1200);
      await fireEvent.press(screen.getByText('Peace is a practice.'));
      const input = screen.getByLabelText('Your note');
      await fireEvent(input, 'focus');
      await fireEvent.changeText(input, 'Half-typed thought');

      await fireEvent.press(screen.getByText('Worth asking what I would stop doing.'));

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue(
        'Worth asking what I would stop doing.'
      );
      // The half-typed text belongs to the note it was typed in, and the other
      // note is untouched.
      expect(repository.getNote(BUDDHA.uuid)?.text).toBe('Half-typed thought');
      expect(repository.getNote(SOCRATES.uuid)?.text).toBe('Worth asking what I would stop doing.');
    });

    it('goes back to the prompt after the open note is deleted', async () => {
      await setup(1200);
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await fireEvent.press(screen.getByText('Peace is a practice.'));

      await fireEvent.press(screen.getByRole('button', { name: 'Delete note' }));
      const buttons = alert.mock.calls[0][2] ?? [];
      await act(async () => {
        buttons.find((button) => button.text === 'Delete')?.onPress?.();
      });

      expect(screen.getByText('Choose a note to read or edit it.')).toBeOnTheScreen();
    });

    it('highlights the note that was chosen', async () => {
      await setup(1200);
      const border = (uuid: string) =>
        StyleSheet.flatten(screen.getByTestId(`note-row-${uuid}`).props.style).borderColor;

      await fireEvent.press(screen.getByText('Peace is a practice.'));

      expect(border(BUDDHA.uuid)).toBe(Manuscript.cardBorder);
      expect(border(SOCRATES.uuid)).toBe('transparent');
    });

    it('returns to the single list when the window narrows', async () => {
      await setup(1200);
      await fireEvent.press(screen.getByText('Peace is a practice.'));
      expect(screen.getByLabelText('Your note')).toBeOnTheScreen();

      const window = setWindowWidth(500);
      await act(async () => {
        Dimensions.set({ window, screen: window });
      });

      expect(screen.queryByLabelText('Your note')).not.toBeOnTheScreen();
      expect(screen.getByText('Peace is a practice.')).toBeOnTheScreen();
    });
  });
});
