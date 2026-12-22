import { fontsAllowRender } from './fonts-allow-render';

const marked = window as unknown as Record<string, unknown>;

describe('fontsAllowRender', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
  });

  it('waits while the fonts are still loading', () => {
    expect(fontsAllowRender({ fontsLoaded: false, fontError: null })).toBe(false);
  });

  it('allows the first screen once the fonts have loaded', () => {
    expect(fontsAllowRender({ fontsLoaded: true, fontError: null })).toBe(true);
  });

  it('allows the first screen when the fonts failed, which falls back to the system font', () => {
    expect(fontsAllowRender({ fontsLoaded: false, fontError: new Error('timed out') })).toBe(true);
  });

  it('does not wait at all inside the desktop shell, where the wait can last 12 seconds', () => {
    marked.__TAURI_INTERNALS__ = {};

    expect(fontsAllowRender({ fontsLoaded: false, fontError: null })).toBe(true);
  });
});
