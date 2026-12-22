import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';

import { ContentColumn } from './content-column';

describe('ContentColumn', () => {
  it('shows its children', async () => {
    await render(
      <ContentColumn>
        <Text>inside</Text>
      </ContentColumn>
    );

    expect(screen.getByText('inside')).toBeOnTheScreen();
  });

  it('caps its width and centers itself', async () => {
    await render(
      <ContentColumn testID="column">
        <Text>x</Text>
      </ContentColumn>
    );

    const style = StyleSheet.flatten(screen.getByTestId('column').props.style);

    expect(style).toMatchObject({
      width: '100%',
      maxWidth: CONTENT_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
  });

  it('adds no padding or margin of its own, so wrapping content in it never shifts a phone layout', async () => {
    await render(
      <ContentColumn testID="column">
        <Text>x</Text>
      </ContentColumn>
    );

    const style = StyleSheet.flatten(screen.getByTestId('column').props.style);

    expect(style).not.toHaveProperty('padding');
    expect(style).not.toHaveProperty('paddingHorizontal');
    expect(style).not.toHaveProperty('paddingVertical');
    expect(style).not.toHaveProperty('margin');
    expect(style).not.toHaveProperty('marginHorizontal');
  });

  it('lets a caller add styles, such as flex: 1', async () => {
    await render(
      <ContentColumn testID="column" style={{ flex: 1 }}>
        <Text>x</Text>
      </ContentColumn>
    );

    const style = StyleSheet.flatten(screen.getByTestId('column').props.style);

    expect(style).toMatchObject({ flex: 1, maxWidth: CONTENT_COLUMN_MAX_WIDTH });
  });
});
