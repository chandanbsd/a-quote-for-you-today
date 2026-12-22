import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH, WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import { Spacing } from '@/constants/theme';
import {
  FLOATING_WINDOW,
  IPAD_SCREEN,
  mockIPadWindow,
  resetIPadWindow,
} from '@/test-utils/ipad-window';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { StickyQuote } from './sticky-quote';

function paddingLeft(): number {
  return StyleSheet.flatten(screen.getByTestId('sticky-quote').props.style).paddingLeft;
}

function paddingTop(): number {
  return StyleSheet.flatten(screen.getByTestId('sticky-quote').props.style).paddingTop;
}

describe('StickyQuote', () => {
  afterEach(resetIPadWindow);

  it('shows the quote limited to three lines, with its author', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="A long quote" author="Socrates" />, repository);

    expect(screen.getByText('A long quote')).toHaveProp('numberOfLines', 3);
    expect(screen.getByText('— Socrates')).toBeOnTheScreen();
  });

  it('omits the author line when there is no author', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Anonymous words" author={null} />, repository);

    expect(screen.queryByText(/^—/)).not.toBeOnTheScreen();
  });

  it('leaves room for the back button only when asked', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Q" author={null} />, repository);
    const without = paddingLeft();
    await screen.unmount();

    await renderWithNotes(<StickyQuote text="Q" author={null} reserveBackButton />, repository);

    expect(paddingLeft()).toBeGreaterThan(without);
  });

  it('keeps its text in a centered, capped column while its background stays full width', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Q" author="A" />, repository);

    const column = StyleSheet.flatten(screen.getByTestId('sticky-quote-column').props.style);
    expect(column).toMatchObject({ maxWidth: CONTENT_COLUMN_MAX_WIDTH, alignSelf: 'center' });
    // The outer view is the one that carries the background and the padding.
    const outer = StyleSheet.flatten(screen.getByTestId('sticky-quote').props.style);
    expect(outer.maxWidth).toBeUndefined();
  });

  it('keeps the gap between the quote and its author that moved into the column', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Q" author="A" />, repository);

    const column = StyleSheet.flatten(screen.getByTestId('sticky-quote-column').props.style);
    expect(column.gap).toBe(Spacing.one);
  });

  it('starts just below the safe-area inset', async () => {
    mockIPadWindow(IPAD_SCREEN);
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Q" author={null} />, repository, { topInset: 32 });

    expect(paddingTop()).toBe(32 + Spacing.two);
  });

  it('starts below the window controls in a floating window', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    const { repository } = createTestRepository();

    await renderWithNotes(<StickyQuote text="Q" author={null} />, repository, { topInset: 10 });

    expect(paddingTop()).toBe(WINDOW_CONTROLS_CLEARANCE + Spacing.two);
  });
});
