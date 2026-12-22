import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps, TabListProps } from 'expo-router/ui';
import { Pressable, View, StyleSheet } from 'react-native';

import { ThemedText } from './themed-text';

import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useIsDesktopShell } from '@/hooks/use-is-desktop-shell';

export default function AppTabs() {
  // Notes are kept on the device, so only the desktop shell lists them. A plain
  // browser has nowhere to keep them.
  const showNotes = useIsDesktopShell();

  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Today</TabButton>
          </TabTrigger>
          <TabTrigger name="history" href="/history" asChild>
            <TabButton>History</TabButton>
          </TabTrigger>
          {showNotes && (
            <TabTrigger name="notes" href="/notes" asChild>
              <TabButton>Notes</TabButton>
            </TabTrigger>
          )}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  return (
    <Pressable {...props} style={({ pressed }) => pressed && styles.pressed}>
      <View style={[styles.tabButtonView, isFocused && styles.tabButtonViewFocused]}>
        <ThemedText style={[styles.tabLabel, isFocused && styles.tabLabelFocused]}>{children}</ThemedText>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  return (
    // The strip spans the whole width, so that the pill sits in the middle, and it
    // lies over the top of every screen. `box-none` lets a click on its empty parts
    // fall through to what is under it (a refresh button in the corner); the pill
    // takes its own clicks as usual.
    <View {...props} testID="tab-list-strip" pointerEvents="box-none" style={styles.tabListContainer}>
      <View testID="tab-list-pill" style={styles.innerContainer}>
        {props.children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    backgroundColor: Manuscript.backgroundSolid,
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    maxWidth: MaxContentWidth,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  tabButtonViewFocused: {
    backgroundColor: Manuscript.cardBackground,
  },
  tabLabel: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    color: Manuscript.sage,
  },
  tabLabelFocused: {
    fontFamily: ManuscriptFonts.semiBold,
    color: Manuscript.gold,
  },
});
