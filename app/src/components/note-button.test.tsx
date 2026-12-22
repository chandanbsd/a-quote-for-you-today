import { fireEvent, render, screen } from '@testing-library/react-native';

import { displayedImageUris } from '@/test-utils/displayed-image-uris';

import { NoteButton } from './note-button';

describe('NoteButton', () => {
  it('is labelled for assistive technology and reports presses', async () => {
    const onPress = jest.fn();
    await render(<NoteButton hasNote={false} onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Write a note' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws the feather glyph', async () => {
    await render(<NoteButton hasNote={false} onPress={() => undefined} />);

    expect(displayedImageUris(screen.toJSON())).toEqual(['feather.svg']);
  });

  it('shows a dot only when the quote already has a note', async () => {
    await render(<NoteButton hasNote onPress={() => undefined} />);
    expect(screen.getByTestId('note-dot')).toBeOnTheScreen();

    await screen.rerender(<NoteButton hasNote={false} onPress={() => undefined} />);
    expect(screen.queryByTestId('note-dot')).not.toBeOnTheScreen();
  });
});
