const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const plugin = require('../mobile/plugins/with-internal-signing');

(async () => {
  const config = plugin({ name: 'SellerOS', slug: 'selleros' });
  const unchanged = { type: 'property', key: 'org.gradle.workers.max', value: '2' };
  const previous = { type: 'property', key: 'expo.android.cmakeObjectPathMax', value: '1024' };
  const apply = async (modResults) => (await config.mods.android.gradleProperties({
    ...config, modResults, modRequest: {},
  })).modResults;
  const result = await apply([unchanged, previous]);
  assert.deepEqual(result, [unchanged, { ...previous, value: '250' }]);
  assert.deepEqual(await apply(result), result, 'Prebuild must be idempotent');

  const contents = fs.readFileSync(path.join(__dirname, '../mobile/android/app/build.gradle'), 'utf8');
  const signed = await config.mods.android.appBuildGradle({
    ...config, modResults: { contents, language: 'groovy' }, modRequest: {},
  });
  assert.match(signed.modResults.contents, /signingConfig signingConfigs\.internalRelease/);
  assert.equal((signed.modResults.contents.match(/internalRelease \{/g) || []).length, 1);
  console.log('Native config checks passed: path limit, setting preservation, idempotence and private release signing.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
