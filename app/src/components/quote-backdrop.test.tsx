import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';
import { Manuscript } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { displayedImageUris } from '@/test-utils/displayed-image-uris';

import { QuoteBackdrop } from './quote-backdrop';

const TEXT = 'The unexamined life is not worth living.';
const AUTHOR = 'Socrates';
const IMAGE_URL = 'http://localhost:8080/api/v1/quote/1/image';

function renderedFontSize(text: string): number {
  const style = StyleSheet.flatten(screen.getByText(text).props.style);
  return style.fontSize;
}

describe('QuoteBackdrop', () => {
  describe('when the quote has no image', () => {
    it('shows the quote and author without the placeholder flourish or any image', async () => {
      await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} />);

      expect(screen.getByText(TEXT)).toBeTruthy();
      expect(screen.getByText(`— ${AUTHOR}`)).toBeTruthy();
      expect(screen.queryByText(Manuscript.flourish)).toBeNull();
      expect(displayedImageUris(screen.toJSON())).toEqual([]);
    });

    it('sets the quote larger than it is when an image is behind it', async () => {
      await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={IMAGE_URL} />);
      const sizeOverImage = renderedFontSize(TEXT);
      await screen.unmount();

      await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} />);
      const sizeWithoutImage = renderedFontSize(TEXT);

      expect(sizeWithoutImage).toBeGreaterThan(sizeOverImage);
    });
  });

  describe('when the quote has an image', () => {
    it('shows that image behind the quote, with no placeholder flourish', async () => {
      await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={IMAGE_URL} />);

      expect(displayedImageUris(screen.toJSON())).toEqual([IMAGE_URL]);
      expect(screen.getByText(TEXT)).toBeTruthy();
      expect(screen.queryByText(Manuscript.flourish)).toBeNull();
    });
  });
});

describe('QuoteBackdrop action space', () => {
  const props = { text: TEXT, author: AUTHOR };

  function textBlockPaddingBottom(): number {
    return StyleSheet.flatten(screen.getByTestId('quote-text-block').props.style).paddingBottom;
  }

  it('lifts the image layout’s text when space is reserved for an action button', async () => {
    await render(<QuoteBackdrop {...props} imageUrl={IMAGE_URL} />);
    const normal = textBlockPaddingBottom();
    await screen.unmount();

    await render(<QuoteBackdrop {...props} imageUrl={IMAGE_URL} reserveActionSpace />);

    expect(textBlockPaddingBottom()).toBeGreaterThan(normal);
  });

  it('leaves the text-only layout exactly as it is', async () => {
    await render(<QuoteBackdrop {...props} imageUrl={null} />);
    const normal = JSON.stringify(screen.toJSON());
    await screen.unmount();

    await render(<QuoteBackdrop {...props} imageUrl={null} reserveActionSpace />);

    expect(JSON.stringify(screen.toJSON())).toBe(normal);
  });
});

describe('QuoteBackdrop scrollable', () => {
  // The text-only layout's own scroll view is the only one that hides its indicator.
  const SCROLL_VIEW_MARKER = '"showsVerticalScrollIndicator":false';

  it('lets a text-only quote scroll on its own by default', async () => {
    await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} />);

    expect(JSON.stringify(screen.toJSON())).toContain(SCROLL_VIEW_MARKER);
  });

  it('does not nest a scroll view when scrollable is false, and still shows the quote', async () => {
    await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} scrollable={false} />);

    expect(JSON.stringify(screen.toJSON())).not.toContain(SCROLL_VIEW_MARKER);
    expect(screen.getByText(TEXT)).toBeOnTheScreen();
    expect(screen.getByText(`— ${AUTHOR}`)).toBeOnTheScreen();
  });
});

describe('QuoteBackdrop on wide windows', () => {
  it('keeps the gap between the text-only quote and its author that moved into the column', async () => {
    await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} />);

    const style = StyleSheet.flatten(screen.getByTestId('quote-text-only').props.style);

    expect(style.gap).toBe(Spacing.three);
  });

  it('keeps the image layout’s text in a centered, capped column', async () => {
    await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={IMAGE_URL} />);

    const style = StyleSheet.flatten(screen.getByTestId('quote-text-block').props.style);

    expect(style).toMatchObject({
      width: '100%',
      maxWidth: CONTENT_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
  });

  it('keeps the text-only layout’s text in a centered, capped column', async () => {
    await render(<QuoteBackdrop text={TEXT} author={AUTHOR} imageUrl={null} />);

    const style = StyleSheet.flatten(screen.getByTestId('quote-text-only').props.style);

    expect(style).toMatchObject({
      width: '100%',
      maxWidth: CONTENT_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
  });
});
