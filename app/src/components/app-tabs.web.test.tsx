import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { CustomTabList } from './app-tabs.web';

describe('CustomTabList', () => {
  it('lets a click through the empty part of its strip to what is under it', async () => {
    // The strip spans the whole width, so that the pill sits in the middle. Left to
    // catch clicks, it covers the top of every screen: a button there cannot be pressed.
    await render(
      <CustomTabList>
        <Text>Today</Text>
      </CustomTabList>
    );

    expect(screen.getByTestId('tab-list-strip').props.pointerEvents).toBe('box-none');
  });

  it('still takes clicks on the tabs themselves', async () => {
    await render(
      <CustomTabList>
        <Text>Today</Text>
      </CustomTabList>
    );

    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-list-pill').props.pointerEvents).toBeUndefined();
  });
});
