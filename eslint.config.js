const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/**', 'coverage/**'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error',
        { name: 'fetch', message: 'Network access requires a reviewed Seed Cloud adapter. See docs/privacy.md.' },
        { name: 'XMLHttpRequest', message: 'Only Seed Cloud may be contacted.' },
        { name: 'WebSocket', message: 'Only Seed Cloud may be contacted.' }
      ]
    }
  }
]);
