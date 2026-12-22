import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Manuscript } from '@/constants/manuscript';
import { displayedImageUris } from '@/test-utils/displayed-image-uris';
import type { HistoryItem } from '@/types/quote';

import { HistoryCard } from './history-card';

const IMAGE_URL = 'http://localhost:8080/api/v1/quote/2/image';

const ITEM: HistoryItem = {
  id: 2,
  text: 'The only true wisdom is in knowing you know nothing.',
  author: 'Socrates',
  image_url: null,
  published_on: '2026-09-04',
};

function renderCard(imageUrl: string | null) {
  return render(
    <HistoryCard item={ITEM} imageUrl={imageUrl} highlighted={false} entranceDelay={0} onPress={() => {}} />
  );
}

function excerpt() {
  const node = screen.getByText(ITEM.text);
  return {
    fontSize: StyleSheet.flatten(node.props.style).fontSize as number,
    numberOfLines: node.props.numberOfLines as number,
  };
}

describe('HistoryCard', () => {
  // The live API once served rows dated "19th September 2028". Formatting one
  // threw, and the error took the whole History screen down.
  it('shows a date it cannot read as it was written instead of crashing', async () => {
    await render(
      <HistoryCard
        item={{ ...ITEM, published_on: '19th September 2028' }}
        imageUrl={null}
        highlighted={false}
        entranceDelay={0}
        onPress={() => {}}
      />
    );

    expect(screen.getByText('19th September 2028')).toBeTruthy();
    expect(screen.getByText(ITEM.text)).toBeTruthy();
  });

  describe('when the quote has no image', () => {
    it('shows the quote and author without a placeholder flourish or any image', async () => {
      await renderCard(null);

      expect(screen.getByText(ITEM.text)).toBeTruthy();
      expect(screen.getByText(`— ${ITEM.author}`)).toBeTruthy();
      expect(screen.queryByText(Manuscript.flourish)).toBeNull();
      expect(displayedImageUris(screen.toJSON())).toEqual([]);
    });

    it('gives the excerpt larger type and more lines than it gets beside an image', async () => {
      await renderCard(IMAGE_URL);
      const besideImage = excerpt();
      await screen.unmount();

      await renderCard(null);
      const withoutImage = excerpt();

      expect(withoutImage.fontSize).toBeGreaterThan(besideImage.fontSize);
      expect(withoutImage.numberOfLines).toBeGreaterThan(besideImage.numberOfLines);
    });
  });

  describe('when the quote has an image', () => {
    it('shows that image as the thumbnail, with no placeholder flourish', async () => {
      await renderCard(IMAGE_URL);

      expect(displayedImageUris(screen.toJSON())).toEqual([IMAGE_URL]);
      expect(screen.queryByText(Manuscript.flourish)).toBeNull();
    });
  });
});
