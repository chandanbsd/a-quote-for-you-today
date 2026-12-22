export type TodayQuote = {
  id: number;
  /** Absent when the API predates quote uuids. */
  uuid?: string;
  text: string;
  author: string | null;
  image_url: string | null;
  /** The owner's hand-written tags, lower case. Absent when the API predates themes; `[]` when a quote has none. */
  themes?: string[];
};

export type HistoryItem = {
  id: number;
  /** Absent when the API predates quote uuids. */
  uuid?: string;
  text: string;
  author: string | null;
  image_url: string | null;
  published_on: string;
  /** The owner's hand-written tags, lower case. Absent when the API predates themes; `[]` when a quote has none. */
  themes?: string[];
};

export type HistoryPage = {
  items: HistoryItem[];
  next_cursor: string | null;
};
