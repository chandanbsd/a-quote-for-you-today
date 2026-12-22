import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ChatMessage } from '@/hooks/use-philosopher-chat';
import type { HistoryItem } from '@/types/quote';

import { PhilosopherChat, type PhilosopherChatProps } from './philosopher-chat';

function quote(id: number, text: string): HistoryItem {
  return { id, text, author: null, image_url: null, published_on: `2026-09-0${id}`, themes: [] };
}

const GREETING: ChatMessage = { id: 0, from: 'philosopher', text: 'I am the Weeping Philosopher.', quotes: [] };

async function renderChat(overrides: Partial<PhilosopherChatProps> = {}) {
  const props: PhilosopherChatProps = {
    messages: [GREETING],
    thinking: false,
    onSend: jest.fn(),
    onOpenQuote: jest.fn(),
    modelLabel: 'Apple, on this device',
    onOpenSettings: jest.fn(),
    libraryStatus: 'ready',
    onRetryLibrary: jest.fn(),
    ...overrides,
  };
  const result = await render(<PhilosopherChat {...props} />);
  return { props, ...result };
}

describe('PhilosopherChat: the conversation', () => {
  it('shows what the person said and what the philosopher answered', async () => {
    await renderChat({
      messages: [
        GREETING,
        { id: 1, from: 'person', text: 'Show me happy quotes' },
        { id: 2, from: 'philosopher', text: 'On happiness I keep 2 quotes.', quotes: [] },
      ],
    });

    expect(screen.getByText('I am the Weeping Philosopher.')).toBeTruthy();
    expect(screen.getByText('Show me happy quotes')).toBeTruthy();
    expect(screen.getByText('On happiness I keep 2 quotes.')).toBeTruthy();
  });

  it('shows the quotes of an answer as cards, and opens one when it is pressed', async () => {
    const first = quote(1, 'Hope is the thing with feathers.');
    const second = quote(2, 'Breathe.');
    const { props } = await renderChat({
      messages: [GREETING, { id: 3, from: 'philosopher', text: 'Here.', quotes: [first, second] }],
    });

    expect(screen.getByText('Hope is the thing with feathers.')).toBeTruthy();
    expect(screen.getByText('Breathe.')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('history-card-2'));

    expect(props.onOpenQuote).toHaveBeenCalledWith(second);
  });

  it('shows that the philosopher is thinking while an answer is on its way', async () => {
    await renderChat({ thinking: true });

    expect(screen.getByTestId('philosopher-thinking')).toBeTruthy();
  });

  it('shows no sign of thinking otherwise', async () => {
    await renderChat({ thinking: false });

    expect(screen.queryByTestId('philosopher-thinking')).toBeNull();
  });
});

describe('PhilosopherChat: asking', () => {
  it('sends what was typed when Send is pressed, and empties the input', async () => {
    const { props } = await renderChat();
    const input = screen.getByLabelText('Ask the philosopher');

    await fireEvent.changeText(input, 'Show me happy quotes');
    await fireEvent.press(screen.getByLabelText('Send'));

    expect(props.onSend).toHaveBeenCalledWith('Show me happy quotes');
    expect(screen.getByLabelText('Ask the philosopher').props.value).toBe('');
  });

  it('sends it when the keyboard\'s own send key is pressed too', async () => {
    const { props } = await renderChat();
    const input = screen.getByLabelText('Ask the philosopher');

    await fireEvent.changeText(input, 'calm me down');
    await fireEvent(input, 'submitEditing');

    expect(props.onSend).toHaveBeenCalledWith('calm me down');
  });

  it('cannot send nothing, or only spaces', async () => {
    const { props } = await renderChat();

    expect(screen.getByLabelText('Send').props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Ask the philosopher'), '    ');
    await fireEvent.press(screen.getByLabelText('Send'));
    await fireEvent(screen.getByLabelText('Ask the philosopher'), 'submitEditing');

    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('cannot send while an answer is on its way, and keeps what was typed', async () => {
    const { props } = await renderChat({ thinking: true });
    await fireEvent.changeText(screen.getByLabelText('Ask the philosopher'), 'another');

    await fireEvent.press(screen.getByLabelText('Send'));
    await fireEvent(screen.getByLabelText('Ask the philosopher'), 'submitEditing');

    expect(screen.getByLabelText('Send').props.accessibilityState.disabled).toBe(true);
    expect(props.onSend).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Ask the philosopher').props.value).toBe('another');
  });

  it('can send once there is something to send', async () => {
    await renderChat();
    await fireEvent.changeText(screen.getByLabelText('Ask the philosopher'), 'x');

    expect(screen.getByLabelText('Send').props.accessibilityState.disabled).toBe(false);
  });
});

describe('PhilosopherChat: the model, and the library', () => {
  it('says which model answers, and opens the choice of model when that is pressed', async () => {
    const { props } = await renderChat({ modelLabel: 'qwen3.5:4b' });

    expect(screen.getByText('qwen3.5:4b')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Choose a model'));

    expect(props.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('offers to try again when the library could not be read', async () => {
    const { props } = await renderChat({ libraryStatus: 'error' });

    await fireEvent.press(screen.getByText('Try again.'));

    expect(props.onRetryLibrary).toHaveBeenCalledTimes(1);
  });

  it('says nothing about the library when it is fine, or still opening', async () => {
    await renderChat({ libraryStatus: 'ready' });
    expect(screen.queryByText('Try again.')).toBeNull();
  });
});
