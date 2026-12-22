import { StyleSheet, View, type ViewProps } from 'react-native';

import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';

/**
 * Keeps readable content from stretching across a wide window: full width up
 * to a maximum, then centered. Backgrounds stay outside it so they remain
 * full-bleed.
 */
export function ContentColumn({ style, ...rest }: ViewProps) {
  return <View {...rest} style={[styles.column, style]} />;
}

const styles = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
  },
});
