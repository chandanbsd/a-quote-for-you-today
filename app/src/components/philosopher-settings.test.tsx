import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { ModelChoice } from '@/lib/philosopher/model-choice';

import { PhilosopherSettings, type PhilosopherSettingsProps } from './philosopher-settings';

async function renderSettings(overrides: Partial<PhilosopherSettingsProps> = {}) {
  const props: PhilosopherSettingsProps = {
    visible: true,
    choice: { kind: 'apple' },
    saveFailed: false,
    onChoose: jest.fn(),
    onClose: jest.fn(),
    listModels: jest.fn(async () => ['gemma3:4b', 'qwen3.5:4b']),
    ...overrides,
  };
  const result = await render(<PhilosopherSettings {...props} />);
  return { props, ...result };
}

const OLLAMA: ModelChoice = { kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' };

describe('PhilosopherSettings: the choice', () => {
  it('shows nothing when it is not open', async () => {
    await renderSettings({ visible: false });

    expect(screen.queryByText('Apple, on this device')).toBeNull();
  });

  it('offers the three ways to answer, and marks the one in use', async () => {
    await renderSettings({ choice: { kind: 'keywords' } });

    expect(screen.getByLabelText('Apple, on this device').props.accessibilityState.selected).toBe(false);
    expect(screen.getByLabelText('A model of my own').props.accessibilityState.selected).toBe(false);
    expect(screen.getByLabelText('Keywords only').props.accessibilityState.selected).toBe(true);
  });

  it("chooses Apple's model, or keywords only, at once", async () => {
    const { props } = await renderSettings({ choice: OLLAMA });

    await fireEvent.press(screen.getByLabelText('Apple, on this device'));
    await fireEvent.press(screen.getByLabelText('Keywords only'));

    expect(props.onChoose).toHaveBeenNthCalledWith(1, { kind: 'apple' });
    expect(props.onChoose).toHaveBeenNthCalledWith(2, { kind: 'keywords' });
  });

  it('says plainly where a request goes for each', async () => {
    await renderSettings();

    expect(screen.getByText(/Nothing you type leaves/i)).toBeTruthy();
    expect(screen.getByText(/goes to the address you give, and only there/i)).toBeTruthy();
  });

  it('says when the choice could not be saved', async () => {
    await renderSettings({ saveFailed: true });

    expect(screen.getByText(/could not be saved/i)).toBeTruthy();
  });

  it('closes', async () => {
    const { props } = await renderSettings();

    await fireEvent.press(screen.getByLabelText('Close'));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('PhilosopherSettings: a model of my own', () => {
  async function openOwnModel(overrides: Partial<PhilosopherSettingsProps> = {}) {
    const result = await renderSettings(overrides);
    await fireEvent.press(screen.getByLabelText('A model of my own'));
    return result;
  }

  it('asks for an address and a model, with the usual address filled in', async () => {
    await openOwnModel();

    expect(screen.getByLabelText('Server address').props.value).toBe('localhost:11434');
    expect(screen.getByLabelText('Model name').props.value).toBe('');
  });

  it('fills them in from the choice already made', async () => {
    await openOwnModel({ choice: OLLAMA });

    expect(screen.getByLabelText('Server address').props.value).toBe('http://localhost:11434');
    expect(screen.getByLabelText('Model name').props.value).toBe('qwen3.5:4b');
  });

  it('uses the model, with the address as it is kept (http, and the port)', async () => {
    const { props } = await openOwnModel();

    await fireEvent.changeText(screen.getByLabelText('Server address'), 'MacBook.local');
    await fireEvent.changeText(screen.getByLabelText('Model name'), ' gemma3:4b ');
    await fireEvent.press(screen.getByLabelText('Use this model'));

    expect(props.onChoose).toHaveBeenCalledWith({ kind: 'ollama', baseUrl: 'http://macbook.local:11434', model: 'gemma3:4b' });
  });

  it('refuses an address that is not on this device or the network, and says why', async () => {
    const { props } = await openOwnModel();

    await fireEvent.changeText(screen.getByLabelText('Server address'), 'api.example.com');
    await fireEvent.changeText(screen.getByLabelText('Model name'), 'gemma3:4b');
    await fireEvent.press(screen.getByLabelText('Use this model'));

    expect(props.onChoose).not.toHaveBeenCalled();
    expect(screen.getByText(/own network/i)).toBeTruthy();
  });

  it('asks for a model name when there is none', async () => {
    const { props } = await openOwnModel();

    await fireEvent.press(screen.getByLabelText('Use this model'));

    expect(props.onChoose).not.toHaveBeenCalled();
    expect(screen.getByText(/model name/i, { exact: false })).toBeTruthy();
  });

  it('lists the models the server has, and fills in the one that is pressed', async () => {
    const { props } = await openOwnModel();

    await fireEvent.press(screen.getByLabelText('Find models'));

    await waitFor(() => expect(screen.getByText('gemma3:4b')).toBeTruthy());
    expect(props.listModels).toHaveBeenCalledWith('http://localhost:11434');
    await fireEvent.press(screen.getByText('qwen3.5:4b'));
    expect(screen.getByLabelText('Model name').props.value).toBe('qwen3.5:4b');
  });

  it('does not look for models at an address it would refuse', async () => {
    const { props } = await openOwnModel();
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'example.com');

    await fireEvent.press(screen.getByLabelText('Find models'));

    expect(props.listModels).not.toHaveBeenCalled();
    expect(screen.getByText(/own network/i)).toBeTruthy();
  });

  it('says when no server answers there', async () => {
    await openOwnModel({ listModels: jest.fn(async () => null) });

    await fireEvent.press(screen.getByLabelText('Find models'));

    await waitFor(() => expect(screen.getByText(/could not reach a server/i)).toBeTruthy());
  });

  it('says when the server has no models', async () => {
    await openOwnModel({ listModels: jest.fn(async () => []) });

    await fireEvent.press(screen.getByLabelText('Find models'));

    await waitFor(() => expect(screen.getByText(/has no models/i)).toBeTruthy());
  });

  it('does not offer to use a model of my own until that is the way chosen', async () => {
    await renderSettings();

    expect(screen.queryByLabelText('Use this model')).toBeNull();
  });
});
