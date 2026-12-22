// A stand-in for `@tauri-apps/plugin-fs`, backed by the in-memory file operations,
// so the Tauri adapter can be tested without a window. Use it with:
//
//   jest.mock('@tauri-apps/plugin-fs', () => require('@/test-utils/fake-tauri-fs'));
import { createMemoryFileOps, type MemoryFileOps } from './memory-file-ops';

const NOTES_DIRECTORY = 'quote-notes/';

let backing: MemoryFileOps = createMemoryFileOps();

/** Every `mkdir` the adapter asked for, oldest first. */
export const mkdirCalls: { path: string; options: unknown }[] = [];

/** Starts a fresh fake notes folder and returns its in-memory files, for tests to fill and inspect. */
export function resetFakeTauriFs(initial: Record<string, string> = {}): MemoryFileOps {
  backing = createMemoryFileOps(initial);
  mkdirCalls.length = 0;
  return backing;
}

// The real plugin refuses a path outside the scope in the capability file. The
// fake refuses anything outside the notes folder, which is the same promise.
function nameOf(path: string): string {
  if (!path.startsWith(NOTES_DIRECTORY)) throw new Error(`forbidden path: ${path}`);
  return path.slice(NOTES_DIRECTORY.length);
}

export const BaseDirectory = { AppData: 14 } as const;

export async function exists(path: string): Promise<boolean> {
  return backing.exists(nameOf(path));
}

// Like the real plugin, reading a missing file rejects instead of returning null.
export async function readTextFile(path: string): Promise<string> {
  const text = await backing.read(nameOf(path));
  if (text === null) throw new Error(`No such file: ${path}`);
  return text;
}

export async function writeTextFile(path: string, content: string): Promise<void> {
  await backing.write(nameOf(path), content);
}

export async function mkdir(path: string, options?: unknown): Promise<void> {
  mkdirCalls.push({ path, options });
}

export async function rename(from: string, to: string): Promise<void> {
  await backing.move(nameOf(from), nameOf(to));
}
