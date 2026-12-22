import { Image as ExpoImage } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { Manuscript } from '@/constants/manuscript';

const FEATHER = require('@/assets/images/feather.svg');

export type NoteButtonProps = {
  hasNote: boolean;
  onPress: () => void;
};

/** The translucent feather button that reveals the notes area. */
export function NoteButton({ hasNote, onPress }: NoteButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Write a note"
      onPress={onPress}
      hitSlop={8}
      style={styles.circle}>
      <ExpoImage source={FEATHER} tintColor={Manuscript.gold} contentFit="contain" style={styles.icon} />
      {hasNote && <View testID="note-dot" style={styles.dot} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: 22,
    height: 22,
  },
  dot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Manuscript.gold,
  },
});
