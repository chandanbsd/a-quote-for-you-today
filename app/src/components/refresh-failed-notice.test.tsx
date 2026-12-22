import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { RefreshFailedNotice } from './refresh-failed-notice';

async function renderNotice(onRetry = jest.fn()) {
  const { repository } = createTestRepository();
  await renderWithNotes(<RefreshFailedNotice onRetry={onRetry} />, repository);
  return onRetry;
}

describe('RefreshFailedNotice', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('says the refresh failed, as a button that tries again', async () => {
    await renderNotice();

    expect(screen.getByRole('button', { name: "Couldn't refresh. Try again." })).toBeOnTheScreen();
  });

  it('tries again when it is pressed', async () => {
    const onRetry = await renderNotice();

    await fireEvent.press(screen.getByRole('button', { name: "Couldn't refresh. Try again." }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('stays long enough to read, then goes away on its own', async () => {
    await renderNotice();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.getByText("Couldn't refresh. Try again.")).toBeOnTheScreen();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(2_000);
    });
    expect(screen.queryByText("Couldn't refresh. Try again.")).not.toBeOnTheScreen();
  });

  it('does not leave its timer running when it is removed first', async () => {
    // Rendering and removing anything leaves a few timers of Testing Library's own,
    // so compare with a component that sets none.
    const left = async (ui: ReactElement) => {
      jest.clearAllTimers();
      const { unmount } = await render(ui);
      await unmount();
      return jest.getTimerCount();
    };

    expect(await left(<RefreshFailedNotice onRetry={jest.fn()} />)).toBe(await left(<View />));
  });

  it('sits below the status bar', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<RefreshFailedNotice onRetry={jest.fn()} />, repository, { topInset: 59 });

    const slot = StyleSheet.flatten(screen.getByTestId('refresh-failed-notice').props.style);

    expect(slot.top).toBeGreaterThanOrEqual(59);
  });
});
