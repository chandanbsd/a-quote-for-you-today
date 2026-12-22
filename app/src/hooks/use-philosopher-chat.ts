import { useCallback, useRef, useState } from 'react';

import { classifyRequest } from '@/lib/philosopher/classify-request';
import type { Classification } from '@/lib/philosopher/classifier';
import { composeReply, type Library } from '@/lib/philosopher/compose-reply';
import { greeting } from '@/lib/philosopher/persona';
import type { HistoryItem } from '@/types/quote';

/** One line of the conversation. The philosopher's may carry quotes, shown under its words. */
export type ChatMessage =
  | { id: number; from: 'person'; text: string }
  | { id: number; from: 'philosopher'; text: string; quotes: HistoryItem[] };

/**
 * The conversation with the Weeping Philosopher: what was said, whether an answer is
 * on its way, and `send`. It holds the messages in memory only, so they are gone when
 * the app closes (nothing is stored, and so nothing needs a privacy answer). All the
 * thinking is in `composeReply`; this hook keeps the list.
 *
 * The library is passed in, and the chat answers from it as it is when a request is
 * sent. `classify` is the function that picks a theme, and defaults to the real one
 * (the on-device model, then the keyword matcher).
 */
export function usePhilosopherChat({
  library,
  classify = classifyRequest,
}: {
  library: Library;
  classify?: (request: string, themes: string[]) => Promise<Classification>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: 0, from: 'philosopher', text: greeting(), quotes: [] },
  ]);
  const [thinking, setThinking] = useState(false);
  // Refs, not state: the next id and the turn are read at once by the next call to
  // `send`, before React has rendered, and changing them must not render anything.
  const nextId = useRef(1);
  const turns = useRef(0);
  // One request at a time. The screen also disables its button while `thinking`, but
  // two quick presses can both get past a button before the first render.
  const busy = useRef(false);

  const send = useCallback(
    async (text: string) => {
      const request = text.trim();
      if (request === '' || busy.current) return;
      busy.current = true;
      setThinking(true);
      // The id is taken here and not inside the updater, which React may run twice.
      const personId = nextId.current++;
      setMessages((current) => [...current, { id: personId, from: 'person', text: request }]);
      try {
        const reply = await composeReply({ request, library, classify, turn: ++turns.current });
        const replyId = nextId.current++;
        setMessages((current) => [...current, { id: replyId, from: 'philosopher', ...reply }]);
      } finally {
        busy.current = false;
        setThinking(false);
      }
    },
    [library, classify]
  );

  return { messages, thinking, send };
}
