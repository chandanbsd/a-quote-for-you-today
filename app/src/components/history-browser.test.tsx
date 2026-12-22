import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, FlatList, Platform, StyleSheet } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH, WINDOW_CONTROLS_CLEARANCE } from '@/constants/layout';
import { Manuscript } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import {
  FLOATING_WINDOW,
  IPAD_SCREEN,
  mockIPadWindow,
  resetIPadWindow,
} from '@/test-utils/ipad-window';
import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';
import type { HistoryItem } from '@/types/quote';

import { HistoryBrowser, type HistoryBrowserProps } from './history-browser';

const NEWEST: HistoryItem = {
  id: 2,
  uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33',
  text: 'Peace comes from within.',
  author: 'Buddha',
  image_url: null,
  published_on: '2026-09-05',
};

const OLDEST: HistoryItem = {
  id: 1,
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  image_url: null,
  published_on: '2026-09-04',
};

function props(overrides: Partial<HistoryBrowserProps> = {}): HistoryBrowserProps {
  return {
    status: 'success',
    items: [NEWEST, OLDEST],
    isLoadingMore: false,
    loadMoreError: false,
    refreshStatus: 'idle',
    loadMore: jest.fn(),
    retry: jest.fn(),
    refresh: jest.fn(),
    onOpen: jest.fn(),
    ...overrides,
  };
}

