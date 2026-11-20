# Dependency decisions

The foundation follows the sibling apps' Expo SDK 57, React Native 0.86 and
React 19.2 line. Paper, Expo Router and SQLite supply UI, routing and storage;
there is no separate state framework, cloud SDK or network dependency.
Dayjs is not installed yet: the foundation only writes ISO timestamps and does
not need date arithmetic.

`@types/node` supports tests using Node's built-in SQLite, avoiding an additional
native test driver. Node 22 reports its SQLite API as experimental.

Package overrides:

- `react-native-reanimated` 4.5.1 and `react-native-worklets` 0.10.1 match Expo
  57's supported versions. Router's optional peers otherwise resolve to newer
  releases incompatible with React Native 0.86. The app does not use them directly.
- `decode-uri-component` >=0.5.1 fixes the transitive router decoder DoS advisories,
  matching the same override in Grape.
- `@expo/fingerprint`'s `minimatch` is upgraded to 11.0.9 to avoid its transitive
  globparts amplification advisory. Its named `Minimatch` API is retained.

Recheck these overrides when upgrading Expo. Do not use `npm audit fix --force`
to silently switch the family's SDK line.
