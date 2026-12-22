import { useState } from 'react';

import { EmptyDetail } from '@/components/empty-detail';
import { NoteDetail } from '@/components/note-detail';
import { NotesListView } from '@/components/notes-list-view';
import { SplitView } from '@/components/split-view';
import { useIsWide } from '@/hooks/use-is-wide';
import type { Note } from '@/lib/notes/notes-core';

export type NotesBrowserProps = {
  notes: readonly Note[];
  /** Called with a note's quote uuid when the window is too narrow for two panes. */
  onOpenNarrow: (quoteUuid: string) => void;
  onExport: () => void;
  onImport: () => void;
};

/**
 * The Notes tab: just the list on a narrow window (choosing a note opens it
 * as a separate screen, as before), and the list beside the editor on a wide
 * one. Which note is open is local state; nothing about the route changes.
 */
export function NotesBrowser({ notes, onOpenNarrow, onExport, onImport }: NotesBrowserProps) {
  const isWide = useIsWide();
  const [selectedUuid, setSelectedUuid] = useState<string | undefined>(undefined);

  const list = (
    <NotesListView
      notes={notes}
      selectedUuid={isWide ? selectedUuid : undefined}
      onOpen={isWide ? setSelectedUuid : onOpenNarrow}
      onExport={onExport}
      onImport={onImport}
    />
  );

  // Always a SplitView, with no detail on a narrow window: the list then stays
  // mounted (and keeps its scroll position) when the window crosses the
  // breakpoint, instead of being rebuilt inside a different parent.
  let detail = null;
  if (isWide) {
    detail =
      selectedUuid === undefined ? (
        <EmptyDetail message="Choose a note to read or edit it." />
      ) : (
        // `key` resets the detail's state when another note is chosen.
        <NoteDetail
          key={selectedUuid}
          uuid={selectedUuid}
          embedded
          onClose={() => setSelectedUuid(undefined)}
        />
      );
  }

  return <SplitView list={list} detail={detail} />;
}
