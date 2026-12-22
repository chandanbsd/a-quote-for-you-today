/**
 * Where a refresh stands: nothing is happening, a request is out, or the last
 * one failed and the screen is still showing what it had.
 */
export type RefreshStatus = 'idle' | 'refreshing' | 'failed';
