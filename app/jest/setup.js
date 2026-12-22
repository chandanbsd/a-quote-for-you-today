// Reanimated's documented Jest setup. Paired with the `resolver` in package.json,
// which makes react-native-worklets load its JS implementation instead of the
// native one (unavailable under Node).
require('react-native-reanimated').setUpTests();
