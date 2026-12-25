import { readFile, writeFile } from 'node:fs/promises';
import type { ScanReport, ToolHealthStatus } from './types.ts';

export interface HistorySnapshot {
  t: string;
  summary: {
    scanned: number;
    healthy: number;
    degraded: number;
    broken: number;
    blocked: number;
    missingUrl: number;
  };
  tools: Record<string, { s: ToolHealthStatus; ms: number | null }>;
}

export interface HistoryFile {
  version: 1;
  retentionDays: number;
  snapshots: HistorySnapshot[];
}

const DEFAULT_RETENTION_DAYS = 30;

export async function loadHistory(source?: string): Promise<HistoryFile> {
  if (!source) {
    return { version: 1, retentionDays: DEFAULT_RETENTION_DAYS, snapshots: [] };
  }
  try {
    let raw: string;
    if (/^https?:\/\//i.test(source)) {
      const res = await fetch(source);
      if (!res.ok) {
        return { version: 1, retentionDays: DEFAULT_RETENTION_DAYS, snapshots: [] };
      }
      raw = await res.text();
    } else {
      raw = await readFile(source, 'utf8');
    }
    const parsed = JSON.parse(raw) as Partial<HistoryFile>;
    if (Array.isArray(parsed.snapshots)) {
      return {
        version: 1,
        retentionDays: parsed.retentionDays ?? DEFAULT_RETENTION_DAYS,
        snapshots: parsed.snapshots,
      };
    }
  } catch {
    // Start fresh if missing or unreadable
  }
  return { version: 1, retentionDays: DEFAULT_RETENTION_DAYS, snapshots: [] };
}

export function appendHistorySnapshot(
  history: HistoryFile,
  report: ScanReport,
  retentionDays = DEFAULT_RETENTION_DAYS
): HistoryFile {
  const tools: Record<string, { s: ToolHealthStatus; ms: number | null }> = {};
  for (const r of report.results) {
    const primary = r.targets[0];
    tools[r.slug] = {
      s: r.overallStatus,
      ms: primary ? primary.http.latencyMs : null,
    };
  }

  const nextSnapshot: HistorySnapshot = {
    t: report.generatedAt,
    summary: {
      scanned: report.summary.scannedEntries,
      healthy: report.summary.healthy,
      degraded: report.summary.degraded,
      broken: report.summary.broken,
      blocked: report.summary.blocked,
      missingUrl: report.summary.missingUrl,
    },
    tools,
  };

  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const pruned = [...history.snapshots, nextSnapshot].filter((snap) => {
    const ts = Date.parse(snap.t);
    return Number.isNaN(ts) || ts >= cutoffMs;
  });

  return {
    version: 1,
    retentionDays,
    snapshots: pruned,
  };
}

export async function writeHistory(history: HistoryFile, outPath: string): Promise<void> {
  await writeFile(outPath, JSON.stringify(history), 'utf8');
}
