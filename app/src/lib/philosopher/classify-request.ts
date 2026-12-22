import { appleClassifier } from './apple-classifier';
import { classify, keywordClassifier, type Classification, type ThemeClassifier } from './classifier';
import { DEFAULT_MODEL_CHOICE, type ModelChoice } from './model-choice';
import { createOllamaClassifier } from './ollama-classifier';

/**
 * The model classifier for what the person chose: Apple's on the device (`null` off iOS,
 * where there is none), a server of their own, or none. The keyword matcher is not a
 * choice: it answers whenever the model cannot, and always answers when there is none.
 */
function modelFor(choice: ModelChoice): ThemeClassifier | null {
  switch (choice.kind) {
    case 'apple':
      return appleClassifier;
    case 'ollama':
      return createOllamaClassifier({ baseUrl: choice.baseUrl, model: choice.model });
    case 'keywords':
      return null;
  }
}

/**
 * `classify()` with the model the person chose and the keyword matcher. This is the one
 * place the classifiers are joined to a choice, so the chat takes a plain function, and a
 * test can hand it a fake.
 */
export function classifyRequestWith(choice: ModelChoice): (request: string, themes: string[]) => Promise<Classification> {
  const classifiers = { model: modelFor(choice), keyword: keywordClassifier };
  return (request, themes) => classify(request, themes, classifiers);
}

/** What a person who has chosen nothing gets (Apple's model where there is one). */
export const classifyRequest = (request: string, themes: string[]): Promise<Classification> =>
  classifyRequestWith(DEFAULT_MODEL_CHOICE)(request, themes);
