import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { HistoryCard } from '@/components/history-card';
import { ThemedText } from '@/components/themed-text';
import { CONTENT_COLUMN_MAX_WIDTH } from '@/constants/layout';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { BottomTabInset, Spacing } from '@/constants/theme';
import type { ChatMessage } from '@/hooks/use-philosopher-chat';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import { useTopInset } from '@/hooks/use-top-inset';
import { resolveImageUrl } from '@/lib/api-client';
import { scrollListToEnd } from '@/lib/scroll-list-to-end';
import type { HistoryItem } from '@/types/quote';

const STAGGER_STEP_MS = 60;

export type PhilosopherChatProps = {
  messages: ChatMessage[];
  /** An answer is on its way. */
  thinking: boolean;
  onSend: (text: string) => void;
  /** A quote under an answer was pressed. */
  onOpenQuote: (item: HistoryItem) => void;
  /** Which model answers, in a few words (shown under the title). */
  modelLabel: string;
  onOpenSettings: () => void;
  libraryStatus: 'loading' | 'ready' | 'error';
  onRetryLibrary: () => void;
};

/** The chat with the Weeping Philosopher. Takes plain props so it can be tested; `PhilosopherScreen` gives it the real ones. */
export function PhilosopherChat({
  messages,
  thinking,
  onSend,
  onOpenQuote,
  modelLabel,
  onOpenSettings,
  libraryStatus,
  onRetryLibrary,
}: PhilosopherChatProps) {
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [draft, setDraft] = useState('');
  const keyboardVisible = useKeyboardVisible();
  const topInset = useTopInset();
  const canSend = !thinking && draft.trim() !== '';

  function send() {
    if (!canSend) return;
    onSend(draft);
    setDraft('');
  }

  return (
    <KeyboardAvoidingView style={styles.fill} behavior="padding">
      <View style={[styles.header, { paddingTop: topInset + Spacing.two }]}>
        <ThemedText style={styles.title}>The Weeping Philosopher</ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose a model"
          onPress={onOpenSettings}
          hitSlop={Spacing.two}
          style={styles.modelButton}>
          <ThemedText style={styles.modelLabel}>{modelLabel}</ThemedText>
          <SymbolView tintColor={Manuscript.sage} name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={12} />
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={messages}
        keyExtractor={(message) => String(message.id)}
        renderItem={({ item }) => <MessageRow message={item} onOpenQuote={onOpenQuote} />}
        // Not `inverted`: History found that it tints every row on this setup, and a plain
        // list that scrolls to its end when it grows does the same without that.
        onContentSizeChange={() => scrollListToEnd(listRef.current)}
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          thinking ? (
            <View testID="philosopher-thinking" style={styles.thinking}>
              <ActivityIndicator color={Manuscript.gold} />
            </View>
          ) : null
        }
      />

      {libraryStatus === 'error' && (
        <View style={styles.libraryProblem}>
          <ThemedText style={styles.libraryProblemText}>The archive would not open.</ThemedText>
          <Pressable onPress={onRetryLibrary}>
            <ThemedText style={styles.retry}>Try again.</ThemedText>
          </Pressable>
        </View>
      )}

      <View style={[styles.composer, { paddingBottom: keyboardVisible ? Spacing.two : BottomTabInset + Spacing.two }]}>
        <TextInput
          accessibilityLabel="Ask the philosopher"
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask for quotes on a theme, or by an author"
          placeholderTextColor={Manuscript.sage}
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={send}
          maxLength={300}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={send}
          style={[styles.send, !canSend && styles.sendDisabled]}>
          <SymbolView tintColor={Manuscript.backgroundSolid} name={{ ios: 'arrow.up', android: 'send', web: 'send' }} size={18} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function MessageRow({ message, onOpenQuote }: { message: ChatMessage; onOpenQuote: (item: HistoryItem) => void }) {
  if (message.from === 'person') {
    return (
      <View style={styles.personRow}>
        <View style={styles.personBubble}>
          <ThemedText style={styles.personText}>{message.text}</ThemedText>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.philosopherRow}>
      <ThemedText style={styles.philosopherText}>{message.text}</ThemedText>
      {message.quotes.map((quote, index) => (
        <HistoryCard
          key={quote.id}
          item={quote}
          imageUrl={resolveImageUrl(quote.image_url)}
          highlighted={false}
          entranceDelay={index * STAGGER_STEP_MS}
          onPress={() => onOpenQuote(quote)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  header: {
    alignItems: 'center',
    gap: Spacing.half,
    paddingBottom: Spacing.two,
  },
  title: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 20,
    color: Manuscript.gold,
  },
  modelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  modelLabel: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 13,
    color: Manuscript.sage,
  },
  list: {
    flex: 1,
  },
  listContent: {
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  personRow: {
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.three,
  },
  personBubble: {
    maxWidth: '85%',
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
    backgroundColor: Manuscript.cardBackground,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  personText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 17,
    lineHeight: 24,
    color: Manuscript.ivory,
  },
  philosopherRow: {
    gap: Spacing.two,
  },
  philosopherText: {
    fontFamily: ManuscriptFonts.regular,
    fontStyle: 'italic',
    fontSize: 18,
    lineHeight: 26,
    color: Manuscript.ivory,
    paddingHorizontal: Spacing.three,
  },
  thinking: {
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  libraryProblem: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  libraryProblemText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    color: Manuscript.sage,
  },
  retry: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 14,
    color: Manuscript.gold,
    textDecorationLine: 'underline',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
    backgroundColor: Manuscript.cardBackground,
    paddingHorizontal: Spacing.three,
    fontFamily: ManuscriptFonts.regular,
    fontSize: 17,
    color: Manuscript.ivory,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Manuscript.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.4,
  },
});
