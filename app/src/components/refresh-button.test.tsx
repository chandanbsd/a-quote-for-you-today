import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import type { RefreshStatus } from '@/types/refresh';

import { RefreshButton } from './refresh-button';

function renderButton(status: RefreshStatus, onRefresh = jest.fn(), topInset = 0) {
  const metrics = {
    frame: { x: 0, y: 0, width: 834, height: 1210 },
    insets: { top: topInset, left: 0, right: 0, bottom: 0 },
  };
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <RefreshButton status={status} onRefresh={onRefresh} />
    </SafeAreaProvider>
  );
}

const FAILED = "Couldn't refresh. Try again.";

describe('RefreshButton', () => {
  it('is a button labelled Refresh when nothing is happening', async () => {
    await renderButton('idle');

    expect(screen.getByRole('button', { name: 'Refresh' })).toBeOnTheScreen();
  });

  it('refreshes when it is pressed', async () => {
    const onRefresh = jest.fn();
    await renderButton('idle', onRefresh);

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('says it is busy and cannot be pressed again while it refreshes', async () => {
    const onRefresh = jest.fn();
    await renderButton('refreshing', onRefresh);
    const button = screen.getByRole('button', { name: 'Refresh' });

    await fireEvent.press(button);

    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('shows a spinner in place of the arrow while it refreshes', async () => {
    await renderButton('refreshing');

    expect(JSON.stringify(screen.toJSON())).toContain('"type":"ActivityIndicator"');
  });

  it('shows no spinner when it is not refreshing', async () => {
    await renderButton('idle');

    expect(JSON.stringify(screen.toJSON())).not.toContain('"type":"ActivityIndicator"');
  });

  it('says a refresh failed, and refreshes again when it is pressed', async () => {
    const onRefresh = jest.fn();
    await renderButton('failed', onRefresh);

    await fireEvent.press(screen.getByRole('button', { name: FAILED }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();
  });

  it('sits at the top right, below the safe-area inset', async () => {
    await renderButton('idle', jest.fn(), 24);

    const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Refresh' }).props.style);

    expect(style.top).toBe(24 + Spacing.two);
    expect(style.right).toBe(Spacing.three);
  });
});
