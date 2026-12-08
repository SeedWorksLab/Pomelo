const { statSync } = require('node:fs');
const { resolve } = require('node:path');

const apk = resolve(__dirname, '../android/app/build/outputs/apk/release/app-release.apk');
const limit = 100_000_000;

try {
  const { size } = statSync(apk);
  if (size >= limit) {
    throw new Error(`Universal APK is ${size} bytes; it must be smaller than ${limit} bytes (100 MB).`);
  }
  console.log(`Universal APK: ${(size / 1_000_000).toFixed(2)} MB (${size} bytes); below 100 MB.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
