import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithNotes } from '@/test-utils/render-with-notes';
import { createTestRepository } from '@/test-utils/test-repository';

import { QuoteDetail } from './quote-detail';

const UUID = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';
const TEXT = 'The unexamined life is not worth living.';

const base = { text: TEXT, author: 'Socrates', imageUrl: null, publishedOn: '2026-09-05' };

async function measure() {
  await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
  });
}

describe('QuoteDetail', () => {
  it('shows the quote with its notes area when the quote has a uuid', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<QuoteDetail {...base} uuid={UUID} />, repository);
    await measure();

    expect(screen.getByRole('button', { name: 'Write a note' })).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Write your thoughts…')).toBeOnTheScreen();
  });

  it.each([[undefined], [null], [''], ['not-a-uuid']])(
    'shows just the quote, with no notes area, when the uuid is %p',
    async (uuid) => {
      const { repository } = createTestRepository();
      await renderWithNotes(<QuoteDetail {...base} uuid={uuid} />, repository);

      expect(screen.getByText(TEXT)).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Write a note' })).not.toBeOnTheScreen();
      expect(screen.queryByPlaceholderText('Write your thoughts…')).not.toBeOnTheScreen();
    }
  );

  it('lets the notes layout be pulled to refresh when it is given a way to', async () => {
    const onRefresh = jest.fn();
    const { repository } = createTestRepository();
    await renderWithNotes(<QuoteDetail {...base} uuid={UUID} refreshing onRefresh={onRefresh} />, repository);
    await measure();

    const { refreshControl } = screen.getByTestId('quote-scroll').props;
    await act(async () => refreshControl.props.onRefresh());

    expect(refreshControl.props.refreshing).toBe(true);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('has no pull to refresh by default, as on the quote screen opened from History', async () => {
    const { repository } = createTestRepository();
    await renderWithNotes(<QuoteDetail {...base} uuid={UUID} />, repository);
    await measure();

    expect(screen.getByTestId('quote-scroll').props.refreshControl).toBeUndefined();
  });
});
