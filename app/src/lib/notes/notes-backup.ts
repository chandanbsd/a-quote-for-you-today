import { parseDocumentText, type MergeCounts, type RefusalReason } from './notes-core';
import type { NotesRepository } from './notes-repository';

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

/** The platform pieces export and import need, injected so the flow is testable. */
export type BackupDeps = {
  /** Writes a temporary file and returns its URI. */
  writeCacheFile(name: string, content: string): Promise<string>;
  isShareAvailable(): Promise<boolean>;
  share(uri: string): Promise<void>;
  pickJsonFile(): Promise<
    { canceled: true } | { canceled: false; size: number; text(): Promise<string> }
  >;
};

export function exportFileName(exportedAt: Date): string {
  return `my-quote-notes-${exportedAt.toISOString().slice(0, 10)}.json`;
}

export type ExportFailure = 'empty' | 'share-unavailable';

export type ExportOutcome = { ok: true; fileName: string } | { ok: false; reason: ExportFailure };

export async function exportNotes(
  repository: NotesRepository,
  deps: BackupDeps
): Promise<ExportOutcome> {
  // Include edits still waiting for the autosave debounce.
  await repository.flush();
  const document = repository.exportDocument();

  if (document.notes.length === 0) return { ok: false, reason: 'empty' };
  if (!(await deps.isShareAvailable())) return { ok: false, reason: 'share-unavailable' };

  const fileName = exportFileName(new Date(document.exportedAt));
  const uri = await deps.writeCacheFile(fileName, JSON.stringify(document, null, 2));
  await deps.share(uri);
  return { ok: true, fileName };
}

export type ImportFailure = RefusalReason | 'too-large' | 'unreadable-file' | 'save-failed';

export type ImportOutcome =
  | { ok: true; summary: MergeCounts }
  | { ok: false; reason: 'canceled' }
  | { ok: false; reason: ImportFailure };

export async function importNotes(
  repository: NotesRepository,
  deps: BackupDeps
): Promise<ImportOutcome> {
  const picked = await deps.pickJsonFile();
  if (picked.canceled) return { ok: false, reason: 'canceled' };
  if (picked.size > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large' };

  let text: string;
  try {
    text = await picked.text();
  } catch {
    return { ok: false, reason: 'unreadable-file' };
  }

  const parsed = parseDocumentText(text);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };

  try {
    const summary = await repository.importDocument(parsed.document, parsed.skipped);
    return { ok: true, summary };
  } catch {
    return { ok: false, reason: 'save-failed' };
  }
}

const IMPORT_FAILURE_MESSAGES: Record<ImportFailure, string> = {
  'not-json': "That file isn't valid JSON, so it can't be a notes backup.",
  'not-an-object': "That file doesn't look like a notes backup.",
  'wrong-app': "That file wasn't exported from this app.",
  'bad-version': "That file's format version isn't recognised.",
  'newer-version':
    'That backup was made by a newer version of the app. Update the app and try again.',
  'bad-notes': "That file doesn't contain a list of notes.",
  'invalid-entry': 'That file contains entries that could not be read.',
  'too-large': 'That file is larger than 10 MB, which is more than a notes backup should be.',
  'unreadable-file': "That file couldn't be read.",
  'save-failed': "The notes couldn't be saved, so nothing was changed.",
};

export function describeImportFailure(reason: ImportFailure): string {
  return IMPORT_FAILURE_MESSAGES[reason];
}

export function describeExportFailure(reason: ExportFailure): string {
  return reason === 'empty'
    ? "You don't have any notes to export yet."
    : "Sharing isn't available on this device.";
}

export function formatImportSummary(counts: MergeCounts): string {
  return `${counts.added} added · ${counts.updated} updated · ${counts.unchanged} unchanged · ${counts.skipped} skipped`;
}
