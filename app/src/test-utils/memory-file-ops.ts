import type { FileOps } from '@/lib/notes/notes-file-store';

type Operation = 'read' | 'write' | 'move' | 'exists';

export type MemoryFileOps = FileOps & {
  /** Current files by name. */
  files: Map<string, string>;
  /** Make the next matching operation reject. For `move`, `name` is the source. */
  failNext(operation: Operation, name?: string): void;
  /** Make the next matching operation wait until `release()` is called. */
  hold(operation: Operation, name?: string): { release(): void };
};

export function createMemoryFileOps(initial: Record<string, string> = {}): MemoryFileOps {
  const files = new Map<string, string>(Object.entries(initial));
  const failures: { operation: Operation; name?: string }[] = [];
  const holds: { operation: Operation; name?: string; gate: Promise<void> }[] = [];

  const matches = (
    entry: { operation: Operation; name?: string },
    operation: Operation,
    name: string
  ) => entry.operation === operation && (entry.name === undefined || entry.name === name);

  async function intercept(operation: Operation, name: string): Promise<void> {
    const holdIndex = holds.findIndex((entry) => matches(entry, operation, name));
    if (holdIndex >= 0) {
      const [held] = holds.splice(holdIndex, 1);
      await held.gate;
    }
    const failIndex = failures.findIndex((entry) => matches(entry, operation, name));
    if (failIndex >= 0) {
      failures.splice(failIndex, 1);
      throw new Error(`injected ${operation} failure for ${name}`);
    }
  }

  return {
    files,
    failNext(operation, name) {
      failures.push({ operation, name });
    },
    hold(operation, name) {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.push({ operation, name, gate });
      return { release };
    },
    async read(name) {
      await intercept('read', name);
      return files.get(name) ?? null;
    },
    async write(name, content) {
      await intercept('write', name);
      files.set(name, content);
    },
    async move(from, to) {
      await intercept('move', from);
      const content = files.get(from);
      if (content === undefined) throw new Error(`cannot move missing file ${from}`);
      files.set(to, content);
      files.delete(from);
    },
    async exists(name) {
      await intercept('exists', name);
      return files.has(name);
    },
  };
}
