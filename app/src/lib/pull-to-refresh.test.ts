import { Platform } from 'react-native';

import { pullToRefreshAvailable } from './pull-to-refresh';

describe('pullToRefreshAvailable', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['ios', 'android'] as const)('is true on %s, where a scroll view has a pull-to-refresh', (os) => {
    jest.replaceProperty(Platform, 'OS', os);

    expect(pullToRefreshAvailable()).toBe(true);
  });

  it('is false on the web, which draws nothing for one: a browser and the desktop window need a button', () => {
    jest.replaceProperty(Platform, 'OS', 'web');

    expect(pullToRefreshAvailable()).toBe(false);
  });
});
