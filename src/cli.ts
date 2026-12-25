#!/usr/bin/env node
import path from 'node:path';
import { DEFAULT_DIRECTORY_API } from './directory.ts';
import { appendHistorySnapshot, loadHistory, writeHistory } from './history.ts';
import { writeReports } from './reporter.ts';
import { runScan } from './scanner.ts';
import type { EntryKind, ScanOptions } from './types.ts';

interface CliOptions extends ScanOptions {
  historyIn?: string;
  historyOut?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    source: DEFAULT_DIRECTORY_API,
    kind: 'all',
    concurrency: 12,
    browserConcurrency: 4,
    timeoutMs: 15000,
    browser: true,
    checkRepos: true,
    outDir: path.resolve(process.cwd(), 'reports'),
    failOnBroken: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--source':
        if (next) { opts.source = next; i++; }
        break;
      case '--kind':
        if (next === 'all' || next === 'project' || next === 'cso') {
          opts.kind = next as 'all' | EntryKind;
          i++;
        }
        break;
      case '--slug':
        if (next) { opts.slug = next; i++; }
        break;
      case '--limit':
        if (next) { opts.limit = Number(next) || undefined; i++; }
        break;
      case '--concurrency':
        if (next) { opts.concurrency = Math.max(1, Number(next) || 12); i++; }
        break;
      case '--browser-concurrency':
        if (next) { opts.browserConcurrency = Math.max(1, Number(next) || 4); i++; }
        break;
      case '--timeout':
        if (next) { opts.timeoutMs = Math.max(1000, Number(next) || 15000); i++; }
        break;
      case '--no-browser':
        opts.browser = false;
        break;
      case '--no-repos':
        opts.checkRepos = false;
        break;
      case '--out-dir':
        if (next) { opts.outDir = path.resolve(process.cwd(), next); i++; }
        break;
      case '--history-in':
        if (next) { opts.historyIn = next; i++; }
        break;
      case '--history-out':
        if (next) { opts.historyOut = path.resolve(process.cwd(), next); i++; }
        break;
      case '--fail-on-broken':
        opts.failOnBroken = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
    }
  }
  return opts;
}

function printHelp(): void {
  console.log(`civictools-scan — Health & functional scanner for https://civictech.ph/civictools

Usage:
  npm run scan -- [options]

Options:
  --source <url|path>          Directory JSON API or file (default: ${DEFAULT_DIRECTORY_API})
  --kind <all|project|cso>     Filter entries by kind (default: all)
  --slug <slug>                Scan a single entry by slug
  --limit <n>                  Limit number of entries scanned
  --concurrency <n>            HTTP check concurrency (default: 12)
  --browser-concurrency <n>    Headless Chrome tab concurrency (default: 4)
  --timeout <ms>               Request timeout in ms (default: 15000)
  --no-browser                 Skip Playwright headless browser verification
  --no-repos                   Skip checking repoUrl links
  --out-dir <dir>              Directory for report.{json,md,html} (default: ./reports)
  --fail-on-broken             Exit with code 1 if any tool is broken
  -h, --help                   Show this help
`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  console.log(`Scanning ${options.source} (kind=${options.kind}, browser=${options.browser})...`);

  const report = await runScan(options, (completed, total, entry, status) => {
    const pad = String(completed).padStart(String(total).length, ' ');
    console.log(`[${pad}/${total}] ${status.toUpperCase().padEnd(11)} ${entry.slug}`);
  });

  const paths = await writeReports(report, options.outDir);
  if (options.historyOut) {
    const existing = await loadHistory(options.historyIn);
    const updated = appendHistorySnapshot(existing, report);
    await writeHistory(updated, options.historyOut);
    console.log(`History updated (${updated.snapshots.length} snapshots) -> ${options.historyOut}`);
  }
  const { summary } = report;

  console.log('\n=== Scan Summary ===');
  console.log(`Scanned:     ${summary.scannedEntries}`);
  console.log(`Healthy:     ${summary.healthy}`);
  console.log(`Degraded:    ${summary.degraded}`);
  console.log(`Broken:      ${summary.broken}`);
  console.log(`Blocked:     ${summary.blocked}`);
  console.log(`Missing URL: ${summary.missingUrl}`);
  console.log(`Broken Repo: ${summary.repoBroken}`);
  console.log(`Duration:    ${(summary.durationMs / 1000).toFixed(1)}s`);
  console.log(`\nReports written to:`);
  console.log(`  - ${paths.jsonPath}`);
  console.log(`  - ${paths.mdPath}`);
  console.log(`  - ${paths.htmlPath}`);

  if (options.failOnBroken && summary.broken > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Scanner failed:', err);
  process.exit(1);
});
