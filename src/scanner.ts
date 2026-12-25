import { BrowserRunner } from './browserChecker.ts';
import { classifyTarget, rollupEntryStatus } from './classifier.ts';
import { loadDirectoryEntries, normalizeHttpUrl } from './directory.ts';
import { checkHttpUrl, checkRepoUrl } from './httpChecker.ts';
import type {
  DirectoryEntry,
  ScanOptions,
  ScanReport,
  ScanSummary,
  TargetCheckResult,
  ToolScanResult,
} from './types.ts';

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

export async function runScan(
  options: ScanOptions,
  onProgress?: (completed: number, total: number, entry: DirectoryEntry, status: string) => void
): Promise<ScanReport> {
  const start = Date.now();
  const entries = await loadDirectoryEntries(options.source, {
    kind: options.kind,
    slug: options.slug,
    limit: options.limit,
  });

  const browserRunner = options.browser ? new BrowserRunner() : null;
  if (browserRunner) {
    await browserRunner.init();
  }

  // Simple semaphore for browser checks so we don't open too many tabs at once
  let activeBrowsers = 0;
  const browserQueue: Array<() => void> = [];
  const withBrowserSlot = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (activeBrowsers >= options.browserConcurrency) {
      await new Promise<void>((resolve) => browserQueue.push(resolve));
    }
    activeBrowsers++;
    try {
      return await fn();
    } finally {
      activeBrowsers--;
      const next = browserQueue.shift();
      if (next) next();
    }
  };

  let completed = 0;

  try {
    const results = await mapPool(entries, options.concurrency, async (entry): Promise<ToolScanResult> => {
      const targetsToCheck: Array<{ type: 'website' | 'demo'; url: string }> = [];
      const websiteUrl = normalizeHttpUrl(entry.website);
      const demoUrl = normalizeHttpUrl(entry.demo);

      if (websiteUrl) targetsToCheck.push({ type: 'website', url: websiteUrl });
      if (demoUrl && demoUrl !== websiteUrl) targetsToCheck.push({ type: 'demo', url: demoUrl });

      const targetResults: TargetCheckResult[] = [];

      for (const target of targetsToCheck) {
        const http = await checkHttpUrl(target.url, options.timeoutMs);
        let browserResult;

        // Run browser check when enabled and HTTP didn't hard-fail or block
        if (
          browserRunner &&
          !http.botProtected &&
          http.statusCode !== null &&
          http.statusCode < 400 &&
          !http.softError &&
          (!http.contentType || /text\/html|application\/xhtml/i.test(http.contentType))
        ) {
          browserResult = await withBrowserSlot(() =>
            browserRunner.checkUrl(target.url, Math.max(options.timeoutMs, 15000))
          );
        }

        targetResults.push(classifyTarget(target.type, http, browserResult));
      }

      const repoUrl = options.checkRepos ? normalizeHttpUrl(entry.repoUrl) : null;
      const repoResult = repoUrl ? await checkRepoUrl(repoUrl, options.timeoutMs) : undefined;

      const { overallStatus, reasons } = rollupEntryStatus(targetResults);

      completed++;
      onProgress?.(completed, entries.length, entry, overallStatus);

      return {
        slug: entry.slug,
        title: entry.title,
        kind: entry.kind,
        declaredStatus: entry.status,
        sectors: entry.sectors ?? [],
        overallStatus,
        reasons,
        targets: targetResults,
        repo: repoResult,
        checkedAt: new Date().toISOString(),
      };
    });

    const summary: ScanSummary = {
      totalEntries: entries.length,
      scannedEntries: results.length,
      healthy: results.filter((r) => r.overallStatus === 'healthy').length,
      degraded: results.filter((r) => r.overallStatus === 'degraded').length,
      broken: results.filter((r) => r.overallStatus === 'broken').length,
      blocked: results.filter((r) => r.overallStatus === 'blocked').length,
      missingUrl: results.filter((r) => r.overallStatus === 'missing_url').length,
      repoBroken: results.filter((r) => r.repo && !r.repo.ok).length,
      durationMs: Date.now() - start,
    };

    return {
      source: options.source,
      generatedAt: new Date().toISOString(),
      browserEnabled: options.browser,
      summary,
      results,
    };
  } finally {
    await browserRunner?.close();
  }
}
