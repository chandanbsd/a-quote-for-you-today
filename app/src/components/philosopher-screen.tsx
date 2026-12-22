import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { PhilosopherChat } from '@/components/philosopher-chat';
import { PhilosopherSettings } from '@/components/philosopher-settings';
import { useModelChoice } from '@/hooks/use-model-choice';
import { usePhilosopherChat } from '@/hooks/use-philosopher-chat';
import { useQuoteLibrary } from '@/hooks/use-quote-library';
import { resolveImageUrl } from '@/lib/api-client';
import { classifyRequestWith } from '@/lib/philosopher/classify-request';
import { describeModelChoice } from '@/lib/philosopher/model-choice';
import { listOllamaModels } from '@/lib/philosopher/ollama-classifier';
import type { HistoryItem } from '@/types/quote';

/**
 * The Weeping Philosopher tab: the library, the model the person chose, the conversation,
 * and the sheet where the model is chosen, put together. The route is a line that renders
 * this (a test cannot live under `src/app/`), so everything that can break is here.
 */
export function PhilosopherScreen() {
  const router = useRouter();
  const library = useQuoteLibrary();
  const { choice, saveFailed, setChoice } = useModelChoice();
  const [settingsOpen, setSettingsOpen] = useState(false);

  // A new classifier only when the choice changes, so a conversation does not rebuild one per render.
  const classify = useMemo(() => classifyRequestWith(choice), [choice]);
  const { messages, thinking, send } = usePhilosopherChat({ library, classify });

  const openQuote = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/quote/[id]',
        params: {
          id: String(item.id),
          uuid: item.uuid ?? '',
          text: item.text,
          author: item.author ?? '',
          imageUrl: resolveImageUrl(item.image_url) ?? '',
          publishedOn: item.published_on,
        },
      });
    },
    [router]
  );

  return (
    <>
      <PhilosopherChat
        messages={messages}
        thinking={thinking}
        onSend={send}
        onOpenQuote={openQuote}
        modelLabel={describeModelChoice(choice)}
        onOpenSettings={() => setSettingsOpen(true)}
        libraryStatus={library.status}
        onRetryLibrary={library.retry}
      />
      <PhilosopherSettings
        visible={settingsOpen}
        choice={choice}
        saveFailed={saveFailed}
        onChoose={setChoice}
        onClose={() => setSettingsOpen(false)}
        listModels={listOllamaModels}
      />
    </>
  );
}
