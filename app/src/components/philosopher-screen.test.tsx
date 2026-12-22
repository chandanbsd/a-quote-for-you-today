import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { HistoryItem } from '@/types/quote';

import { PhilosopherScreen } from './philosopher-screen';

// The pieces that touch the network, the files and the router are replaced; everything between
// them (the chat, the replies, the keyword matcher, the cards) is the real code.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const LIBRARY: HistoryItem[] = [
  { id: 3, uuid: 'u3', text: 'Hope is the thing with feathers.', author: 'Emily Dickinson', image_url: null, published_on: '2026-09-03', themes: ['hope'] },
  { id: 2, uuid: 'u2', text: 'Happiness is not a destination.', author: null, image_url: null, published_on: '2026-09-02', themes: ['happiness'] },
  { id: 1, uuid: 'u1', text: 'Breathe.', author: null, image_url: null, published_on: '2026-09-01', themes: ['peace'] },
];

const mockLibrary = { status: 'ready' as 'ready' | 'loading' | 'error', items: LIBRARY, retry: jest.fn() };
jest.mock('@/hooks/use-quote-library', () => ({ useQuoteLibrary: () => mockLibrary }));

const mockChoice = { choice: { kind: 'keywords' } as unknown, loaded: true, saveFailed: false, setChoice: jest.fn() };
jest.mock('@/hooks/use-model-choice', () => ({ useModelChoice: () => mockChoice }));

beforeEach(() => {
  mockPush.mockClear();
  mockLibrary.status = 'ready';
  mockChoice.choice = { kind: 'keywords' };
  mockChoice.setChoice.mockClear();
  global.fetch = jest.fn();
});

async function ask(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Ask the philosopher'), text);
  await fireEvent.press(screen.getByLabelText('Send'));
}

describe('PhilosopherScreen', () => {
  it('opens with the philosopher greeting and the model in use', async () => {
    await render(<PhilosopherScreen />);

    expect(screen.getByText('The Weeping Philosopher')).toBeTruthy();
    expect(screen.getByText(/I keep a shelf of quotes/)).toBeTruthy();
    expect(screen.getByText('Keywords only')).toBeTruthy();
  });

  it('answers "Show me happy quotes" with the quotes tagged happiness', async () => {
    await render(<PhilosopherScreen />);

    await ask('Show me happy quotes');

    await waitFor(() => expect(screen.getByText('Happiness is not a destination.')).toBeTruthy());
    expect(screen.getByText('Show me happy quotes')).toBeTruthy();
    expect(screen.queryByText('Breathe.')).toBeNull();
  });

  it('opens a quote from an answer on the quote screen, as History does', async () => {
    await render(<PhilosopherScreen />);
    await ask('Show me happy quotes');
    await waitFor(() => expect(screen.getByTestId('history-card-2')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('history-card-2'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quote/[id]',
      params: {
        id: '2',
        uuid: 'u2',
        text: 'Happiness is not a destination.',
        author: '',
        imageUrl: '',
        publishedOn: '2026-09-02',
      },
    });
  });

  it('finds an author, with no model and no theme', async () => {
    await render(<PhilosopherScreen />);

    await ask('something by Dickinson');

    await waitFor(() => expect(screen.getByText('Hope is the thing with feathers.')).toBeTruthy());
  });

  it('says when nothing matches, and lists the themes there are', async () => {
    await render(<PhilosopherScreen />);

    await ask("what's the weather");

    await waitFor(() => expect(screen.getByText(/happiness, hope, peace/)).toBeTruthy());
  });

  it('opens the choice of model, and a choice made there reaches the saved choice', async () => {
    await render(<PhilosopherScreen />);

    await fireEvent.press(screen.getByLabelText('Choose a model'));
    await fireEvent.press(screen.getByLabelText('Apple, on this device'));

    expect(mockChoice.setChoice).toHaveBeenCalledWith({ kind: 'apple' });
  });

  it("answers with the model the person chose: a model of one's own finds the theme the keyword matcher cannot", async () => {
    mockChoice.choice = { kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' };
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({ message: { content: 'peace' } }) });
    await render(<PhilosopherScreen />);

    await ask('calm me down');

    await waitFor(() => expect(screen.getByText('Breathe.')).toBeTruthy());
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('http://localhost:11434/api/chat');
  });

  it('with keywords only, the same request finds nothing, and no server is asked', async () => {
    await render(<PhilosopherScreen />);

    await ask('calm me down');

    await waitFor(() => expect(screen.getByText(/happiness, hope, peace/)).toBeTruthy());
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("passes a quote's author on to the quote screen", async () => {
    await render(<PhilosopherScreen />);
    await ask('Show me hope');
    await waitFor(() => expect(screen.getByTestId('history-card-3')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('history-card-3'));

    expect(mockPush.mock.calls[0][0].params.author).toBe('Emily Dickinson');
  });
});
