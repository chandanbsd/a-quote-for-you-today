import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Manuscript, ManuscriptFonts } from '@/constants/manuscript';
import { Spacing } from '@/constants/theme';
import { parseOllamaAddress, type ModelChoice } from '@/lib/philosopher/model-choice';

const DEFAULT_ADDRESS = 'localhost:11434';

/** The address field for a choice: a model of one's own shows its server, and any other the usual one. */
const addressOf = (choice: ModelChoice) => (choice.kind === 'ollama' ? choice.baseUrl : DEFAULT_ADDRESS);
const modelOf = (choice: ModelChoice) => (choice.kind === 'ollama' ? choice.model : '');

export type PhilosopherSettingsProps = {
  visible: boolean;
  /** The choice in force. */
  choice: ModelChoice;
  /** The last choice could not be saved: it applies until the app closes. */
  saveFailed: boolean;
  onChoose: (choice: ModelChoice) => void;
  onClose: () => void;
  /** The models a server has, or `null` when it cannot be reached. */
  listModels: (baseUrl: string) => Promise<string[] | null>;
};

/**
 * The choice of model for the chatbot: Apple's on the device, one of the person's own
 * (an Ollama server), or none. Apple's and none apply at once; a model of one's own needs
 * an address and a name, which are checked before they are used.
 */
export function PhilosopherSettings({ visible, choice, saveFailed, onChoose, onClose, listModels }: PhilosopherSettingsProps) {
  const [kind, setKind] = useState<ModelChoice['kind']>(choice.kind);
  const [address, setAddress] = useState(addressOf(choice));
  const [model, setModel] = useState(modelOf(choice));
  const [models, setModels] = useState<string[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Each time it opens it shows the choice in force, which may have been read from the saved file since.
  useEffect(() => {
    if (!visible) return;
    setKind(choice.kind);
    setAddress(addressOf(choice));
    setModel(modelOf(choice));
    setModels(null);
    setProblem(null);
  }, [visible, choice]);

  function choose(next: 'apple' | 'keywords') {
    setKind(next);
    setProblem(null);
    onChoose({ kind: next });
  }

  async function findModels() {
    const parsed = parseOllamaAddress(address);
    if (!parsed.ok) {
      setProblem(parsed.reason);
      return;
    }
    setProblem(null);
    setFinding(true);
    const found = await listModels(parsed.baseUrl);
    setFinding(false);
    if (found === null) setProblem('Could not reach a server at that address.');
    else if (found.length === 0) setProblem('That server has no models. Add one with "ollama pull".');
    else setModels(found);
  }

  function useThisModel() {
    const parsed = parseOllamaAddress(address);
    if (!parsed.ok) {
      setProblem(parsed.reason);
      return;
    }
    if (model.trim() === '') {
      setProblem('Enter a model name, or find the models on the server.');
      return;
    }
    setProblem(null);
    onChoose({ kind: 'ollama', baseUrl: parsed.baseUrl, model: model.trim() });
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <ThemedText style={styles.sheetTitle}>Who answers</ThemedText>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={Spacing.two}>
            <ThemedText style={styles.done}>Done</ThemedText>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Option
            label="Apple, on this device"
            description="Apple's model runs on this device. Nothing you type leaves it. It needs an iPhone with Apple Intelligence."
            selected={kind === 'apple'}
            onPress={() => choose('apple')}
          />
          <Option
            label="A model of my own"
            description="A model you run yourself, such as Ollama on a computer you own. What you type goes to the address you give, and only there."
            selected={kind === 'ollama'}
            onPress={() => setKind('ollama')}
          />
          {kind === 'ollama' && (
            <View style={styles.fields}>
              <TextInput
                accessibilityLabel="Server address"
                style={styles.field}
                value={address}
                onChangeText={setAddress}
                placeholder="Address, such as localhost:11434"
                placeholderTextColor={Manuscript.sage}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <TextInput
                accessibilityLabel="Model name"
                style={styles.field}
                value={model}
                onChangeText={setModel}
                placeholder="Model name, such as qwen3.5:4b"
                placeholderTextColor={Manuscript.sage}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.buttons}>
                <Pressable accessibilityRole="button" accessibilityLabel="Find models" onPress={findModels} style={styles.secondary}>
                  {finding ? <ActivityIndicator color={Manuscript.gold} /> : <ThemedText style={styles.secondaryText}>Find models</ThemedText>}
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Use this model" onPress={useThisModel} style={styles.primary}>
                  <ThemedText style={styles.primaryText}>Use this model</ThemedText>
                </Pressable>
              </View>
              {models !== null && (
                <View style={styles.models}>
                  {models.map((name) => (
                    <Pressable key={name} onPress={() => setModel(name)} style={styles.modelChip}>
                      <ThemedText style={styles.modelChipText}>{name}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
          <Option
            label="Keywords only"
            description="No model. The words you type are matched to the themes and the text of the quotes."
            selected={kind === 'keywords'}
            onPress={() => choose('keywords')}
          />

          {problem !== null && <ThemedText style={styles.problem}>{problem}</ThemedText>}
          {saveFailed && <ThemedText style={styles.problem}>This choice could not be saved, so it applies until the app is closed.</ThemedText>}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Option({ label, description, selected, onPress }: { label: string; description: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionSelected]}>
      <ThemedText style={styles.optionLabel}>{label}</ThemedText>
      <ThemedText style={styles.optionDescription}>{description}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: Manuscript.backgroundSolid,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
  },
  sheetTitle: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 20,
    color: Manuscript.gold,
  },
  done: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 17,
    color: Manuscript.gold,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  option: {
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: Manuscript.cardBackground,
  },
  optionSelected: {
    borderColor: Manuscript.cardBorder,
  },
  optionLabel: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 17,
    color: Manuscript.ivory,
  },
  optionDescription: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Manuscript.sage,
  },
  fields: {
    gap: Spacing.two,
  },
  field: {
    minHeight: 44,
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
    paddingHorizontal: Spacing.three,
    fontFamily: ManuscriptFonts.regular,
    fontSize: 16,
    color: Manuscript.ivory,
  },
  buttons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  primary: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: Spacing.two,
    backgroundColor: Manuscript.gold,
  },
  primaryText: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 16,
    color: Manuscript.backgroundSolid,
  },
  secondary: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: Manuscript.gold,
  },
  secondaryText: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 16,
    color: Manuscript.gold,
  },
  models: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  modelChip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: Manuscript.cardBorder,
  },
  modelChipText: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 15,
    color: Manuscript.ivory,
  },
  problem: {
    fontFamily: ManuscriptFonts.regular,
    fontSize: 14,
    color: Manuscript.gold,
  },
});
