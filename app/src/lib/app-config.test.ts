// The Expo config is plain JSON; read it directly rather than through the SDK.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const appJson = require('../../app.json');

describe('app.json', () => {
  it('builds for iPad as well as iPhone', () => {
    expect(appJson.expo.ios.supportsTablet).toBe(true);
  });

  it('does not require full screen, so Split View and Slide Over stay available on iPad', () => {
    expect(appJson.expo.ios.requireFullScreen).not.toBe(true);
  });

  it('keeps the global orientation lock at portrait, so iPhone and Android stay portrait-only', () => {
    // With supportsTablet on, Expo gives iPad its own all-orientations list.
    expect(appJson.expo.orientation).toBe('portrait');
  });

  it('registers the scene life cycle plugin, without which an iOS 27 SDK build is killed at launch', () => {
    // The plugin's own tests cannot notice that it was dropped from this list.
    expect(appJson.expo.plugins).toContain('./plugins/with-scene-lifecycle');
  });

  it('says why the app may use the local network, and never allows every connection', () => {
    // A model of the person's own (an Ollama server) is reached over the network, and iOS asks
    // permission for that with this text. The App Transport Security setting must not be
    // switched off for everything: Expo's default allows local networking only.
    const infoPlist = appJson.expo.ios.infoPlist;

    expect(String(infoPlist.NSLocalNetworkUsageDescription ?? '').trim().length).toBeGreaterThanOrEqual(20);
    expect(infoPlist.NSAppTransportSecurity?.NSAllowsArbitraryLoads).not.toBe(true);
  });

  it('never turns on Private Cloud Compute, which would send a request to Apple servers', () => {
    // The Weeping Philosopher may only use the model that runs on the device. Apple's
    // other model, Private Cloud Compute, runs on Apple's servers and needs a managed
    // entitlement that the `@react-native-ai/apple` plugin adds when its
    // `privateCloudCompute` option is set. The whole file is searched, not one plugin
    // entry, so the plugin option, an entitlement written into `ios.entitlements` and the
    // `AppleLLMPrivateCloudCompute` Info.plist key are all caught, however they are spelled.
    const config = JSON.stringify(appJson);

    expect(config).not.toMatch(/private[-_ ]?cloud[-_ ]?compute/i);
  });
});
