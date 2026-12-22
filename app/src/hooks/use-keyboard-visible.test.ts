import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { useKeyboardVisible } from './use-keyboard-visible';

describe('useKeyboardVisible', () => {
  const handlers: Record<string, () => void> = {};
  const removed: string[] = [];

  beforeEach(() => {
    for (const key of Object.keys(handlers)) delete handlers[key];
    removed.length = 0;
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, handler: () => void) => {
      handlers[event] = handler;
      return { remove: () => removed.push(event) };
    }) as unknown as typeof Keyboard.addListener);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is false until the keyboard comes up, true while it is up, and false again after', async () => {
    const { result } = await renderHook(() => useKeyboardVisible());
    expect(result.current).toBe(false);

    await act(async () => handlers.keyboardWillShow());
    expect(result.current).toBe(true);

    await act(async () => handlers.keyboardWillHide());
    expect(result.current).toBe(false);
  });

  it('stops listening when the screen goes away', async () => {
    const { unmount } = await renderHook(() => useKeyboardVisible());

    await unmount();

    expect(removed.sort()).toEqual(['keyboardWillHide', 'keyboardWillShow']);
  });
});
