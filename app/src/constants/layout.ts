/** Window width, in points, at which list-and-detail screens show both panes. */
export const WIDE_BREAKPOINT = 900;

/** The widest that readable content (quote text, cards, the notepad) is allowed to get. */
export const CONTENT_COLUMN_MAX_WIDTH = 720;

/** Width of the list pane when a list and its detail sit side by side. */
export const LIST_PANE_WIDTH = 360;

/**
 * Room, in points, kept free at the top of a floating iPad window. iPadOS draws
 * its window controls (close, minimize, maximize) over the top-left corner of
 * the window, about 21 points in from the edge and 43 points down, and it does
 * not include them in the safe area. A little under this much clears them.
 */
export const WINDOW_CONTROLS_CLEARANCE = 48;
