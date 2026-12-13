import { Platform } from 'react-native';
import { getNotebookUsage, getUsageReportAt, setUsageReportAt } from '../database/cloud-sync';

/** At most one informational report per day, plus one immediately after sign-in. */
export const USAGE_REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface SeedUsageReport {
  p_app_slug: 'pomelo';
  p_record_count: number;
  p_byte_count: number;
  p_device_name: string;
}

/** SeedWorks counts each platform as its own connection. */
export function usageDeviceName(platform = Platform.OS): string {
  return `Pomelo (${platform})`;
}

/** Returns the time a report is due, or null while the daily interval is closed. */
export function usageReportDueAt(now: number, last: number | null, force: boolean): number | null {
  if (force) return now;
  if (last !== null && now - last < USAGE_REPORT_INTERVAL_MS) return null;
  return now;
}

/**
 * Prepares the aggregate report for the signed-in Seed account. It contains no
 * note text: only the number of local notes and their serialized UTF-8 size.
 * Custom Supabase servers never call this because they lack the Seed registry.
 */
export async function prepareSeedUsageReport(force = false): Promise<SeedUsageReport | null> {
  const now = Date.now();
  const due = usageReportDueAt(now, await getUsageReportAt(), force);
  if (due === null) return null;
  // Persist the attempt before scanning; an unavailable portal must not make
  // every sync rescan the notebook.
  await setUsageReportAt(due);
  const usage = await getNotebookUsage();
  return {
    p_app_slug: 'pomelo',
    p_record_count: usage.recordCount,
    p_byte_count: usage.byteCount,
    p_device_name: usageDeviceName(),
  };
}
