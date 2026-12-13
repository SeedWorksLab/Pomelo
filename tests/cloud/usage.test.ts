import { USAGE_REPORT_INTERVAL_MS, usageDeviceName, usageReportDueAt } from '../../src/cloud/usage';

it('reports immediately after sign-in and then at most once a day', () => {
  const now = 1_000_000;
  expect(usageReportDueAt(now, now - 1_000, true)).toBe(now);
  expect(usageReportDueAt(now, null, false)).toBe(now);
  expect(usageReportDueAt(now, now - USAGE_REPORT_INTERVAL_MS + 1, false)).toBeNull();
  expect(usageReportDueAt(now, now - USAGE_REPORT_INTERVAL_MS, false)).toBe(now);
});

it.each([
  ['android', 'Pomelo (android)'],
  ['web', 'Pomelo (web)'],
  ['ios', 'Pomelo (ios)'],
] as const)('labels the %s build as a separate SeedWorks connection', (platform, expected) => {
  expect(usageDeviceName(platform)).toBe(expected);
});
