import { Redirect } from 'expo-router';

import { PhilosopherScreen } from '@/components/philosopher-screen';
import { philosopherSupportedHere } from '@/lib/philosopher/availability';

// A route cannot be tested here (a test file under `src/app/` becomes a screen), so it is
// one line of wiring. The web and Android have no tab for it, and a link that reaches it
// there goes to Today.
export default function PhilosopherRoute() {
  if (!philosopherSupportedHere()) return <Redirect href="/" />;
  return <PhilosopherScreen />;
}
