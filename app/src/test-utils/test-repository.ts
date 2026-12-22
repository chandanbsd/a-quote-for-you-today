import { createNotesFileStore } from '@/lib/notes/notes-file-store';
import { createNotesRepository } from '@/lib/notes/notes-repository';

import { createMemoryFileOps } from './memory-file-ops';

const DEFAULT_NOW = new Date('2026-10-11T09:00:00.000Z');

export function createTestRepository(
  options: { initialFiles?: Record<string, string>; now?: () => Date } = {}
) {
  const ops = createMemoryFileOps(options.initialFiles);
  const store = createNotesFileStore(ops);
  const repository = createNotesRepository({
    store,
    now: options.now ?? (() => DEFAULT_NOW),
    debounceMs: 600,
  });
  return { ops, store, repository };
}
