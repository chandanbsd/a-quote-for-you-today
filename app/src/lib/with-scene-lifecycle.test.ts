// The plugin is plain JavaScript that Node loads from app.json, so it is required, not imported. The
// test sits here, with app-config.test.ts, because the tests for the app's root configuration do.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { addSceneManifest, adoptFactoryProvider } = require('../../plugins/with-scene-lifecycle');

// The AppDelegate.swift that `expo prebuild` writes for Expo SDK 57 (the same lines in 57.0.31, which
// the lock file installs, and 57.0.34). The plugin edits this text, so the test runs against the real one.
const EXPO_57_APP_DELEGATE = `internal import Expo
import React
import ReactAppDependencyProvider

@main
class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // Universal Links
  public override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let result = RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
    return super.application(application, continue: userActivity, restorationHandler: restorationHandler) || result
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  // Extension point for config-plugins
}
`;

describe('addSceneManifest', () => {
  it('names Expo\'s scene delegate in the default scene configuration', () => {
    const manifest = addSceneManifest({}).UIApplicationSceneManifest;

    expect(manifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication).toEqual([
      { UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: 'EXExpoAppSceneDelegate' },
    ]);
  });

  it('asks for one window, because the app does not use several', () => {
    expect(addSceneManifest({}).UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes).toBe(false);
  });

  it('keeps every other key of the plist', () => {
    expect(addSceneManifest({ CFBundleName: 'Quote' }).CFBundleName).toBe('Quote');
  });

  it('leaves a manifest that is already there alone', () => {
    const plist = { UIApplicationSceneManifest: { custom: true } };

    expect(addSceneManifest(plist)).toBe(plist);
  });

  it('does not change the plist it is given', () => {
    const plist = {};

    addSceneManifest(plist);

    expect(plist).toEqual({});
  });
});

describe('adoptFactoryProvider', () => {
  it('lets the app delegate provide the factory and the window to the scene delegate', () => {
    const result = adoptFactoryProvider(EXPO_57_APP_DELEGATE);

    expect(result).toContain('class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {');
  });

  it('stops making a window and starting React Native by hand, because the scene delegate does both', () => {
    const result = adoptFactoryProvider(EXPO_57_APP_DELEGATE);

    expect(result).not.toContain('UIWindow(frame:');
    expect(result).not.toContain('startReactNative');
  });

  it('keeps what the provider protocol needs and everything else in the file', () => {
    const result = adoptFactoryProvider(EXPO_57_APP_DELEGATE);

    expect(result).toContain('var window: UIWindow?');
    expect(result).toContain('var reactNativeFactory: RCTReactNativeFactory?');
    expect(result).toContain('reactNativeFactory = factory');
    expect(result).toContain('// Universal Links');
    expect(result).toContain('class ReactNativeDelegate: ExpoReactNativeFactoryDelegate');
    expect(result).toContain('return super.application(application, didFinishLaunchingWithOptions: launchOptions)');
  });

  it('gives the same text when it runs a second time', () => {
    const once = adoptFactoryProvider(EXPO_57_APP_DELEGATE);

    expect(adoptFactoryProvider(once)).toBe(once);
  });

  // A template that changed must stop the build. Skipping the fix would ship an app that is killed at launch.
  it.each([
    ['the class line is different', 'class AppDelegate: ExpoAppDelegate {', 'class AppDelegate: SomethingElse {'],
    ['the window is made another way', 'window = UIWindow(frame: UIScreen.main.bounds)', 'window = UIWindow()'],
  ])('throws, naming the plugin, when %s', (_name, from, to) => {
    const changed = EXPO_57_APP_DELEGATE.replace(from, to);

    expect(() => adoptFactoryProvider(changed)).toThrow(/with-scene-lifecycle/);
  });
});
