import { useIsFocused } from 'expo-router';

import { TodayView } from '@/components/today-view';
import { useRefreshShortcut } from '@/hooks/use-refresh-shortcut';
import { useTodayQuote } from '@/hooks/use-today-quote';

export default function TodayScreen() {
  const today = useTodayQuote();
  // Every tab stays mounted behind the one shown, so the shortcut must go to this
  // screen only while it is the one in front.
  const focused = useIsFocused();
  useRefreshShortcut(today.refresh, focused);

  return <TodayView {...today} />;
}
