import { readdirSync, readFileSync, statSync } from 'fs';
import { basename, join, sep } from 'path';

const SRC = join(__dirname, '..');

// Any way of pulling in a Tauri package: `from '...'`, a bare `import '...'`, a
// dynamic `import('...')` or a `require('...')`.
const IMPORTS_TAURI = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]@tauri-apps\//;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('the Tauri boundary', () => {
  // Design decision D9: nothing in the app depends on Tauri beyond one small
  // adapter, so the shell can be replaced without touching a screen.
  it('keeps every import of @tauri-apps inside files named tauri-*', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => !file.includes(`${sep}test-utils${sep}`))
      .filter((file) => !basename(file).startsWith('tauri-'))
      .filter((file) => IMPORTS_TAURI.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(SRC.length + 1));

    expect(offenders).toEqual([]);
  });

  it('finds the adapter files it is guarding', () => {
    const adapters = sourceFiles(SRC)
      .filter((file) => basename(file).startsWith('tauri-') && !/\.test\./.test(file))
      .map((file) => basename(file));

    expect(adapters).toContain('tauri-file-ops.ts');
  });
});
