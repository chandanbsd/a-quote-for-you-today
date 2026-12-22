// jest-expo's transform never switches the React Compiler on, but the app ships
// with it (`experiments.reactCompiler` in app.json). Code that is only correct
// without the compiler's memoization would pass every test here and then show
// stale data on a device. So compile the app's own source here the way Metro
// does: not node_modules, not the test files themselves.
const path = require('node:path');

const { createTransformer } = require('babel-jest').default;
const { resolveBabelOptions } = require('jest-expo/src/resolveBabelOptions');

const appRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(appRoot, 'src') + path.sep;

const options = resolveBabelOptions(appRoot);
const plain = createTransformer(options);
const compiled = createTransformer({
  ...options,
  caller: { ...options.caller, supportsReactCompiler: true },
});

function transformerFor(filename) {
  const isAppSource = filename.startsWith(sourceRoot) && !/\.test\.[jt]sx?$/.test(filename);
  return isAppSource ? compiled : plain;
}

module.exports = {
  canInstrument: true,
  getCacheKey: (source, filename, ...rest) =>
    transformerFor(filename).getCacheKey(source, filename, ...rest),
  getCacheKeyAsync: (source, filename, ...rest) =>
    transformerFor(filename).getCacheKeyAsync(source, filename, ...rest),
  process: (source, filename, ...rest) =>
    transformerFor(filename).process(source, filename, ...rest),
  processAsync: (source, filename, ...rest) =>
    transformerFor(filename).processAsync(source, filename, ...rest),
};
