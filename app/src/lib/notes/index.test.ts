// Which store the app composes depends on where it runs. The file-operation
// factories are replaced by markers so the test sees which one was picked.
jest.mock('./tauri-file-ops', () => ({ createTauriFileOps: jest.fn(() => ({ adapter: 'tauri' })) }));
jest.mock('./expo-file-ops', () => ({ createExpoFileOps: jest.fn(() => ({ adapter: 'expo' })) }));
jest.mock('./notes-file-store', () => ({
  ...jest.requireActual('./notes-file-store'),
  createNotesFileStore: jest.fn((ops: { adapter: string }) => ({
    adapter: ops.adapter,
    load: jest.fn(),
    save: jest.fn(),
  })),
}));

const marked = window as unknown as Record<string, unknown>;

// `./index` decides at import time, so each case loads a fresh copy of it. The
// platform and the mocks are touched inside the same isolated registry, or they
// would be other instances than the ones `./index` sees.
function compose(os: 'ios' | 'web') {
  let composed!: { expo: jest.Mock; tauri: jest.Mock; repository: { load(): Promise<unknown> } };
  jest.isolateModules(() => {
    jest.replaceProperty(require('react-native').Platform, 'OS', os);
    composed = {
      expo: require('./expo-file-ops').createExpoFileOps,
      tauri: require('./tauri-file-ops').createTauriFileOps,
      repository: require('./index').notesRepository,
    };
  });
  return composed;
}

describe('the notes composition root', () => {
  afterEach(() => {
    delete marked.__TAURI_INTERNALS__;
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('keeps notes in the documents folder on a phone or tablet', () => {
    const { expo, tauri } = compose('ios');

    expect(expo).toHaveBeenCalledTimes(1);
    expect(tauri).not.toHaveBeenCalled();
  });

  it('keeps notes in the app data folder inside the desktop shell', () => {
    marked.__TAURI_INTERNALS__ = {};

    const { expo, tauri } = compose('web');

    expect(tauri).toHaveBeenCalledTimes(1);
    expect(expo).not.toHaveBeenCalled();
  });

  it('keeps nothing in a plain browser', async () => {
    const { expo, tauri, repository } = compose('web');

    expect(expo).not.toHaveBeenCalled();
    expect(tauri).not.toHaveBeenCalled();
    await expect(repository.load()).resolves.toMatchObject({ status: 'empty' });
  });
});
