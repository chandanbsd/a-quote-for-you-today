import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { Manuscript } from '@/constants/manuscript';
import { philosopherSupportedHere } from '@/lib/philosopher/availability';

export default function AppTabs() {
  return (
    <NativeTabs
      backgroundColor={Manuscript.backgroundSolid}
      indicatorColor={Manuscript.cardBackground}
      tintColor={Manuscript.gold}
      labelStyle={{ selected: { color: Manuscript.gold } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="sun.max.fill" md="wb_sunny" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="history">
        <NativeTabs.Trigger.Label>History</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="history" />
      </NativeTabs.Trigger>

      {/* On iPhone and iPad only: the chatbot's only model is the one the operating system provides. */}
      <NativeTabs.Trigger name="philosopher" hidden={!philosopherSupportedHere()}>
        <NativeTabs.Trigger.Label>Philosopher</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" md="forum" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="notes">
        <NativeTabs.Trigger.Label>Notes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="note.text" md="edit_note" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
