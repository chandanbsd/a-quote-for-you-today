import { act, fireEvent, screen } from '@testing-library/react-native';
import { ScrollView, StyleSheet } from 'react-native';

import type { QuoteRef } from '@/lib/notes/notes-core';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { QuoteWithNotes } from './quote-with-notes';

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

async function renderMeasured(repository: Parameters<typeof renderWithNotes>[1]) {
  await renderWithNotes(<QuoteWithNotes quote={QUOTE} imageUrl={null} />, repository);
  await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
  });
}

describe('QuoteWithNotes', () => {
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
  });

  it('renders nothing until the container has been measured', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<QuoteWithNotes quote={QUOTE} imageUrl={null} />, repository);

    expect(screen.queryByText(QUOTE.text)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Write a note' })).not.toBeOnTheScreen();
  });

  it('shows the quote, the feather button and an empty notepad once measured', async () => {
    const { repository } = createTestRepository();
    await renderMeasured(repository);

    expect(screen.getAllByText(QUOTE.text).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Write a note' })).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Write your thoughts…')).toBeOnTheScreen();
    expect(screen.queryByTestId('note-dot')).not.toBeOnTheScreen();
  });

  it('repeats the quote as the sticky header of the notes area', async () => {
    const { repository } = createTestRepository();
    await renderMeasured(repository);

    // One copy in the hero, one in the sticky header.
    expect(screen.getAllByText(QUOTE.text)).toHaveLength(2);
    expect(screen.getByTestId('sticky-quote')).toBeOnTheScreen();
  });

  // The scroll can only bring the sticky quote to the top if the content below
  // it is at least as tall as what is left of the viewport.
  it('makes the notes area fill the viewport below the sticky quote', async () => {
    const { repository } = createTestRepository();
    await renderMeasured(repository);

    await fireEvent(screen.getByTestId('sticky-quote'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 800, width: 390, height: 120 } },
    });

    const { minHeight } = StyleSheet.flatten(screen.getByTestId('notes-panel').props.style);
    expect(minHeight).toBe(800 - 120);
  });

  it('shows the dot on the feather when the quote already has a note', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    await act(async () => {
      repository.saveNote(QUOTE, 'an earlier thought');
    });

    await renderMeasured(repository);

    expect(screen.getByTestId('note-dot')).toBeOnTheScreen();
  });

  // Rotating the device (or resizing an iPad window) changes the page height,
  // but a scroll view keeps its offset in points. Without help, a page that
  // grows is left short of the notes area with the tail of the hero showing.
  describe('pull to refresh', () => {
    async function renderRefreshable(
      props: { refreshing?: boolean; onRefresh?: () => void },
      options: { topInset?: number } = {}
    ) {
      const { repository } = createTestRepository();
      await renderWithNotes(<QuoteWithNotes quote={QUOTE} imageUrl={null} {...props} />, repository, options);
      await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
      });
      return screen.getByTestId('quote-scroll').props.refreshControl;
    }

    it('has no pull to refresh unless it is given something to refresh with', async () => {
      const refreshControl = await renderRefreshable({});

      expect(refreshControl).toBeUndefined();
    });

    it('calls back when the reader pulls down', async () => {
      const onRefresh = jest.fn();
      const refreshControl = await renderRefreshable({ onRefresh });

      await act(async () => refreshControl.props.onRefresh());

      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it('shows the spinner while the parent is refreshing', async () => {
      const refreshControl = await renderRefreshable({ onRefresh: jest.fn(), refreshing: true });

      expect(refreshControl.props.refreshing).toBe(true);
    });

    it('does not show the spinner when the parent is not refreshing', async () => {
      const refreshControl = await renderRefreshable({ onRefresh: jest.fn() });

      expect(refreshControl.props.refreshing).toBe(false);
    });

    it('starts the spinner below the status bar, where the quote begins under it', async () => {
      const refreshControl = await renderRefreshable({ onRefresh: jest.fn() }, { topInset: 59 });

      expect(refreshControl.props.offset).toBe(59);
    });
  });

  describe('when the page height changes', () => {
    // The jest ScrollView mock shares one scrollTo spy across all instances.
    const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;

    const resizePage = (height: number) =>
      fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
      });

    const settleScrollAt = (y: number) =>
      fireEvent(screen.getByTestId('quote-scroll'), 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { y } },
      });

    beforeEach(() => {
      scrollTo.mockClear();
    });

    it('keeps the view on the notes area when the page grows', async () => {
      const { repository } = createTestRepository();
      await renderMeasured(repository); // page 800 tall, so the notes area starts at 800
      await settleScrollAt(800);
      scrollTo.mockClear();

      await resizePage(1100);

      expect(scrollTo).toHaveBeenCalledWith({ y: 1100, animated: false });
    });

    it('keeps the view on the notes area when the page shrinks', async () => {
      const { repository } = createTestRepository();
      await renderMeasured(repository);
      await settleScrollAt(800);
      scrollTo.mockClear();

      await resizePage(600);

      expect(scrollTo).toHaveBeenCalledWith({ y: 600, animated: false });
    });

    it('does not move a view that is on the hero', async () => {
      const { repository } = createTestRepository();
      await renderMeasured(repository);
      await settleScrollAt(0);
      scrollTo.mockClear();

      await resizePage(1100);

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('does not move the view when the user scrolls without the page changing', async () => {
      const { repository } = createTestRepository();
      await renderMeasured(repository);
      scrollTo.mockClear();

      await settleScrollAt(800);

      expect(scrollTo).not.toHaveBeenCalled();
    });
  });
});