describe('HistoryBrowser', () => {
  it('lists the quotes oldest first, so the newest sits at the bottom', async () => {
    await render(<HistoryBrowser {...props()} />);

    const authors = screen.getAllByText(/^— /).map((node) => node.props.children.join(''));

    expect(authors).toEqual(['— Socrates', '— Buddha']);
  });

  it('opens a quote when its card is pressed', async () => {
    const onOpen = jest.fn();
    await render(<HistoryBrowser {...props({ onOpen })} />);

    await fireEvent.press(screen.getByText(OLDEST.text));

    expect(onOpen).toHaveBeenCalledWith(OLDEST);
  });

  it('explains an empty history', async () => {
    await render(<HistoryBrowser {...props({ items: [] })} />);

    expect(screen.getByText('Your history will gather here.')).toBeOnTheScreen();
  });

  it('offers a retry when the history could not be loaded', async () => {
    const retry = jest.fn();
    await render(<HistoryBrowser {...props({ status: 'error', items: [], retry })} />);

    await fireEvent.press(screen.getByText('Try again.'));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when older quotes could not be loaded', async () => {
    const loadMore = jest.fn();
    await render(<HistoryBrowser {...props({ loadMoreError: true, loadMore })} />);

    await fireEvent.press(screen.getByText("Couldn't load older quotes. Tap to retry."));

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it('keeps the cards in a column no wider than the content cap', async () => {
    await render(<HistoryBrowser {...props()} />);

    // The list's content container has no test id of its own, so read the style the
    // list was given for it. (Not the whole rendered tree as text: the list now holds a
    // React element, its refresh control, which cannot be turned into JSON.)
    const content = screen.getByTestId('history-list').props.contentContainerStyle;

    expect(StyleSheet.flatten(content).maxWidth).toBe(CONTENT_COLUMN_MAX_WIDTH);
  });
});

function setWindowWidth(width: number) {
  const window = { width, height: 800, scale: 2, fontScale: 1 };
  jest.spyOn(Dimensions, 'get').mockReturnValue(window);
  return window;
}

// The list opens at its newest quote, and pictures that finish loading afterwards
// make it taller. Layout and scroll events are sent by hand, as the platform would.
describe('HistoryBrowser staying at the newest quote', () => {
  const VIEWPORT = 600;

  function scrolledTo(offset: number, contentHeight: number) {
    return {
      nativeEvent: {
        contentOffset: { x: 0, y: offset },
        contentSize: { width: 400, height: contentHeight },
        layoutMeasurement: { width: 400, height: VIEWPORT },
      },
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('scrolls to the newest quote when the list first lays out', async () => {
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    await render(<HistoryBrowser {...props()} />);

    await fireEvent(screen.getByTestId('history-list'), 'contentSizeChange', 400, 1200);

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
  });

  it('stays at the newest quote while the list grows around the reader', async () => {
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    await render(<HistoryBrowser {...props()} />);
    const list = screen.getByTestId('history-list');

    await fireEvent(list, 'contentSizeChange', 400, 1200);
    await fireEvent.scroll(list, scrolledTo(600, 1200)); // the end, as scrollToEnd leaves it
    await fireEvent(list, 'contentSizeChange', 400, 2400); // pictures arrived

    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('stays at the newest quote when a scroll event reports the grown list before the size change does', async () => {
    // What a real webview did: the list grew from about 3000 to 4500 points, and the
    // scroll event left over from the last jump to the end (the offset a few points
    // further down) arrived carrying the new size, before onContentSizeChange did.
    // That event is the list growing, not the reader leaving the end.
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    await render(<HistoryBrowser {...props()} />);
    const list = screen.getByTestId('history-list');

    await fireEvent(list, 'contentSizeChange', 400, 3000);
    await fireEvent.scroll(list, scrolledTo(2342, 3000)); // the end
    await fireEvent.scroll(list, scrolledTo(2350, 4500)); // a little further down, in a taller list
    await fireEvent(list, 'contentSizeChange', 400, 4500);

    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('lets go once the reader scrolls up to older quotes', async () => {
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    await render(<HistoryBrowser {...props()} />);
    const list = screen.getByTestId('history-list');

    await fireEvent(list, 'contentSizeChange', 400, 1200);
    await fireEvent.scroll(list, scrolledTo(600, 1200)); // at the end
    await fireEvent.scroll(list, scrolledTo(100, 1200)); // the reader scrolls up, far from the end
    await fireEvent(list, 'contentSizeChange', 400, 2400); // older quotes arrived

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('follows the end again after the reader scrolls back to it', async () => {
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    await render(<HistoryBrowser {...props()} />);
    const list = screen.getByTestId('history-list');

    await fireEvent(list, 'contentSizeChange', 400, 1200);
    await fireEvent.scroll(list, scrolledTo(600, 1200));
    await fireEvent.scroll(list, scrolledTo(100, 1200));
    await fireEvent.scroll(list, scrolledTo(1150 - VIEWPORT, 1200)); // 50 short of the end
    await fireEvent(list, 'contentSizeChange', 400, 1500);

    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  });
});

const NEWER: HistoryItem = {
  id: 3,
  uuid: '5e8f2a31-7c46-4d92-b1a0-9d3c6e4f7a21',
  text: 'The only way out is through.',
  author: 'Robert Frost',
  image_url: null,
  published_on: '2026-09-06',
};

describe('HistoryBrowser pull to refresh', () => {
  const NOTICE = "Couldn't refresh. Try again.";

  afterEach(async () => {
    await resetIPadWindow();
  });

  function control() {
    return screen.getByTestId('history-list').props.refreshControl;
  }

  it('refreshes when the reader pulls down', async () => {
    const refresh = jest.fn();
    await render(<HistoryBrowser {...props({ refresh })} />);

    await act(async () => control().props.onRefresh());

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the spinner while it refreshes', async () => {
    await render(<HistoryBrowser {...props({ refreshStatus: 'refreshing' })} />);

    expect(control().props.refreshing).toBe(true);
  });

  it('shows no spinner and no notice when nothing is happening', async () => {
    await render(<HistoryBrowser {...props()} />);

    expect(control().props.refreshing).toBe(false);
    expect(screen.queryByText(NOTICE)).not.toBeOnTheScreen();
  });

  it('starts the spinner at the top of the list on a phone, whose list already starts below the status bar', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 59 });

    expect(control().props.offset).toBe(0);
  });

  it('starts the spinner below the floating tab bar on an iPad, under which the list runs', async () => {
    mockIPadWindow(IPAD_SCREEN);
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 96 });

    expect(control().props.offset).toBe(96);
  });

  it('starts the spinner below the window controls in a floating iPad window', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 10 });

    expect(control().props.offset).toBe(WINDOW_CONTROLS_CLEARANCE);
  });

  it('says so, over the list it kept, when a refresh failed', async () => {
    await render(<HistoryBrowser {...props({ refreshStatus: 'failed' })} />);

    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
    expect(screen.getByText(OLDEST.text)).toBeOnTheScreen();
  });

  it('shows no notice while a refresh is under way', async () => {
    await render(<HistoryBrowser {...props({ refreshStatus: 'refreshing' })} />);

    expect(screen.queryByText(NOTICE)).not.toBeOnTheScreen();
  });

  it('refreshes again from the notice', async () => {
    const refresh = jest.fn();
    await render(<HistoryBrowser {...props({ refreshStatus: 'failed', refresh })} />);

    await fireEvent.press(screen.getByRole('button', { name: NOTICE }));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('has no pull to refresh on the loading, error and empty screens, which have no list', async () => {
    const { rerender } = await render(<HistoryBrowser {...props({ status: 'loading', items: [] })} />);
    expect(screen.queryByTestId('history-list')).not.toBeOnTheScreen();

    await rerender(<HistoryBrowser {...props({ status: 'error', items: [] })} />);
    expect(screen.queryByTestId('history-list')).not.toBeOnTheScreen();

    await rerender(<HistoryBrowser {...props({ items: [] })} />);
    expect(screen.queryByTestId('history-list')).not.toBeOnTheScreen();
  });
});

// The web draws nothing for a pull to refresh, so a button in the list's top corner does the job.
describe('HistoryBrowser refresh button on the web', () => {
  const FAILED = "Couldn't refresh. Try again.";

  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('has a refresh button, which refreshes', async () => {
    const refresh = jest.fn();
    await render(<HistoryBrowser {...props({ refresh })} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the button busy while it refreshes', async () => {
    await render(<HistoryBrowser {...props({ refreshStatus: 'refreshing' })} />);

    expect(screen.getByRole('button', { name: 'Refresh' })).toBeBusy();
  });

  it('shows a failure on the button, once, and refreshes again from it', async () => {
    const refresh = jest.fn();
    await render(<HistoryBrowser {...props({ refreshStatus: 'failed', refresh })} />);

    await fireEvent.press(screen.getByRole('button', { name: FAILED }));

    expect(screen.getAllByRole('button', { name: FAILED })).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('puts the button in the corner of the list, not of a wide window', async () => {
    setWindowWidth(1200);
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props()} />, repository);

    expect(within(screen.getByTestId('split-list')).getByRole('button', { name: 'Refresh' })).toBeOnTheScreen();
  });

  it('keeps the button on the screen that says there is no history yet', async () => {
    const refresh = jest.fn();
    await render(<HistoryBrowser {...props({ items: [], refresh })} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    expect(screen.getByText('Your history will gather here.')).toBeOnTheScreen();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('has no button on the loading and error screens, which have their own way back', async () => {
    const { rerender } = await render(<HistoryBrowser {...props({ status: 'loading', items: [] })} />);
    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();

    await rerender(<HistoryBrowser {...props({ status: 'error', items: [] })} />);
    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();
  });
});

describe('HistoryBrowser without a refresh button', () => {
  it('has none where the list can be pulled down instead', async () => {
    await render(<HistoryBrowser {...props()} />);

    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeOnTheScreen();
  });
});

// A refresh puts the newer quotes at the bottom of the list, and the reader pulled at the top.
describe('HistoryBrowser showing what a refresh brought', () => {
  const VIEWPORT = 600;

  function scrolledTo(offset: number, contentHeight: number) {
    return {
      nativeEvent: {
        contentOffset: { x: 0, y: offset },
        contentSize: { width: 400, height: contentHeight },
        layoutMeasurement: { width: 400, height: VIEWPORT },
      },
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** The list laid out, scrolled to its end, and then scrolled up to older quotes, as a reader about to pull. */
  async function readerAtTheTop() {
    const scrollToEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const rendered = await render(<HistoryBrowser {...props()} />);
    const list = screen.getByTestId('history-list');
    await fireEvent(list, 'contentSizeChange', 400, 1200);
    await fireEvent.scroll(list, scrolledTo(600, 1200));
    await fireEvent.scroll(list, scrolledTo(0, 1200));
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    return { scrollToEnd, rerender: rendered.rerender, list };
  }

  it('scrolls to the newest quote when a refresh brings a newer one', async () => {
    const { scrollToEnd, rerender, list } = await readerAtTheTop();

    await rerender(<HistoryBrowser {...props({ items: [NEWER, NEWEST, OLDEST] })} />);
    await fireEvent(list, 'contentSizeChange', 400, 1500);

    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('leaves the reader where they are when a refresh brings nothing new', async () => {
    const { scrollToEnd, rerender, list } = await readerAtTheTop();

    // The same quotes in a new array, as every refresh returns them.
    await rerender(<HistoryBrowser {...props({ items: [{ ...NEWEST }, { ...OLDEST }] })} />);
    await fireEvent(list, 'contentSizeChange', 400, 1200);

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('leaves the reader where they are when older quotes arrive at the top', async () => {
    const { scrollToEnd, rerender, list } = await readerAtTheTop();
    const ancient = { ...OLDEST, id: 0, published_on: '2026-09-03' };

    await rerender(<HistoryBrowser {...props({ items: [NEWEST, OLDEST, ancient] })} />);
    await fireEvent(list, 'contentSizeChange', 400, 1500);

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });
});

describe('HistoryBrowser on a narrow window', () => {
  it('marks the newest card, and only that one', async () => {
    await render(<HistoryBrowser {...props()} />);
    const border = (id: number) =>
      StyleSheet.flatten(screen.getByTestId(`history-card-${id}`).props.style).borderColor;

    expect(border(NEWEST.id)).toBe(Manuscript.cardBorder);
    expect(border(OLDEST.id)).toBe('transparent');
  });
});

describe('HistoryBrowser side by side', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    // A note's debounced save completes asynchronously, so let it finish
    // inside act().
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function renderWide(overrides: Partial<HistoryBrowserProps> = {}) {
    setWindowWidth(1200);
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props(overrides)} />, repository);
    return { repository };
  }

  it('shows the list beside a prompt until a quote is chosen', async () => {
    await renderWide();

    expect(screen.getByText(OLDEST.text)).toBeOnTheScreen();
    expect(screen.getByText('Choose a quote to read it and add a note.')).toBeOnTheScreen();
  });

  it('shows the chosen quote with its notes area beside the list, without leaving the screen', async () => {
    const onOpen = jest.fn();
    await renderWide({ onOpen });

    await fireEvent.press(screen.getByText(OLDEST.text));
    await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 800, height: 800 } },
    });

    expect(screen.getByRole('button', { name: 'Write a note' })).toBeOnTheScreen();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('highlights the chosen card, and moves the highlight when another is chosen', async () => {
    await renderWide();
    const border = (id: number) =>
      StyleSheet.flatten(screen.getByTestId(`history-card-${id}`).props.style).borderColor;

    await fireEvent.press(screen.getByText(OLDEST.text));
    expect(border(OLDEST.id)).toBe(Manuscript.cardBorder);

    await fireEvent.press(screen.getByText(NEWEST.text));
    expect(border(OLDEST.id)).toBe('transparent');
    expect(border(NEWEST.id)).toBe(Manuscript.cardBorder);
  });

  it('does not carry half-typed text into the next quote when the choice changes without a blur', async () => {
    const { repository } = await renderWide();
    const measure = () =>
      fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 800, height: 800 } },
      });
    await fireEvent.press(screen.getByText(OLDEST.text));
    await measure();
    const input = screen.getByLabelText('Your note');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, 'Half-typed thought');

    await fireEvent.press(screen.getByText(NEWEST.text));
    await measure();

    expect(screen.getByLabelText('Your note')).toHaveDisplayValue('');
    // The half-typed text belongs to the quote it was typed on.
    expect(repository.getNote(OLDEST.uuid as string)?.text).toBe('Half-typed thought');
    expect(repository.getNote(NEWEST.uuid as string)).toBeUndefined();
  });

  it('shows a quote from an API without uuids, just without the notes area', async () => {
    const legacy = { ...OLDEST, uuid: undefined };
    await renderWide({ items: [NEWEST, legacy] });

    await fireEvent.press(screen.getAllByText(legacy.text)[0]);

    expect(screen.getAllByText(legacy.text).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('button', { name: 'Write a note' })).not.toBeOnTheScreen();
  });

  it('opens a chosen quote beside the list after the window widens', async () => {
    const window = setWindowWidth(500);
    const { repository } = createTestRepository();
    await renderWithNotes(<HistoryBrowser {...props()} />, repository);
    const wide = { ...window, width: 1200 };
    jest.spyOn(Dimensions, 'get').mockReturnValue(wide);
    await act(async () => {
      Dimensions.set({ window: wide, screen: wide });
    });

    await fireEvent.press(screen.getByText(OLDEST.text));

    expect(screen.getByTestId('split-detail')).toBeOnTheScreen();
    expect(screen.getByTestId('quote-with-notes')).toBeOnTheScreen();
  });

  it('returns to the single list when the window narrows', async () => {
    await renderWide();
    await fireEvent.press(screen.getByText(OLDEST.text));

    const window = setWindowWidth(500);
    await act(async () => {
      Dimensions.set({ window, screen: window });
    });

    expect(screen.queryByText('Choose a quote to read it and add a note.')).not.toBeOnTheScreen();
    expect(screen.getByText(OLDEST.text)).toBeOnTheScreen();
  });
});

describe('HistoryBrowser top inset', () => {
  afterEach(resetIPadWindow);

  /** Padding inside the list, above its first card: the cards start here and scroll under what is above. */
  function listTop(): number {
    const content = screen.getByTestId('history-list').props.contentContainerStyle;
    return StyleSheet.flatten(content).paddingTop;
  }

  /** How far down the list itself starts: nothing, not even a scrolled card, shows above this. */
  function viewportTop(): number {
    const style = screen.getByTestId('history-list').props.style;
    return StyleSheet.flatten(style).marginTop ?? 0;
  }

  it('starts the cards below the floating tab bar on an iPad, and lets them scroll under it', async () => {
    mockIPadWindow(IPAD_SCREEN);
    const { repository } = createTestRepository();

    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 96 });

    expect(listTop()).toBe(96 + Spacing.three);
    expect(viewportTop()).toBe(0);
  });

  it('starts the cards below the window controls in a floating iPad window', async () => {
    mockIPadWindow(FLOATING_WINDOW);
    const { repository } = createTestRepository();

    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 10 });

    expect(listTop()).toBe(WINDOW_CONTROLS_CLEARANCE + Spacing.three);
    expect(viewportTop()).toBe(0);
  });

  it('stops the list below the status bar, notch or Dynamic Island on a phone', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 59 });

    expect(viewportTop()).toBe(59);
  });

  it('gives a phone the same space above its first card as before', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 59 });

    // The inset is taken by the list's own position, so it is not added again here.
    expect(listTop()).toBe(Spacing.three);
  });

  it('does not move the list where there is no status bar to clear', async () => {
    const { repository } = createTestRepository();

    await renderWithNotes(<HistoryBrowser {...props()} />, repository, { topInset: 0 });

    expect(viewportTop()).toBe(0);
    expect(listTop()).toBe(Spacing.three);
  });
});
