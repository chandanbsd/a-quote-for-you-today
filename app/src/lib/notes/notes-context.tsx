import { createContext, useContext, type ReactNode } from 'react';

import type { NotesRepository } from './notes-repository';

const NotesContext = createContext<NotesRepository | null>(null);

export function NotesProvider({
  repository,
  children,
}: {
  repository: NotesRepository;
  children: ReactNode;
}) {
  return <NotesContext.Provider value={repository}>{children}</NotesContext.Provider>;
}

export function useNotesRepository(): NotesRepository {
  const repository = useContext(NotesContext);
  if (repository === null) {
    throw new Error('useNotesRepository must be used inside <NotesProvider>');
  }
  return repository;
}
