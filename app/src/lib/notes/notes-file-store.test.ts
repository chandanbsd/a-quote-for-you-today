import { createMemoryFileOps } from '@/test-utils/memory-file-ops';

import { describeNotesFileStore } from './notes-file-store.contract';

describeNotesFileStore('in-memory file operations', createMemoryFileOps);
