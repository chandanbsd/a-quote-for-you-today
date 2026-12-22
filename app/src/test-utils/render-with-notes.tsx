import { render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { NotesProvider } from '@/lib/notes/notes-context';
import type { NotesRepository } from '@/lib/notes/notes-repository';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/**
 * Renders `ui` the way the app does: inside safe-area metrics and a notes
 * provider. `topInset` replaces the default top safe-area inset.
 */
export function renderWithNotes(
  ui: ReactElement,
  repository: NotesRepository,
  { topInset }: { topInset?: number } = {}
) {
  const metrics =
    topInset === undefined ? METRICS : { ...METRICS, insets: { ...METRICS.insets, top: topInset } };

  // As the `wrapper` option, not wrapped around `ui` by hand, so that a test can
  // call the result's `rerender(<Other />)` and still be inside the providers.
  function Providers({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <NotesProvider repository={repository}>{children}</NotesProvider>
      </SafeAreaProvider>
    );
  }

  return render(ui, { wrapper: Providers });
}
