import type { ThemeClassifier } from './classifier';

/**
 * No on-device model on this platform: the web and Android have none yet, and the
 * chatbot is iOS and iPadOS only. The iOS version of this module is
 * `apple-classifier.ios.ts`; Metro picks it on an iPhone or iPad and never loads it
 * anywhere else, so the native package it imports is not part of the web or Android
 * bundle, where it would fail to load. Both files export the same name, which is how an
 * `if (Platform.OS === 'ios')` is avoided: the choice is made by the file name.
 */
export const appleClassifier: ThemeClassifier | null = null;
