import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import { Spacing } from '@/constants/theme';
import {
  FLOATING_WINDOW,
  IPAD_SCREEN,
  mockIPadWindow,
  resetIPadWindow,
} from '@/test-utils/ipad-window';

import { BackButton } from './back-button';

function renderBackButton(topInset: number, onPress = jest.fn()) {
  const metrics = {
    frame: { x: 0, y: 0, width: 834, height: 1210 },
    insets: { top: topInset, left: 0, right: 0, bottom: 20 },
  };
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <BackButton onPress={onPress} />
    </SafeAreaProvider>
  );
}

function distanceFromTop(): number {
  return StyleSheet.flatten(screen.getByRole('button', { name: 'Back' }).props.style).top;
}

describe('BackButton', () => {
  afterEach(resetIPadWindow);

  it('goes back when pressed', async () => {
    const onPress = jest.fn();
    await renderBackButton(47, onPress);

    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('sits just below the safe-area inset', async () => {
    mockIPadWindow(IPAD_SCREEN);

    await renderBackButton(32);

    expect(distanceFromTop()).toBe(32 + Spacing.two);
  });

  it('sits below the window controls in a floating window', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    await renderBackButton(10);

    expect(distanceFromTop()).toBe(WINDOW_CONTROLS_CLEARANCE + Spacing.two);
  });
});
