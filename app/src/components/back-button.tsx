import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { Manuscript } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { useTopInset } from '@/hooks/use-top-inset';

/** The translucent circular back button floated over a full-bleed quote. */
export function BackButton({ onPress }: { onPress: () => void }) {
  // Below the status bar, and in a floating iPad window below its window controls.
  const topInset = useTopInset();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={[styles.button, { top: topInset + Spacing.two }]}
      hitSlop={Spacing.two}>
      <SymbolView
        tintColor={Manuscript.ivory}
        name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
        size={20}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: Spacing.three,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
