// An Expo config plugin that makes the generated iOS project use UIKit's scene life cycle.
//
// Why: an app built with the iOS 27 SDK (Xcode 27) is killed at launch unless it uses scenes
// ("UIScene life cycle is required for apps built with this SDK"). Expo SDK 57 ships the scene
// delegate (`ExpoAppSceneDelegate`) but its generated project does not turn it on, and this
// repository has no committed `ios/` folder to edit: `expo prebuild` writes it on every build.
// So the edit has to be made by a plugin. Expo 57.0.34 was tried and generates the same project.
//
// Coming from Angular: a config plugin is like a build-time schematic. It rewrites generated
// files (here `Info.plist` and `AppDelegate.swift`) as `expo prebuild` writes them, so the
// change survives each regeneration.
//
// Remove this plugin when a later Expo generates scene support itself.
const { createRunOncePlugin, withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const PROVIDER_PROTOCOL = 'ExpoReactNativeFactoryProvider';
const SCENE_DELEGATE_CLASS = 'EXExpoAppSceneDelegate';
const CLASS_DECLARATION = 'class AppDelegate: ExpoAppDelegate {';
// The block that makes a window and starts React Native by hand. The scene delegate does both.
const WINDOW_BLOCK =
  /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([^)]*\)\n#endif\n/;

/** Adds the scene manifest to an Info.plist object, unless it already has one. Returns a new object. */
function addSceneManifest(infoPlist) {
  if (infoPlist.UIApplicationSceneManifest) return infoPlist;
  return {
    ...infoPlist,
    UIApplicationSceneManifest: {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          { UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: SCENE_DELEGATE_CLASS },
        ],
      },
    },
  };
}

/**
 * Edits AppDelegate.swift so the scene delegate can take over: the app delegate provides the React
 * Native factory and the window, and stops creating a window itself. Throws when the text is not
 * the one this plugin was written for, because skipping the edit would ship an app that cannot launch.
 */
function adoptFactoryProvider(swift) {
  if (swift.includes(PROVIDER_PROTOCOL)) return swift;
  if (!swift.includes(CLASS_DECLARATION) || !WINDOW_BLOCK.test(swift)) {
    throw new Error(
      'with-scene-lifecycle: the generated AppDelegate.swift is not the one this plugin was written for. ' +
        'Update app/plugins/with-scene-lifecycle.js.'
    );
  }
  return swift
    .replace(CLASS_DECLARATION, `class AppDelegate: ExpoAppDelegate, ${PROVIDER_PROTOCOL} {`)
    .replace(WINDOW_BLOCK, '\n');
}

function withSceneLifecycle(config) {
  config = withInfoPlist(config, (c) => {
    c.modResults = addSceneManifest(c.modResults);
    return c;
  });
  return withAppDelegate(config, (c) => {
    if (c.modResults.language !== 'swift') {
      throw new Error('with-scene-lifecycle: expected a Swift AppDelegate');
    }
    c.modResults.contents = adoptFactoryProvider(c.modResults.contents);
    return c;
  });
}

module.exports = createRunOncePlugin(withSceneLifecycle, 'with-scene-lifecycle', '1.0.0');
module.exports.addSceneManifest = addSceneManifest;
module.exports.adoptFactoryProvider = adoptFactoryProvider;
