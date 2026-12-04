const {
  withAppBuildGradle,
  withAndroidManifest,
  withGradleProperties,
} = require("@expo/config-plugins");
module.exports = (config) => {
  config = withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter(
      (item) => item.type !== "property" || item.key !== "expo.android.cmakeObjectPathMax",
    );
    mod.modResults.push({
      type: "property",
      key: "expo.android.cmakeObjectPathMax",
      value: "250",
    });
    return mod;
  });
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.$["android:usesCleartextTraffic"] = "false";
      app.$["android:allowBackup"] = "false";
    }
    return mod;
  });
  return withAppBuildGradle(config, (mod) => {
    let source = mod.modResults.contents;
    if (!source.includes("internalRelease {")) {
      source = source.replace(
        "    signingConfigs {",
        `    signingConfigs {
        internalRelease {
            if (System.getenv('SELLEROS_KEYSTORE_PATH')) {
                storeFile file(System.getenv('SELLEROS_KEYSTORE_PATH'))
                storePassword System.getenv('SELLEROS_KEYSTORE_PASSWORD')
                keyAlias System.getenv('SELLEROS_KEY_ALIAS')
                keyPassword System.getenv('SELLEROS_KEYSTORE_PASSWORD')
            }
        }`,
      );
    }
    source = source.replace(
      /(release\s*\{[\s\S]*?signingConfig )signingConfigs\.debug/,
      "$1signingConfigs.internalRelease",
    );
    if (!source.includes("signingConfig signingConfigs.internalRelease"))
      throw new Error(
        "Android signing template changed. Review it before building.",
      );
    mod.modResults.contents = source;
    return mod;
  });
};
