import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { LIST_PANE_WIDTH } from '@/constants/layout';
import { Manuscript } from '@/constants/manuscript';

/**
 * A list, with a detail pane beside it when there is one.
 *
 * With `detail` set, the list gets a fixed-width pane and the detail fills the
 * rest. With `detail` null the list fills the width on its own. Either way the
 * list sits at the same place in the tree, so a window that crosses the
 * breakpoint does not tear the list down and rebuild it (which would lose its
 * scroll position and restart any paging).
 */
export function SplitView({ list, detail }: { list: ReactNode; detail: ReactNode | null }) {
  const sideBySide = detail !== null;

  return (
    <View style={styles.row}>
      <View testID="split-list" style={sideBySide ? styles.listPane : styles.listAlone}>
        {list}
      </View>
      {sideBySide && <View style={styles.divider} />}
      {sideBySide && (
        <View testID="split-detail" style={styles.detail}>
          {detail}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: Manuscript.backgroundSolid,
  },
  listPane: {
    width: LIST_PANE_WIDTH,
  },
  listAlone: {
    flex: 1,
  },
  divider: {
    width: 1,
    backgroundColor: Manuscript.cardBorder,
  },
  detail: {
    flex: 1,
  },
});
