import {
  EBGaramond_400Regular,
  EBGaramond_500Medium,
  EBGaramond_600SemiBold,
  useFonts,
} from '@expo-google-fonts/eb-garamond';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { Manuscript } from '@/constants/manuscript';
import { useFlushNotesOnClose } from '@/hooks/use-flush-notes-on-close';
import { fontsAllowRender } from '@/lib/fonts-allow-render';
import { notesRepository } from '@/lib/notes';
import { NotesProvider } from '@/lib/notes/notes-context';
import { showAlert } from '@/lib/show-alert';

SplashScreen.preventAutoHideAsync();

// The Illuminated Manuscript palette is fixed, not adaptive to system
// light/dark mode (see the plan's Global Constraints), so the navigation
// theme is built once from DarkTheme with its background pinned to the
// product's dark backdrop color — this is what's visible during the
// Stack's push/pop transition to /quote/[id].
const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: Manuscript.backgroundSolid },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    EBGaramond_400Regular,
    EBGaramond_500Medium,
    EBGaramond_600SemiBold,
  });
  const [notesLoaded, setNotesLoaded] = useState(false);

  useFlushNotesOnClose(notesRepository);

  useEffect(() => {
    let active = true;
    notesRepository
      .load()
      .then((report) => {
        if (report.status === 'unreadable') {
          showAlert(
            "Couldn't read your saved notes",
            'A copy of the unreadable file was kept. You can import a backup from the Notes tab.'
          );
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setNotesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!fontsAllowRender({ fontsLoaded, fontError }) || !notesLoaded) {
    return null;
  }

  return (
    <NotesProvider repository={notesRepository}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="light" />
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="quote/[id]" />
          <Stack.Screen name="note/[uuid]" />
        </Stack>
      </ThemeProvider>
    </NotesProvider>
  );
}
