// `@react-native-ai/apple` is a native module for an iOS build, and its own files are
// ES modules that Jest does not compile. Under Jest, imports of it resolve to this, which
// behaves like a phone with no model: every call rejects, and the Apple classifier turns
// that into "no answer". A test of the classifier itself replaces this with its own fake.
const unavailable = () =>
  Promise.reject(Object.assign(new Error('The Apple model is not available under Jest'), { code: 'MODEL_UNAVAILABLE' }));

module.exports = { AppleFoundationModels: { getModelInfo: unavailable, generateText: unavailable } };
