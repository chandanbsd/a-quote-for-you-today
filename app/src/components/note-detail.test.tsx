import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, Platform, StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';
import type { QuoteRef } from '@/lib/notes/notes-core';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { NoteDetail } from './note-detail';

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

async function setup(uuid: string | undefined = QUOTE.uuid) {
  const test = createTestRepository();
  await test.repository.load();
  await act(async () => {
    test.repository.saveNote(QUOTE, 'A thought worth keeping');
    await test.repository.flush();
  });
  const onClose = jest.fn();
  await renderWithNotes(<NoteDetail uuid={uuid} onClose={onClose} />, test.repository);
  return { ...test, onClose };
}

describe('NoteDetail', () => {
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

  it('shows the stored note under its quote', async () => {
    await setup();

    expect(screen.getByText(QUOTE.text)).toBeOnTheScreen();
    expect(screen.getByLabelText('Your note')).toHaveDisplayValue('A thought worth keeping');
  });

  it('keeps the editor open when the text is cleared, so the note can be rewritten', async () => {
    const { repository, onClose } = await setup();

    await fireEvent.changeText(screen.getByLabelText('Your note'), '');
    await act(async () => {
      await repository.flush();
    });

    expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Your note')).toBeOnTheScreen();
    expect(screen.getByText(QUOTE.text)).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Your note'), 'Rewritten from scratch');
    await act(async () => {
      await repository.flush();
    });

    expect(repository.getNote(QUOTE.uuid)?.text).toBe('Rewritten from scratch');
  });

  it('closes after the user confirms Delete note', async () => {
    const { repository, onClose } = await setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete note' }));
    expect(onClose).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] ?? [];
    await act(async () => {
      buttons.find((button) => button.text === 'Delete')?.onPress?.();
    });

    expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('on web', () => {
    const marked = window as unknown as Record<string, unknown>;

    afterEach(() => {
      delete marked.__TAURI_INTERNALS__;
    });

    it('says the note is not here in a plain browser, which has nowhere to keep notes', async () => {
      jest.replaceProperty(Platform, 'OS', 'web');

      await setup();

      expect(screen.getByText("This note isn't here any more.")).toBeOnTheScreen();
      expect(screen.queryByLabelText('Your note')).not.toBeOnTheScreen();
    });

    it('shows the editor inside the desktop shell, which reports itself as web', async () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      marked.__TAURI_INTERNALS__ = {};

      await setup();

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue('A thought worth keeping');
    });
  });

  it('offers a way back when the note does not exist', async () => {
    const { onClose } = await setup('9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33');

    expect(screen.getByText("This note isn't here any more.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Back to notes.'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('has no back button when it is a pane next to a list', async () => {
    const test = createTestRepository();
    await test.repository.load();
    await act(async () => {
      test.repository.saveNote(QUOTE, 'A thought worth keeping');
      await test.repository.flush();
    });

    await renderWithNotes(
      <NoteDetail uuid={QUOTE.uuid} onClose={jest.fn()} embedded />,
      test.repository
    );

    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Your note')).toBeOnTheScreen();
    // No back button, so the sticky quote reserves no room for one either.
    const sticky = StyleSheet.flatten(screen.getByTestId('sticky-quote').props.style);
    expect(sticky.paddingLeft).toBe(Spacing.four);
  });
});
