// Components `require()` SVG assets for expo-image. Under Jest the asset
// transformer would hand back a bare number that expo-image cannot resolve,
// so SVGs resolve to an image source object instead.
module.exports = { uri: 'feather.svg' };
