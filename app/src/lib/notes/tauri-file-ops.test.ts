import { BaseDirectory, mkdirCalls, resetFakeTauriFs } from '@/test-utils/fake-tauri-fs';

import { describeNotesFileStore } from './notes-file-store.contract';
import { createTauriFileOps } from './tauri-file-ops';

jest.mock('@tauri-apps/plugin-fs', () => require('@/test-utils/fake-tauri-fs'));

// The same safe-write suite the phone adapter's in-memory twin passes.
describeNotesFileStore('the Tauri adapter', (initial) => {
  const fake = resetFakeTauriFs(initial);
  return { ...createTauriFileOps(), files: fake.files, failNext: fake.failNext, hold: fake.hold };
});

describe('createTauriFileOps', () => {
  beforeEach(() => {
    resetFakeTauriFs();
  });

  it('reads a file that is not there as null instead of rejecting', async () => {
    await expect(createTauriFileOps().read('notes.json')).resolves.toBeNull();
  });

  it('creates the notes folder, parents included, before it writes into it', async () => {
    const fake = resetFakeTauriFs();

    await createTauriFileOps().write('notes.json.tmp', '{}');

    expect(mkdirCalls).toEqual([
      { path: 'quote-notes', options: { baseDir: BaseDirectory.AppData, recursive: true } },
    ]);
    expect(fake.files.get('notes.json.tmp')).toBe('{}');
  });

  it('keeps every file under the notes folder, so the capability scope can stay that narrow', async () => {
    const fake = resetFakeTauriFs();
    const ops = createTauriFileOps();

    await ops.write('a.json', 'A');
    await ops.move('a.json', 'b.json');

    // The fake throws for any path outside quote-notes/, so reaching here means none was used.
    expect([...fake.files.keys()]).toEqual(['b.json']);
  });
});
