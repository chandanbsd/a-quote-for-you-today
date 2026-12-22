import { QuoteBackdrop } from '@/components/quote-backdrop';
import { QuoteWithNotes } from '@/components/quote-with-notes';
import { notesAvailable } from '@/lib/notes/availability';

export type QuoteDetailProps = {
  text: string;
  author: string | null;
  imageUrl: string | null;
  /** Absent for an API that predates quote uuids; notes are then unavailable. */
  uuid: string | null | undefined;
  publishedOn: string | null;
  /** Leave room in the sticky quote for a back button floated over the screen. */
  reserveBackButton?: boolean;
  /** Pull down to refresh, on the layout with a notes area (the only one that always scrolls). */
  onRefresh?: () => void;
  refreshing?: boolean;
};

/** One quote full-size: with its notes area when notes are available, otherwise just the quote. */
export function QuoteDetail({
  text,
  author,
  imageUrl,
  uuid,
  publishedOn,
  reserveBackButton = false,
  onRefresh,
  refreshing,
}: QuoteDetailProps) {
  if (notesAvailable(uuid)) {
    return (
      <QuoteWithNotes
        quote={{ uuid, text, author, publishedOn }}
        imageUrl={imageUrl}
        reserveBackButton={reserveBackButton}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
    );
  }

  return <QuoteBackdrop text={text} author={author} imageUrl={imageUrl} />;
}
