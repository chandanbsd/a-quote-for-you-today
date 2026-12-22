import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_MODEL_CHOICE, type ModelChoice } from '@/lib/philosopher/model-choice';
import { modelChoiceStore } from '@/lib/philosopher/model-choice-file';

type Store = { load(): Promise<ModelChoice>; save(choice: ModelChoice): Promise<void> };

/**
 * The model the person chose for the chatbot, kept across launches. It starts as the
 * default and becomes the saved choice when that has been read, so a screen can draw
 * before the file does. A choice made in that moment is kept, not overwritten by the file
 * arriving. A choice that could not be saved still applies until the app closes, and
 * `saveFailed` says so.
 *
 * `store` is the app's own unless a test passes one.
 */
export function useModelChoice(store: Store = modelChoiceStore()) {
  const [choice, setChoiceState] = useState<ModelChoice>(DEFAULT_MODEL_CHOICE);
  const [loaded, setLoaded] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // Set when the person chooses before the saved choice has been read.
  const chosen = useRef(false);

  useEffect(() => {
    // No guard for a screen that has gone: React ignores a state update after unmount.
    store.load().then((saved) => {
      if (!chosen.current) setChoiceState(saved);
      setLoaded(true);
    });
  }, [store]);

  const setChoice = useCallback(
    (next: ModelChoice) => {
      chosen.current = true;
      setChoiceState(next);
      setSaveFailed(false);
      store.save(next).catch(() => setSaveFailed(true));
    },
    [store]
  );

  return { choice, loaded, saveFailed, setChoice };
}
