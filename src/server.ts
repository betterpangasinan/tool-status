#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { DEFAULT_DIRECTORY_API } from './directory.ts';
import { writeReports } from './reporter.ts';
import { runScan } from './scanner.ts';

const PORT = Number(process.env.PORT) || 4173;
const OUT_DIR = path.resolve(process.cwd(), 'reports');

interface ScanJobState {
  running: boolean;
  completed: number;
  total: number;
  lastSlug: string | null;
  lastStatus: string | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

const jobState: ScanJobState = {
  running: false,
  completed: 0,
  total: 0,
  lastSlug: null,
  lastStatus: null,
  error: null,
  startedAt: null,
  finishedAt: null,
};

function startBackgroundScan(): void {
  jobState.running = true;
  jobState.completed = 0;
  jobState.total = 0;
  jobState.lastSlug = null;
  jobState.lastStatus = null;
  jobState.error = null;
  jobState.startedAt = new Date().toISOString();
  jobState.finishedAt = null;

  void (async () => {
    try {
      const report = await runScan(
        {
          source: DEFAULT_DIRECTORY_API,
          kind: 'all',
          concurrency: 16,
          browserConcurrency: 6,
          timeoutMs: 15000,
          browser: true,
          checkRepos: true,
          outDir: OUT_DIR,
          failOnBroken: false,
        },
        (completed, total, entry, status) => {
          jobState.completed = completed;
          jobState.total = total;
          jobState.lastSlug = entry.slug;
          jobState.lastStatus = status;
        }
      );
      await writeReports(report, OUT_DIR);
      jobState.finishedAt = new Date().toISOString();
    } catch (err) {
      jobState.error = err instanceof Error ? err.message : String(err);
      jobState.finishedAt = new Date().toISOString();
    } finally {
      jobState.running = false;
    }
  })();
}

const PAGE_ROUTES = new Set([
  '/',
  '/index.html',
  '/overview',
  '/history',
  '/projects',
  '/betterlgu',
  '/api',
  '/cso',
  '/csos',
]);

const server = createServer(async (req, res) => {
  const url = req.url?.split('?')[0] ?? '/';

  if (req.method === 'GET' && PAGE_ROUTES.has(url)) {
    try {
      const html = await readFile(path.join(OUT_DIR, 'report.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html><body style="font-family:system-ui;padding:32px"><h1>No scan report yet</h1><p>Run <code>npm run scan</code> or POST to <code>/api/scan</code>.</p></body></html>'
      );
    }
    return;
  }

  if (req.method === 'GET' && url === '/api/report') {
    try {
      const json = await readFile(path.join(OUT_DIR, 'report.json'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(json);
    } catch {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'No report generated yet' }));
    }
    return;
  }

  if (req.method === 'GET' && url === '/history.json') {
    try {
      const json = await readFile(path.join(OUT_DIR, 'history.json'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(json);
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ version: 1, retentionDays: 30, snapshots: [] }));
    }
    return;
  }

  if (req.method === 'GET' && url === '/api/scan-status') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, ...jobState }));
    return;
  }

  if (req.method === 'POST' && url === '/api/scan') {
    if (jobState.running) {
      res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ...jobState, ok: false, error: 'Scan already in progress' }));
      return;
    }
    startBackgroundScan();
    res.writeHead(202, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, ...jobState }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CivicTools Scanner dashboard listening at http://localhost:${PORT}`);
});
