const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/**', 'coverage/**'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error',
        { name: 'fetch', message: 'Use only the reviewed sync and release adapters. See docs/privacy.md.' },
        { name: 'XMLHttpRequest', message: 'Use only the reviewed sync and release adapters.' },
        { name: 'WebSocket', message: 'WebSockets are not part of the network policy.' }
      ]
    }
  }
]);
