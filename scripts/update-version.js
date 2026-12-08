const fs = require('node:fs');
const path = require('node:path');

const version = process.argv[2];
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;
const match = semver.exec(version ?? '');
if (process.argv.length !== 3 || !match || match[4]?.split('.').some((part) => /^0\d+$/.test(part))) {
  console.error('Usage: node scripts/update-version.js <semantic-version>');
  process.exit(1);
}

const file = path.join(__dirname, '..', 'app.json');
const config = JSON.parse(fs.readFileSync(file, 'utf8'));
const current = config.expo.android.versionCode;
const code = Number(process.env.SEED_VERSION_CODE ?? current + 1);
if (!Number.isSafeInteger(current) || !Number.isSafeInteger(code) || code <= current || code > 2100000000) {
  console.error('Android versionCode must increase and stay within the Android limit.');
  process.exit(1);
}
config.expo.version = version;
config.expo.android.versionCode = code;
fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
console.log(code);
