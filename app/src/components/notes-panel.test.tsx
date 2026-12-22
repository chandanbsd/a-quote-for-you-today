import { ask } from '@tauri-apps/plugin-dialog';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, AppState, Keyboard, StyleSheet } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';
import { Spacing } from '@/constants/theme';
import type { QuoteRef } from '@/lib/notes/notes-core';
import { NOTES_FILE, NOTES_TMP } from '@/lib/notes/notes-file-store';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { NotesPanel } from './notes-panel';

jest.mock('@tauri-apps/plugin-dialog', () => ({ ask: jest.fn(), message: jest.fn() }));

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

function storedText(files: Map<string, string>): string | undefined {
  const raw = files.get(NOTES_FILE);
  return raw === undefined ? undefined : JSON.parse(raw).notes[0]?.text;
}

async function setup(initialFiles: Record<string, string> = {}) {
  const test = createTestRepository({ initialFiles });
  await test.repository.load();
  await renderWithNotes(<NotesPanel quote={QUOTE} minHeight={300} />, test.repository);
  return test;
}

describe('NotesPanel', () => {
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

  it('shows the placeholder and neither Save nor Delete for a quote without a note', async () => {
    await setup();

    expect(screen.getByPlaceholderText('Write your thoughts…')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Delete note' })).not.toBeOnTheScreen();
  });

  it('shows a stored note as already saved', async () => {
    const first = await setup();
    await act(async () => {
      first.repository.saveNote(QUOTE, 'earlier thought');
      await first.repository.flush();
    });
    await screen.unmount();

    const second = createTestRepository({ initialFiles: Object.fromEntries(first.ops.files) });
    await second.repository.load();
    await renderWithNotes(<NotesPanel quote={QUOTE} minHeight={300} />, second.repository);

    expect(screen.getByLabelText('Your note')).toHaveDisplayValue('earlier thought');
    expect(screen.getByText('Saved ✓')).toBeOnTheScreen();
  });

  it('saves what you type after a pause, showing Saving… and then Saved ✓', async () => {
    const { ops } = await setup();

    await fireEvent.changeText(screen.getByLabelText('Your note'), 'A thought');
    expect(screen.getByText('Saving…')).toBeOnTheScreen();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(600);
    });

    expect(await screen.findByText('Saved ✓')).toBeOnTheScreen();
    expect(storedText(ops.files)).toBe('A thought');
  });

  it('offers Save only while the field is focused; Save writes immediately and closes the keyboard', async () => {
    const { ops } = await setup();
    const input = screen.getByLabelText('Your note');
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await fireEvent.changeText(input, 'quick');
    await fireEvent(input, 'focus');

    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved ✓')).toBeOnTheScreen();
    expect(storedText(ops.files)).toBe('quick');
    expect(dismiss).toHaveBeenCalled();

    await fireEvent(input, 'blur');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeOnTheScreen();
  });

  it('asks before deleting and removes the note when confirmed', async () => {
    const { repository } = await setup();
    await act(async () => {
      repository.saveNote(QUOTE, 'existing');
      await repository.flush();
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    await fireEvent.press(await screen.findByRole('button', { name: 'Delete note' }));

    expect(alert).toHaveBeenCalledWith('Delete this note?', "This can't be undone.", expect.any(Array));
    const buttons = alert.mock.calls[0][2] ?? [];
    await act(async () => {
      buttons.find((button) => button.text === 'Delete')?.onPress?.();
    });

    expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    expect(screen.getByLabelText('Your note')).toHaveDisplayValue('');
  });

  describe('in the desktop shell', () => {
    const marked = window as unknown as Record<string, unknown>;
    const askMock = jest.mocked(ask);

    beforeEach(() => {
      marked.__TAURI_INTERNALS__ = {};
      askMock.mockReset();
    });

    afterEach(() => {
      delete marked.__TAURI_INTERNALS__;
    });

    // React Native's Alert does nothing on web, which is what the desktop window
    // reports itself as, so the confirmation has to come from the system dialog.
    async function pressDelete() {
      const test = await setup();
      await act(async () => {
        test.repository.saveNote(QUOTE, 'existing');
        await test.repository.flush();
      });
      await fireEvent.press(await screen.findByRole('button', { name: 'Delete note' }));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      return test;
    }

    it('asks with the system dialog and deletes the note when it is confirmed', async () => {
      askMock.mockResolvedValue(true);

      const { repository } = await pressDelete();

      expect(askMock).toHaveBeenCalledWith(
        "This can't be undone.",
        expect.objectContaining({ title: 'Delete this note?', okLabel: 'Delete', cancelLabel: 'Cancel' })
      );
      expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    });

    it('keeps the note when the dialog is declined', async () => {
      askMock.mockResolvedValue(false);

      const { repository } = await pressDelete();

      expect(repository.getNote(QUOTE.uuid)?.text).toBe('existing');
    });

    it('keeps the note when the dialog cannot be shown', async () => {
      askMock.mockRejectedValue(new Error('dialog:allow-ask not granted'));

      const { repository } = await pressDelete();

      expect(repository.getNote(QUOTE.uuid)?.text).toBe('existing');
    });
  });

  describe('when the user leaves inside the debounce window', () => {
    it('flushes the last keystrokes when the panel unmounts', async () => {
      const { ops } = await setup();
      await fireEvent.changeText(screen.getByLabelText('Your note'), 'typed just before leaving');

      await screen.unmount();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(storedText(ops.files)).toBe('typed just before leaving');
    });

    it('flushes when the field loses focus', async () => {
      const { ops } = await setup();
      const input = screen.getByLabelText('Your note');
      await fireEvent.changeText(input, 'typed then tapped away');

      await fireEvent(input, 'blur');
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(storedText(ops.files)).toBe('typed then tapped away');
    });

    it('flushes when the app goes to the background', async () => {
      // RN's jest setup already mocks AppState, so spyOn returns that same mock
      // with the call history of earlier tests. Clear it so the only
      // subscription left is the one this render makes.
      const addListener = jest.spyOn(AppState, 'addEventListener');
      addListener.mockClear();
      const { ops } = await setup();
      await fireEvent.changeText(screen.getByLabelText('Your note'), 'about to background');

      const subscription = addListener.mock.calls.find(([event]) => event === 'change');
      const handler = subscription?.[1] as (state: string) => void;
      await act(async () => {
        handler('background');
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(storedText(ops.files)).toBe('about to background');
    });
  });

  it('shows a retryable error when a write fails, and recovers on retry', async () => {
    const { ops } = await setup();
    ops.failNext('write', NOTES_TMP);

    await fireEvent.changeText(screen.getByLabelText('Your note'), 'unlucky');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(600);
    });
    expect(await screen.findByText("Couldn't save · Retry")).toBeOnTheScreen();

    await fireEvent.press(screen.getByText("Couldn't save · Retry"));

    expect(await screen.findByText('Saved ✓')).toBeOnTheScreen();
    expect(storedText(ops.files)).toBe('unlucky');
  });

  it('keeps the status row and the notepad in a centered, capped column', async () => {
    await setup();

    const column = StyleSheet.flatten(screen.getByTestId('notes-panel-column').props.style);

    expect(column).toMatchObject({ maxWidth: CONTENT_COLUMN_MAX_WIDTH, alignSelf: 'center' });
  });

  it('keeps the spacing and the growth that moved into the column, so the whole notepad area stays tappable', async () => {
    await setup();

    const column = StyleSheet.flatten(screen.getByTestId('notes-panel-column').props.style);

    // flex: 1 lets the input fill the panel's minimum height; the gap is the
    // space between the status row and the input.
    expect(column).toMatchObject({ flex: 1, gap: Spacing.three });
  });
});
