import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';
import type { TodayQuote } from '@/types/quote';
import type { RefreshStatus } from '@/types/refresh';

import { TodayView, type TodayViewProps } from './today-view';

const UUID = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';
const QUOTE = { id: 1, text: 'Know thyself.', author: 'Socrates', image_url: null };

// Any mix of the view's props, so a test can say only what it cares about. (The
// view's own props are a union, and a spread of a union does not narrow.)
type Overrides = {
  status?: TodayViewProps['status'];
  quote?: TodayQuote | null;
  refreshStatus?: RefreshStatus;
  retry?: () => void;
  refresh?: () => void;
};

function props(overrides: Overrides = {}): TodayViewProps {
  return {
    status: 'success',
    quote: QUOTE,
    refreshStatus: 'idle',
    retry: jest.fn(),
    refresh: jest.fn(),
    ...overrides,
  } as TodayViewProps;
}

async function measure() {
  await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
  });
}

describe('TodayView', () => {
  it('shows a spinner while the quote loads', async () => {
    await render(<TodayView {...props({ status: 'loading', quote: null })} />);

    // The spinner has no label or test id to find it by, so look for it in the rendered tree.
    expect(JSON.stringify(screen.toJSON())).toContain('"type":"ActivityIndicator"');
    expect(screen.queryByText('Try again.')).not.toBeOnTheScreen();
  });

  it('says so and offers a retry when the quote could not be loaded', async () => {
    const retry = jest.fn();
    await render(<TodayView {...props({ status: 'error', quote: null, retry })} />);

    expect(screen.getByText("The day's wisdom is taking a moment to arrive.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Try again.'));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows the quote and its author', async () => {
    await render(<TodayView {...props()} />);

    expect(screen.getByText('Know thyself.')).toBeOnTheScreen();
    expect(screen.getByText('— Socrates')).toBeOnTheScreen();
    expect(screen.queryByText('Try again.')).not.toBeOnTheScreen();
  });

  it('shows the notes area when the quote has a uuid', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<TodayView {...props({ quote: { ...QUOTE, uuid: UUID } })} />, repository);
    await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
    });

    expect(screen.getByRole('button', { name: 'Write a note' })).toBeOnTheScreen();
  });

  it('shows the picture of a quote that has one', async () => {
    await render(<TodayView {...props({ quote: { ...QUOTE, image_url: '/api/v1/quote/1/image' } })} />);

    expect(screen.getByTestId('quote-text-block')).toBeOnTheScreen();
  });

  describe('refreshing a quote that has a notes area', () => {
    const WITH_UUID = { ...QUOTE, uuid: UUID };
    const NOTICE = "Couldn't refresh. Try again.";

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(async () => {
      // A note's debounced save completes asynchronously, so let it finish inside act().
      await act(async () => {
        await jest.runOnlyPendingTimersAsync();
      });
      jest.useRealTimers();
    });

    async function show(overrides: Overrides = {}) {
      const { repository } = createTestRepository();
      const rendered = await renderWithNotes(<TodayView {...props({ quote: WITH_UUID, ...overrides })} />, repository);
      await measure();
      return rendered;
    }

    it('refreshes when the reader pulls down', async () => {
      const refresh = jest.fn();
      await show({ refresh });

      await act(async () => screen.getByTestId('quote-scroll').props.refreshControl.props.onRefresh());

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('shows the spinner while it refreshes', async () => {
      await show({ refreshStatus: 'refreshing' });
      expect(screen.getByTestId('quote-scroll').props.refreshControl.props.refreshing).toBe(true);
    });

    it('shows no spinner and no notice when nothing is happening', async () => {
      await show();

      expect(screen.getByTestId('quote-scroll').props.refreshControl.props.refreshing).toBe(false);
      expect(screen.queryByText(NOTICE)).not.toBeOnTheScreen();
    });

    it('says so, over the quote it kept, when a refresh failed', async () => {
      await show({ refreshStatus: 'failed' });

      expect(screen.getByText(NOTICE)).toBeOnTheScreen();
      expect(screen.getAllByText(QUOTE.text).length).toBeGreaterThanOrEqual(1);
    });

    it('shows no notice while a refresh is under way, even after a failed one', async () => {
      await show({ refreshStatus: 'refreshing' });

      expect(screen.queryByText(NOTICE)).not.toBeOnTheScreen();
    });

    it('refreshes again from the notice', async () => {
      const refresh = jest.fn();
      await show({ refreshStatus: 'failed', refresh });

      await fireEvent.press(screen.getByRole('button', { name: NOTICE }));

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("starts a new day's quote at the top with its own note, not where the last one was left", async () => {
      const { rerender } = await show();
      const input = screen.getByLabelText('Your note');
      await fireEvent(input, 'focus');
      await fireEvent.changeText(input, 'Half-typed thought');
      const tomorrow = {
        id: 2,
        uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33',
        text: 'This too shall pass.',
        author: null,
        image_url: null,
      };

      await rerender(<TodayView {...props({ quote: tomorrow })} />);
      await measure();

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue('');
      expect(screen.getAllByText(tomorrow.text).length).toBeGreaterThanOrEqual(1);
    });

    it('keeps the screen as it is when a refresh brings the same quote back, even edited', async () => {
      const { rerender } = await show();
      const input = screen.getByLabelText('Your note');
      await fireEvent(input, 'focus');
      await fireEvent.changeText(input, 'Half-typed thought');

      // A new object each time, as every response is, with the same id; here its text was corrected.
      await rerender(<TodayView {...props({ quote: { ...WITH_UUID, text: 'Know thyself, truly.' } })} />);

      expect(screen.getByLabelText('Your note')).toHaveDisplayValue('Half-typed thought');
    });
  });

  // The web draws nothing for a pull to refresh, so a button does the job there, and
  // shows a failure itself because the tab bar already takes the top centre.
  describe('on the web', () => {
    const FAILED = "Couldn't refresh. Try again.";

    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'web');
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('has a refresh button, which refreshes', async () => {
      const refresh = jest.fn();
      await render(<TodayView {...props({ refresh })} />);

      await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('shows the button busy while it refreshes', async () => {
      await render(<TodayView {...props({ refreshStatus: 'refreshing' })} />);

      expect(screen.getByRole('button', { name: 'Refresh' })).toBeBusy();
    });

    it('shows a failure on the button, once, and refreshes again from it', async () => {
      const refresh = jest.fn();
      await render(<TodayView {...props({ refreshStatus: 'failed', refresh })} />);

      await fireEvent.press(screen.getByRole('button', { name: FAILED }));

      expect(screen.getAllByRole('button', { name: FAILED })).toHaveLength(1);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('has no button on the loading and error screens, which have their own way back', async () => {
      const { rerender } = await render(<TodayView {...props({ status: 'loading', quote: null })} />);
      expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();

      await rerender(<TodayView {...props({ status: 'error', quote: null })} />);
      expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();
    });
  });

  it('has no refresh button where the screen can be pulled down instead', async () => {
    await render(<TodayView {...props()} />);

    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();
  });
});
