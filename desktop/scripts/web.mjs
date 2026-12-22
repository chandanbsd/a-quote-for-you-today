// Starts or exports the Expo web app for the Tauri shell:
//
//   node scripts/web.mjs dev     the dev server the window points at during `npm run dev`
//   node scripts/web.mjs export  the static files `npm run build` packs into the app
//
// It is a script, not a one-line npm command, because it has to set environment
// variables and those are written differently in every shell.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const appDirectory = fileURLToPath(new URL('../../app/', import.meta.url));
const DEV_PORT = '8081';
// On Windows `npx` is a .cmd file, which needs a shell to be found.
const useShell = process.platform === 'win32';
const mode = process.argv[2];

if (mode === 'dev') {
  // BROWSER=none: the shell is the window, so do not open a second one in a browser.
  const server = spawn('npx', ['expo', 'start', '--web', '--port', DEV_PORT], {
    cwd: appDirectory,
    stdio: 'inherit',
    shell: useShell,
    env: { ...process.env, BROWSER: 'none' },
  });
  server.on('exit', (code) => process.exit(code ?? 0));
} else if (mode === 'export') {
  // The address is baked into the files at export time. Falling back to the
  // developer's localhost default would ship an app that cannot reach the API.
  if (!process.env.EXPO_PUBLIC_API_BASE_URL) {
    console.error(
      'Set EXPO_PUBLIC_API_BASE_URL to the API origin before building, for example:\n' +
        '  EXPO_PUBLIC_API_BASE_URL=https://my-quote-for-you-today.bsdc.dev npm run build'
    );
    process.exit(1);
  }
  const result = spawnSync('npx', ['expo', 'export', '--platform', 'web'], {
    cwd: appDirectory,
    stdio: 'inherit',
    shell: useShell,
  });
  process.exit(result.status ?? 1);
} else {
  console.error('Usage: node scripts/web.mjs dev|export');
  process.exit(1);
}
