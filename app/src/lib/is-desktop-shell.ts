/**
 * True inside the Tauri desktop window. Tauri puts `__TAURI_INTERNALS__` on
 * `window` before the page's own scripts run; a browser, a phone, and the
 * static export (which runs in Node, with no `window` at all) do not have it.
 */
export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
