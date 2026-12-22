import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { LIST_PANE_WIDTH } from '@/constants/layout';

import { SplitView } from './split-view';

describe('SplitView', () => {
  it('shows the list and the detail next to each other', async () => {
    await render(<SplitView list={<Text>the list</Text>} detail={<Text>the detail</Text>} />);

    expect(screen.getByText('the list')).toBeOnTheScreen();
    expect(screen.getByText('the detail')).toBeOnTheScreen();
  });

  it('shows only the list, filling the width, when there is no detail', async () => {
    await render(<SplitView list={<Text>the list</Text>} detail={null} />);

    expect(screen.getByText('the list')).toBeOnTheScreen();
    expect(screen.queryByTestId('split-detail')).not.toBeOnTheScreen();
    const list = StyleSheet.flatten(screen.getByTestId('split-list').props.style);
    expect(list.width).toBeUndefined();
    expect(list.flex).toBe(1);
  });

  it('gives the list pane a fixed width and lets the detail fill the rest', async () => {
    await render(<SplitView list={<Text>l</Text>} detail={<Text>d</Text>} />);

    const list = StyleSheet.flatten(screen.getByTestId('split-list').props.style);
    const detail = StyleSheet.flatten(screen.getByTestId('split-detail').props.style);

    expect(list.width).toBe(LIST_PANE_WIDTH);
    expect(detail.flex).toBe(1);
  });
});
