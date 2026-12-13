import type { ProjectStats } from '../models/project';

export function computeProjectPercent(doneCount: number, requirementCount: number): number {
  if (requirementCount <= 0) return 0;
  return Math.round((doneCount / requirementCount) * 100);
}

export function formatEur(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `€${safe.toFixed(safe % 1 === 0 ? 0 : 2)}`;
}

export function summarizeStats(stats: ProjectStats): string {
  return `${stats.percentDone}% complete · ${formatEur(stats.totalSpendEur)} spent`;
}
