import { RefreshControl, type ViewProps } from 'react-native';

import { Manuscript } from '@/constants/manuscript';

export type AppRefreshControlProps = Pick<ViewProps, 'children' | 'style'> & {
  refreshing: boolean;
  onRefresh: () => void;
  /** How far below the top of the scroll view the spinner starts, to clear what the system draws there. */
  offset: number;
};

/**
 * The pull-to-refresh spinner in the app's colours. iOS colours it with
 * `tintColor`; Android colours it with `colors` and sits the spinner on a
 * `progressBackgroundColor` disc. `progressViewOffset` moves it down on both.
 *
 * `children` and `style` are for the web, which draws no spinner but does wrap
 * the scroll view in whatever it is given as `refreshControl`: it clones that
 * element with the scroll view as its children. A control that does not pass
 * them on makes the whole list disappear there.
 */
export function AppRefreshControl({ refreshing, onRefresh, offset, ...viewProps }: AppRefreshControlProps) {
  return (
    <RefreshControl
      {...viewProps}
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={Manuscript.gold}
      colors={[Manuscript.gold]}
      progressBackgroundColor={Manuscript.backgroundSolid}
      progressViewOffset={offset}
    />
  );
}
