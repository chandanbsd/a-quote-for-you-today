import { useLocalSearchParams, useRouter } from 'expo-router';

import { NoteDetail } from '@/components/note-detail';

/** Opened from the Notes tab: one note on its own. */
export default function NoteScreen() {
  const { uuid } = useLocalSearchParams<{ uuid?: string }>();
  const router = useRouter();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/notes'));

  return <NoteDetail uuid={uuid} onClose={goBack} />;
}
