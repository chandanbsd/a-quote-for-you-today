import { render } from '@testing-library/react-native';
import { RefreshControl, Text } from 'react-native';

import { Manuscript } from '@/constants/manuscript';

import { AppRefreshControl, type AppRefreshControlProps } from './app-refresh-control';

// The Jest preset replaces RefreshControl with a stand-in that draws nothing but
// remembers the instance it mounted last, which is how to read the props it got.
function propsGivenToRefreshControl() {
  const latest = (RefreshControl as unknown as { latestRef?: { props: Record<string, unknown> } }).latestRef;
  return latest?.props;
}

async function renderControl(props: Partial<AppRefreshControlProps> = {}) {
  await render(<AppRefreshControl refreshing={false} onRefresh={jest.fn()} offset={0} {...props} />);
  return propsGivenToRefreshControl();
}

describe('AppRefreshControl', () => {
  it('passes the refreshing state and the callback on', async () => {
    const onRefresh = jest.fn();

    const given = await renderControl({ refreshing: true, onRefresh });

    expect(given?.refreshing).toBe(true);
    expect(given?.onRefresh).toBe(onRefresh);
  });

  it('draws the spinner in the manuscript gold on both platforms', async () => {
    const given = await renderControl();

    expect(given?.tintColor).toBe(Manuscript.gold);
    expect(given?.colors).toEqual([Manuscript.gold]);
    expect(given?.progressBackgroundColor).toBe(Manuscript.backgroundSolid);
  });

  it('starts the spinner below whatever the system draws at the top', async () => {
    const given = await renderControl({ offset: 47 });

    expect(given?.progressViewOffset).toBe(47);
  });

  // React Native Web does not draw a pull-to-refresh. It wraps the scroll view in whatever
  // it is given as `refreshControl`, by cloning that element with the scroll view as its
  // `children` and a `style`. A control that drops them makes the whole list vanish.
  it('passes on the children and the style it is handed, so the web still draws the scroll view', async () => {
    const style = { flex: 1 };

    const given = await renderControl({
      style,
      children: <Text>the scroll view</Text>,
    });

    expect(given?.style).toBe(style);
    expect(given?.children).toBeTruthy();
  });
});
