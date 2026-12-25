import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ScanReport, ToolScanResult } from './types.ts';

function escapeMd(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMarkdownReport(report: ScanReport): string {
  const { summary, results } = report;
  const lines: string[] = [];

  lines.push('# CivicTools Health Scan Report');
  lines.push('');
  lines.push(`- **Source:** \`${report.source}\``);
  lines.push(`- **Generated:** ${report.generatedAt}`);
  lines.push(`- **Browser verification:** ${report.browserEnabled ? 'Enabled (Headless Chrome)' : 'Disabled (HTTP only)'}`);
  lines.push(`- **Duration:** ${(summary.durationMs / 1000).toFixed(1)}s`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| Status | Count |');
  lines.push('|---|---:|');
  lines.push(`| Total scanned | ${summary.scannedEntries} |`);
  lines.push(`| Healthy | ${summary.healthy} |`);
  lines.push(`| Degraded | ${summary.degraded} |`);
  lines.push(`| Broken | ${summary.broken} |`);
  lines.push(`| Blocked (Bot protection) | ${summary.blocked} |`);
  lines.push(`| Missing URL | ${summary.missingUrl} |`);
  lines.push(`| Broken Repo URLs | ${summary.repoBroken} |`);
  lines.push('');

  const addSection = (title: string, items: ToolScanResult[]) => {
    lines.push(`## ${title} (${items.length})`);
    lines.push('');
    if (items.length === 0) {
      lines.push('_None._');
      lines.push('');
      return;
    }
    lines.push('| Tool | Kind | URL(s) | HTTP | Latency | Reasons |');
    lines.push('|---|---|---|---:|---:|---|');
    for (const item of items) {
      const urls = item.targets.map((t) => `[${t.targetType}](${t.url})`).join(', ') || '—';
      const httpCodes = item.targets.map((t) => t.http.statusCode ?? 'ERR').join(', ') || '—';
      const latencies = item.targets.map((t) => `${t.http.latencyMs}ms`).join(', ') || '—';
      const reasons = item.reasons.length ? escapeMd(item.reasons.join('; ')) : '—';
      lines.push(
        `| ${escapeMd(item.title)} (\`${item.slug}\`) | ${item.kind} | ${urls} | ${httpCodes} | ${latencies} | ${reasons} |`
      );
    }
    lines.push('');
  };

  addSection('Broken Tools', results.filter((r) => r.overallStatus === 'broken'));
  addSection('Degraded Tools', results.filter((r) => r.overallStatus === 'degraded'));
  addSection('Blocked by Bot Protection', results.filter((r) => r.overallStatus === 'blocked'));
  addSection('Missing Website/Demo URL', results.filter((r) => r.overallStatus === 'missing_url'));

  const brokenRepos = results.filter((r) => r.repo && !r.repo.ok);
  lines.push(`## Broken Repository URLs (${brokenRepos.length})`);
  lines.push('');
  if (brokenRepos.length === 0) {
    lines.push('_None._');
  } else {
    lines.push('| Tool | Repo URL | Error |');
    lines.push('|---|---|---|');
    for (const item of brokenRepos) {
      lines.push(
        `| ${escapeMd(item.title)} (\`${item.slug}\`) | ${item.repo!.url} | ${escapeMd(item.repo!.error ?? 'Failed')} |`
      );
    }
  }
  lines.push('');

  return lines.join('\n');
}

export function formatHtmlReport(report: ScanReport): string {
  const payloadJson = JSON.stringify(report).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CivicTools Status &amp; Health Scanner — BetterGov.ph</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=Inter:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <style>
    :root {
      --ed-ink: #0c1b33;
      --ed-ink-2: #2b3a55;
      --ed-ink-3: #252629;
      --ed-ink-4: #8a95aa;
      --ed-rule: #dbe3ef;
      --ed-rule-strong: #9fb2cc;
      --ed-paper: #ffffff;
      --ed-paper-2: #f4f7fc;
      --ed-paper-3: #e6ecf5;
      --ed-navy: #0b4fd9;
      --ed-navy-2: #0a44bd;
      --ed-navy-ink: #08286e;
      --ed-navy-tint: #e8efff;
      --ed-red: #c8102e;
      --ed-red-ink: #8c0a20;
      --success-700: #006939;
      --warning-500: #ffb900;
      --font-serif-ed: 'Figtree', ui-sans-serif, sans-serif;
      --font-sans-ed: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      --font-mono-ed: 'JetBrains Mono', 'SF Mono', Menlo, monospace;
      --container-page: 94rem;
    }
    *, *::before, *::after { box-sizing: border-box; border-radius: 0; }
    html, body { margin: 0; padding: 0; background: var(--ed-paper); color: var(--ed-ink); font-family: var(--font-sans-ed); -webkit-font-smoothing: antialiased; }
    a { color: var(--ed-navy); text-decoration: none; }
    a:hover { color: var(--ed-red); }
    :focus-visible { outline: 2px solid var(--ed-navy); outline-offset: 2px; }

    .app-shell { min-height: 100svh; display: flex; flex-direction: column; overflow-x: hidden; }
    .container { width: 100%; max-width: var(--container-page); margin: 0 auto; padding-left: 16px; padding-right: 16px; }
    @media (min-width: 768px) { .container { padding-left: 24px; padding-right: 24px; } }
    @media (min-width: 1280px) { .container { padding-left: 32px; padding-right: 32px; } }

    /* Tier 1: PhaseBanner (hidden on mobile, shown on >=768px) */
    .phase-banner { display: none; background: var(--ed-navy-2); color: #ffffff; font-size: 13px; }
    .phase-banner-inner { display: flex; align-items: center; gap: 12px; padding-top: 8px; padding-bottom: 8px; flex-wrap: wrap; }
    .phase-cta { display: inline-block; margin-left: 4px; background: var(--ed-navy-ink); color: #ffffff; padding: 2px 8px; font-weight: 600; white-space: nowrap; }
    .phase-cta:hover { color: #ffffff; text-decoration: underline; }
    @media (min-width: 768px) { .phase-banner { display: block; } }

    /* Tier 2: MastheadTop (hidden on mobile per design.md) */
    .masthead-top { display: none; border-bottom: 1px solid var(--ed-rule); background: var(--ed-paper); }
    .masthead-top-inner { display: flex; align-items: center; gap: 20px; padding-top: 10px; padding-bottom: 10px; font-family: var(--font-serif-ed); font-size: 12px; color: var(--ed-ink-3); flex-wrap: wrap; }
    .masthead-top .sep { color: var(--ed-rule-strong); }
    .masthead-top .right { margin-left: auto; display: flex; align-items: center; gap: 16px; }
    .masthead-top a { color: var(--ed-ink-3); font-weight: 500; }
    .masthead-top a:hover { color: var(--ed-navy); text-decoration: underline; }
    @media (min-width: 768px) { .masthead-top { display: block; } }

    /* Flag & Eyebrow */
    .eyebrow { font-family: var(--font-mono-ed); font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.14em; color: var(--ed-ink-3); margin: 0; }
    .eyebrow-navy { color: var(--ed-navy); }
    .flag { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--ed-rule-strong); padding: 3px 8px; font-family: var(--font-mono-ed); font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.14em; white-space: nowrap; background: var(--ed-paper-2); color: var(--ed-ink-2); }
    .flag-inverse { border-color: #ffffff; background: #ffffff; color: var(--ed-navy-2); font-weight: 600; }
    .flag-healthy { border-color: var(--success-700); background: var(--success-700); color: #ffffff; }
    .flag-degraded { border-color: var(--ed-ink); background: var(--warning-500); color: var(--ed-ink); }
    .flag-broken { border-color: var(--ed-red); background: var(--ed-red); color: #ffffff; }
    .flag-blocked { border-color: var(--ed-rule-strong); background: var(--ed-paper-2); color: var(--ed-ink-2); }
    .flag-missing_url { border-color: var(--ed-rule-strong); background: transparent; color: var(--ed-ink-2); }
    .flag-footer { border-color: rgba(255,255,255,0.25); background: transparent; color: rgba(255,255,255,0.75); }

    /* PageMasthead (mobile-first single-column) */
    .page-masthead { background: var(--ed-paper-2); border-bottom: 1px solid var(--ed-ink); padding-top: 14px; padding-bottom: 14px; }
    .display-h1 { font-family: var(--font-serif-ed); font-weight: 700; font-size: 24px; line-height: 1.08; letter-spacing: -0.02em; color: var(--ed-ink); margin: 4px 0 0; }
    .lede { font-family: var(--font-sans-ed); font-size: 13px; line-height: 1.45; color: var(--ed-ink-2); margin: 6px 0 0; }
    @media (min-width: 768px) {
      .page-masthead { padding-top: 18px; padding-bottom: 18px; }
      .display-h1 { font-size: clamp(26px, 2.8vw, 32px); }
      .lede { font-size: 14px; }
    }

    /* Buttons */
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 42px; padding: 0 14px; font-family: var(--font-sans-ed); font-size: 13px; font-weight: 500; cursor: pointer; transition: background-color 0.15s, color 0.15s, border-color 0.15s; text-decoration: none; white-space: nowrap; width: 100%; }
    .btn-solid { border: 1px solid var(--ed-navy); background: var(--ed-navy); color: #ffffff; }
    .btn-solid:hover:not(:disabled) { border-color: var(--ed-navy-2); background: var(--ed-navy-2); color: #ffffff; }
    .btn-solid:disabled { opacity: 0.6; cursor: wait; }
    .btn-ghost { border: 1px solid var(--ed-navy); background: transparent; color: var(--ed-navy); }
    .btn-ghost:hover { background: var(--ed-navy); color: #ffffff; }
    .auth-bar { display: none; border-bottom: 1px solid var(--ed-ink); background: var(--ed-paper-2); padding: 12px 0; }
    .auth-bar.visible { display: block; }
    .auth-form { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .auth-input { height: 36px; border: 1px solid var(--ed-ink); background: #ffffff; padding: 0 12px; font-family: var(--font-sans-ed); font-size: 13px; color: var(--ed-ink); min-width: 220px; }
    .auth-input:focus { border-color: var(--ed-navy); outline: 2px solid var(--ed-navy); outline-offset: -2px; }
    @media (min-width: 640px) { .btn { width: auto; height: 36px; font-size: 12px; } }

    main { flex: 1 0 auto; background: var(--ed-paper); }
    .section { margin-top: 20px; }
    @media (min-width: 768px) { .section { margin-top: 28px; } }

    /* SectionHeader (mobile-first) */
    .section-header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin-bottom: 14px; }
    .section-header h2 { font-family: var(--font-serif-ed); font-size: 19px; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; color: var(--ed-ink); margin: 0; }
    .section-header .meta { width: 100%; font-size: 12px; color: var(--ed-ink-3); font-family: var(--font-mono-ed); font-variant-numeric: tabular-nums; }
    @media (min-width: 768px) {
      .section-header { margin-bottom: 20px; }
      .section-header h2 { font-size: 24px; }
      .section-header .meta { width: auto; margin-left: auto; font-size: 13px; }
    }

    /* Stat Strip (<dl>) (mobile-first 2 cols -> 4 cols -> 8 cols) */
    .stats-dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--ed-ink); border-bottom: 1px solid var(--ed-ink); background: var(--ed-paper); margin: 0; }
    .stat-cell { padding: 14px; border-right: 1px solid var(--ed-rule); border-bottom: 1px solid var(--ed-rule); }
    .stat-cell:nth-child(2n) { border-right: 0; }
    .stat-cell:nth-last-child(-n+2) { border-bottom: 0; }
    .stat-cell dt { font-family: var(--font-mono-ed); font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.14em; color: var(--ed-ink-3); margin: 0; }
    .stat-cell dd { font-family: var(--font-serif-ed); font-size: 26px; font-weight: 700; line-height: 1.1; color: var(--ed-ink); margin: 6px 0 0; font-variant-numeric: tabular-nums; }
    .stat-cell.stat-broken dd { color: var(--ed-red); }
    @media (min-width: 640px) {
      .stats-dl { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .stat-cell { border-bottom: 1px solid var(--ed-rule); }
      .stat-cell:nth-child(2n) { border-right: 1px solid var(--ed-rule); }
      .stat-cell:nth-child(4n) { border-right: 0; }
      .stat-cell:nth-last-child(-n+4) { border-bottom: 0; }
      .stat-cell dd { font-size: 30px; }
    }
    @media (min-width: 1024px) {
      .stats-dl { grid-template-columns: repeat(8, minmax(0, 1fr)); }
      .stat-cell { padding: 18px 14px; border-bottom: 0; border-right: 1px solid var(--ed-rule); }
      .stat-cell:nth-child(4n) { border-right: 1px solid var(--ed-rule); }
      .stat-cell:last-child { border-right: 0; }
      .stat-cell dt { font-size: 11px; }
      .stat-cell dd { font-size: 32px; }
    }

    /* DirectoryResults Controls (mobile-first) */
    .controls-row { display: grid; grid-template-columns: 1fr; gap: 10px; align-items: stretch; margin-bottom: 12px; }
    @media (min-width: 640px) { .controls-row { grid-template-columns: 1fr auto; gap: 16px; margin-bottom: 16px; } }
    .search-wrap { position: relative; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 14px; color: var(--ed-ink-3); pointer-events: none; }
    .search-input { width: 100%; height: 44px; border: 1px solid var(--ed-ink); background: #ffffff; padding: 0 14px 0 40px; font-family: var(--font-sans-ed); font-size: 14px; color: var(--ed-ink); }
    .search-input::placeholder { color: var(--ed-ink-4); font-style: italic; }
    .search-input:focus { border-color: var(--ed-navy); outline: 2px solid var(--ed-navy); outline-offset: -2px; }
    .view-toggle { display: inline-flex; border: 1px solid var(--ed-ink); height: 44px; justify-self: start; width: fit-content; }
    .view-btn { border: 0; background: #ffffff; color: var(--ed-ink); padding: 0 16px; font-family: var(--font-mono-ed); font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; cursor: pointer; }
    .view-btn.active { background: var(--ed-ink); color: #ffffff; }

    /* Status Filter Bar (1-line scrollable tabs) */
    .filter-bar { display: flex; flex-wrap: nowrap; gap: 6px; margin-bottom: 16px; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
    .filter-bar::-webkit-scrollbar { display: none; }
    .filter-tab { flex-shrink: 0; white-space: nowrap; min-height: 40px; padding: 0 12px; border: 1px solid var(--ed-rule-strong); background: #ffffff; color: var(--ed-ink-2); font-family: var(--font-mono-ed); font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.1em; cursor: pointer; transition: background-color 0.15s, border-color 0.15s; }
    .filter-tab:hover { border-color: var(--ed-navy); background: var(--ed-navy-tint); color: var(--ed-navy); }
    .filter-tab.active { border-color: var(--ed-navy); background: var(--ed-navy); color: #ffffff; }
    @media (min-width: 768px) { .filter-bar { gap: 8px; margin-bottom: 20px; } .filter-tab { min-height: 36px; padding: 0 14px; letter-spacing: 0.12em; } }

    /* List View Table */
    .table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; border-top: 1px solid var(--ed-ink); border-bottom: 1px solid var(--ed-ink); }
    table { width: 100%; border-collapse: collapse; font-size: 14px; background: #ffffff; }
    thead th { background: var(--ed-paper-2); border-bottom: 1px solid var(--ed-ink); padding: 12px 14px; text-align: left; font-family: var(--font-mono-ed); font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.14em; color: var(--ed-ink-3); white-space: nowrap; }
    tbody td { padding: 10px 14px; border-bottom: 1px solid var(--ed-rule); vertical-align: middle; color: var(--ed-ink-2); white-space: nowrap; }
    tbody tr:last-child td { border-bottom: 0; }
    tbody tr:hover { background: rgba(244, 247, 252, 0.6); }
    .cell-tool { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
    .cell-url { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
    .cell-reason { max-width: 360px; overflow: hidden; text-overflow: ellipsis; }
    .tool-title { font-family: var(--font-serif-ed); font-size: 14px; font-weight: 600; color: var(--ed-ink); }
    .tool-slug { font-family: var(--font-mono-ed); font-size: 11px; color: var(--ed-ink-3); margin-left: 6px; }
    .mono-cell { font-family: var(--font-mono-ed); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .url-link { font-size: 13px; text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; word-break: break-word; }
    .meta-sub { font-family: var(--font-mono-ed); font-size: 11px; color: var(--ed-ink-3); }
    .reason-line { font-size: 13px; color: var(--ed-ink-2); overflow-wrap: anywhere; }
    .reason-broken { color: var(--ed-red-ink); font-weight: 500; }

    /* Grid View Cards (mobile-first 1 col -> 2 cols -> 3 cols) */
    .cards-grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
    @media (min-width: 640px) { .cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; } }
    @media (min-width: 1024px) { .cards-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; } }
    .tool-card { border: 1px solid var(--ed-rule); background: #ffffff; padding: 18px; transition: border-color 0.15s; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .tool-card:hover { border-color: var(--ed-ink); }
    .tool-card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .tool-card h3 { font-family: var(--font-serif-ed); font-size: 17px; font-weight: 600; line-height: 1.3; color: var(--ed-ink); margin: 0; }
    .tool-card .tool-slug { margin-left: 0; margin-top: 2px; }
    @media (min-width: 768px) { .tool-card { padding: 24px; gap: 12px; } .tool-card h3 { font-size: 18px; } }

    /* Empty State & Notice */
    .empty-state { border: 1px dashed var(--ed-rule-strong); padding: 48px 16px; text-align: center; color: var(--ed-ink-2); }
    .notice-bar { border-left: 4px solid var(--ed-navy); background: var(--ed-paper-2); padding: 14px 16px; margin-bottom: 16px; display: none; }
    .notice-bar.visible { display: block; }

    /* Pagination */
    .pagination { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; flex-wrap: wrap; }
    .page-cells { display: flex; flex-wrap: wrap; gap: 6px; }
    .page-btn { height: 40px; min-width: 40px; padding: 0 12px; border: 1px solid var(--ed-rule-strong); background: #ffffff; color: var(--ed-ink); font-family: var(--font-mono-ed); font-size: 12px; cursor: pointer; }
    .page-btn:hover:not(:disabled) { border-color: var(--ed-navy); background: var(--ed-navy-tint); color: var(--ed-navy); }
    .page-btn.active { border-color: var(--ed-navy); background: var(--ed-navy); color: #ffffff; }
    .page-btn:disabled { opacity: 0.45; cursor: not-allowed; }

    /* Subheader PrimaryNav (mobile-first horizontal scroll -> desktop flex) */
    .subnav-bar { background: #ffffff; border-bottom: 1px solid var(--ed-ink); }
    .subnav-inner { display: flex; flex-direction: column; align-items: stretch; gap: 8px; padding-bottom: 10px; }
    .subnav-links { display: flex; align-items: stretch; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; border-bottom: 1px solid var(--ed-rule); }
    .subnav-links::-webkit-scrollbar { display: none; }
    .subnav-link { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; padding: 12px 14px; font-family: var(--font-serif-ed); font-size: 14px; font-weight: 600; color: var(--ed-ink-2); text-decoration: none; border-bottom: 2px solid transparent; transition: background-color 0.15s, color 0.15s; flex-shrink: 0; }
    .subnav-link:hover { background: var(--ed-navy-tint); color: var(--ed-navy); }
    .subnav-link.active { background: var(--ed-navy-tint); color: var(--ed-navy); border-bottom-color: var(--ed-navy); }
    .subnav-count { font-family: var(--font-mono-ed); font-size: 11px; font-weight: 500; }
    @media (min-width: 640px) {
      .subnav-inner { flex-direction: row; align-items: center; justify-content: space-between; padding-bottom: 0; }
      .subnav-links { border-bottom: 0; }
      .subnav-link { padding: 14px 18px; font-size: 16px; gap: 8px; }
      .subnav-count { font-size: 12px; }
    }

    /* Overview Page Blocks (mobile-first stacked -> 2-col desktop) */
    .overview-grid { display: grid; grid-template-columns: 1fr; gap: 20px; margin-top: 20px; }
    @media (min-width: 1024px) { .overview-grid { grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 32px; } }
    .panel-box { border: 1px solid var(--ed-rule); background: #ffffff; padding: 16px; display: flex; flex-direction: column; min-width: 0; }
    .panel-box h3 { font-family: var(--font-serif-ed); font-size: 17px; font-weight: 600; color: var(--ed-ink); margin: 0 0 12px; }
    @media (min-width: 768px) { .panel-box { padding: 24px; } .panel-box h3 { font-size: 19px; margin-bottom: 16px; } }
    .bar-list { border-top: 1px solid var(--ed-ink); border-bottom: 1px solid var(--ed-ink); }
    .bar-row { display: grid; grid-template-columns: 1fr auto auto; gap: 8px 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--ed-rule); font-size: 13px; }
    .bar-row .bar-track { grid-column: 1 / -1; height: 8px; background: var(--ed-paper-3); width: 100%; }
    .bar-row:last-child { border-bottom: 0; }
    .bar-fill { height: 100%; background: var(--ed-navy); }
    .bar-fill-red { height: 100%; background: var(--ed-red); }
    @media (min-width: 640px) {
      .bar-row { grid-template-columns: minmax(120px, 160px) 1fr 72px 54px; min-height: 56px; }
      .bar-row .bar-track { grid-column: auto; }
    }
    .perf-dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--ed-ink); border-bottom: 1px solid var(--ed-ink); margin: 0 0 16px; }
    .perf-cell { padding: 12px 10px; border-right: 1px solid var(--ed-rule); border-bottom: 1px solid var(--ed-rule); }
    .perf-cell:nth-child(2n) { border-right: 0; }
    .perf-cell dt { font-family: var(--font-mono-ed); font-size: 10px; text-transform: uppercase; letter-spacing: 0.14em; color: var(--ed-ink-3); }
    .perf-cell dd { font-family: var(--font-serif-ed); font-size: 22px; font-weight: 700; color: var(--ed-ink); margin: 4px 0 0; font-variant-numeric: tabular-nums; }
    @media (min-width: 640px) {
      .perf-dl { grid-template-columns: repeat(4, minmax(0, 1fr)); margin-bottom: 20px; }
      .perf-cell { padding: 14px 12px; border-bottom: 0; border-right: 1px solid var(--ed-rule); }
      .perf-cell:last-child { border-right: 0; }
      .perf-cell dd { font-size: 26px; }
    }

    /* Footer (mobile-first 1 col -> 3 cols) */
    footer { margin-top: 40px; background: var(--ed-navy-ink); color: rgba(255, 255, 255, 0.78); padding: 36px 0 24px; font-size: 13px; }
    .footer-grid { display: grid; grid-template-columns: 1fr; gap: 24px; border-bottom: 1px solid rgba(255, 255, 255, 0.12); padding-bottom: 28px; }
    @media (min-width: 768px) {
      footer { margin-top: 64px; padding: 48px 0 28px; }
      .footer-grid { grid-template-columns: 2fr 1fr 1fr; gap: 40px; padding-bottom: 36px; }
    }
    footer h3 { font-family: var(--font-mono-ed); font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.14em; color: #ffffff; margin: 0 0 14px; }
    footer a { color: rgba(255, 255, 255, 0.82); }
    footer a:hover { color: #ffffff; text-decoration: underline; }
    .footer-links { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
    .footer-bottom { padding-top: 20px; font-family: var(--font-mono-ed); font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: rgba(255, 255, 255, 0.7); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
  </style>
</head>
<body>
<div class="app-shell">
  <div class="phase-banner">
    <div class="container phase-banner-inner">
      <span class="flag flag-inverse">Monitor</span>
      <span>
        Automated health &amp; functional verification for the Civic Tech &amp; CSO Directory.
        <a class="phase-cta" href="https://civictech.ph/civictools" target="_blank" rel="noreferrer">Open Directory ↗</a>
      </span>
    </div>
  </div>

  <div class="masthead-top">
    <div class="container masthead-top-inner">
      <span id="meta-source">Source: ${escapeHtml(report.source)}</span>
      <span class="sep">|</span>
      <span id="meta-browser">Browser check: ${report.browserEnabled ? 'Headless Chrome' : 'HTTP only'}</span>
      <span class="sep">|</span>
      <span id="meta-duration" style="font-variant-numeric: tabular-nums;">Duration: ${(report.summary.durationMs / 1000).toFixed(1)}s</span>
      <nav class="right" aria-label="Utility">
        <a href="https://civictech.ph/civictools" target="_blank" rel="noreferrer">Directory</a>
        <a href="https://bettergov.ph" target="_blank" rel="noreferrer">BetterGov.ph</a>
      </nav>
    </div>
  </div>

  <header class="page-masthead">
    <div class="container">
      <p class="eyebrow eyebrow-navy">CivicTech.ph · Automated Tool Scanner</p>
      <h1 class="display-h1">CivicTools Status Report</h1>
      <p class="lede">
        Automated HTTP, TLS, soft-404, headless Chrome render, and runtime JavaScript verification for every tool on civictech.ph/civictools.
      </p>
    </div>
  </header>

  <nav class="subnav-bar" aria-label="Scanner sections">
    <div class="container subnav-inner">
      <div class="subnav-links" id="subnav-bar"></div>
      <button id="rescan-btn" class="btn btn-solid" type="button" style="display:none;">Run Fresh Scan</button>
    </div>
  </nav>

  <div id="refresh-auth-bar" class="auth-bar">
    <div class="container">
      <form id="refresh-auth-form" class="auth-form">
        <span class="eyebrow eyebrow-navy">Authorized Refresh</span>
        <input id="refresh-password" class="auth-input" type="password" placeholder="Enter refresh password" autocomplete="current-password" required />
        <button id="refresh-submit" class="btn btn-solid" type="submit">Trigger Scan</button>
        <button id="refresh-cancel" class="btn btn-ghost" type="button">Cancel</button>
      </form>
    </div>
  </div>

  <main>
    <div class="container">
      <div id="scan-notice" class="notice-bar" role="status" aria-live="polite" style="margin-top:24px;">
        <p class="eyebrow eyebrow-navy" style="margin-bottom:4px;">Scan Status</p>
        <div id="scan-notice-text" style="font-size:14px;color:var(--ed-ink);"></div>
      </div>

      <section id="overview-view" class="section" style="display:none;" aria-labelledby="overview-heading">
        <div class="section-header">
          <h2 id="overview-heading">Performance &amp; Health at a Glance</h2>
          <span class="meta" id="meta-generated">Generated: ${escapeHtml(report.generatedAt)}</span>
        </div>
        <dl class="stats-dl" id="stats-dl"></dl>
        <div id="overview-body"></div>
      </section>

      <section id="history-view" class="section" style="display:none;" aria-labelledby="history-heading">
        <div class="section-header">
          <h2 id="history-heading">Historical Uptime &amp; Scan Trends</h2>
          <span class="meta" id="history-meta">Rolling 30-day history</span>
        </div>
        <div id="history-body"></div>
      </section>

      <section id="directory-view" class="section" style="display:none;" aria-labelledby="results-heading">
        <div class="section-header">
          <h2 id="results-heading">Directory Verification Results</h2>
          <span class="meta" id="showing-meta"></span>
        </div>

        <div class="controls-row" style="grid-template-columns: 1fr auto;">
          <div class="search-wrap">
            <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="q" class="search-input" type="search" aria-label="Filter tools" placeholder="Try: bettergov or ENOTFOUND" />
          </div>
          <div class="view-toggle" role="group" aria-label="View mode">
            <button id="view-list" class="view-btn active" type="button">List</button>
            <button id="view-grid" class="view-btn" type="button">Grid</button>
          </div>
        </div>

        <div id="filter-bar" class="filter-bar" role="tablist" aria-label="Filter by health status"></div>

        <div id="results-container"></div>

        <nav id="pagination" class="pagination" aria-label="Pagination"></nav>
      </section>
    </div>
  </main>

  <footer>
    <div class="container">
      <div class="footer-grid">
        <div>
          <p style="font-family:var(--font-serif-ed);font-size:18px;font-weight:700;color:#fff;margin:0 0 10px;">BETTERGOV.PH</p>
          <p style="margin:0 0 14px;max-width:340px;color:rgba(255,255,255,0.68);line-height:1.55;">
            CivicTools Scanner is an open-source monitoring utility verifying public-interest projects and CSO websites listed on CivicTech Journal.
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="flag flag-footer">BetterGov.ph</span>
            <span class="flag flag-footer">Open Source</span>
          </div>
        </div>
        <div>
          <h3>Resources</h3>
          <ul class="footer-links">
            <li><a href="https://civictech.ph/civictools" target="_blank" rel="noreferrer">CivicTech Directory</a></li>
            <li><a href="https://civictech.ph/api/directory" target="_blank" rel="noreferrer">Directory JSON API</a></li>
            <li><a href="https://bettergov.ph" target="_blank" rel="noreferrer">BetterGov.ph Portal</a></li>
          </ul>
        </div>
        <div>
          <h3>Data &amp; Export</h3>
          <ul class="footer-links">
            <li><a href="/api/report" target="_blank" rel="noreferrer">Raw JSON Report</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>BETTERGOV.PH Design System · Square-Cornered Editorial Broadsheet</span>
        <span id="footer-count">${report.summary.scannedEntries} entries verified</span>
      </div>
    </div>
  </footer>
</div>

<script>
const REPORT = ${payloadJson};
const PAGE_SIZE = 50;
let activeRoute = 'overview'; // 'overview' | 'projects' | 'betterlgu' | 'api' | 'cso'
let statusFilter = 'all';
let viewMode = window.innerWidth < 768 ? 'grid' : 'list';
let currentPage = 1;

function getEntryCategory(r) {
  if (r.kind === 'cso') return 'cso';
  const slug = String(r.slug || '').toLowerCase();
  const title = String(r.title || '').toLowerCase();
  if (slug.startsWith('betterlgu') || title.includes('betterlgu')) return 'betterlgu';
  if (slug.split('-').includes('api') || title.split(/\\s+/).includes('api')) return 'api';
  return 'projects';
}

function routeFromPathname(pathname) {
  const p = String(pathname || '/').replace(/\\/+$/, '') || '/';
  if (p === '/history') return 'history';
  if (p === '/projects') return 'projects';
  if (p === '/betterlgu') return 'betterlgu';
  if (p === '/api') return 'api';
  if (p === '/cso' || p === '/csos') return 'cso';
  return 'overview';
}

function navigateTo(route, push = true) {
  activeRoute = route;
  statusFilter = 'all';
  currentPage = 1;
  if (push && location.protocol.startsWith('http')) {
    const targetPath = route === 'overview' ? '/overview' : '/' + route;
    if (location.pathname !== targetPath) {
      history.pushState({ route }, '', targetPath);
    }
  }
  renderApp();
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripProto(u) {
  return String(u || '').replace(/^https?:\\/\\//i, '').replace(/\\/$/, '');
}

const s = REPORT.summary;
const checkedTotal = REPORT.results.filter(r => r.overallStatus !== 'missing_url').length;
const healthRatePct = checkedTotal ? Math.round((s.healthy / checkedTotal) * 100) : 0;
const statItems = [
  ['Scanned', s.scannedEntries, ''],
  ['Healthy', s.healthy, ''],
  ['Healthy Rate', healthRatePct + '%', ''],
  ['Degraded', s.degraded, ''],
  ['Broken', s.broken, 'stat-broken'],
  ['Blocked', s.blocked, ''],
  ['Missing URL', s.missingUrl, ''],
  ['Broken Repos', s.repoBroken, ''],
];
document.getElementById('stats-dl').innerHTML = statItems.map(([label, val, cls]) =>
  '<div class="stat-cell ' + cls + '"><dt>' + esc(label) + '</dt><dd>' + esc(val) + '</dd></div>'
).join('');

function renderSubnav() {
  const counts = { projects: 0, betterlgu: 0, api: 0, cso: 0 };
  for (const r of REPORT.results) counts[getEntryCategory(r)]++;
  const items = [
    ['overview', '/overview', 'Overview', null],
    ['history', '/history', 'History', null],
    ['projects', '/projects', 'Projects', counts.projects],
    ['betterlgu', '/betterlgu', 'BetterLGU', counts.betterlgu],
    ['api', '/api', 'API', counts.api],
    ['cso', '/cso', 'CSOs', counts.cso],
  ];
  const bar = document.getElementById('subnav-bar');
  bar.innerHTML = items.map(([route, href, label, count]) =>
    '<a href="' + href + '" data-route="' + route + '" class="subnav-link ' + (activeRoute === route ? 'active' : '') + '">' +
      esc(label) +
      (count !== null ? ' <span class="subnav-count">(' + count + ')</span>' : '') +
    '</a>'
  ).join('');
  bar.querySelectorAll('a').forEach(a => {
    a.onclick = (e) => {
      e.preventDefault();
      navigateTo(a.dataset.route, true);
    };
  });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function renderOverview() {
  const latencies = [];
  const browserLoads = [];
  const withTargets = [];
  for (const r of REPORT.results) {
    for (const t of r.targets) {
      if (t.http.latencyMs > 0) {
        latencies.push(t.http.latencyMs);
        withTargets.push({ r, t });
      }
      if (t.browser && t.browser.loadTimeMs > 0) {
        browserLoads.push(t.browser.loadTimeMs);
      }
    }
  }
  latencies.sort((a, b) => a - b);
  const avgLat = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const p50Lat = percentile(latencies, 50);
  const p95Lat = percentile(latencies, 95);
  const maxLat = latencies.length ? latencies[latencies.length - 1] : 0;
  const avgBrowser = browserLoads.length ? Math.round(browserLoads.reduce((a, b) => a + b, 0) / browserLoads.length) : 0;

  const catMeta = [
    ['projects', 'Projects', '/projects'],
    ['betterlgu', 'BetterLGU', '/betterlgu'],
    ['api', 'API', '/api'],
    ['cso', 'CSOs', '/cso'],
  ];
  const catRowsHtml = catMeta.map(([key, label, href]) => {
    const items = REPORT.results.filter(r => getEntryCategory(r) === key);
    const healthy = items.filter(r => r.overallStatus === 'healthy').length;
    const degraded = items.filter(r => r.overallStatus === 'degraded').length;
    const broken = items.filter(r => r.overallStatus === 'broken').length;
    const checked = items.filter(r => r.overallStatus !== 'missing_url').length;
    const pct = checked ? Math.round((healthy / checked) * 100) : 0;
    return '<div class="bar-row">' +
      '<div><a href="' + href + '" data-ov-route="' + key + '" style="font-weight:600;text-decoration:underline;text-underline-offset:2px;">' + esc(label) + ' (' + items.length + ')</a><div class="meta-sub">' + broken + ' broken · ' + degraded + ' degraded</div></div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="mono-cell" style="text-align:right;">' + healthy + '/' + checked + '</div>' +
      '<div class="mono-cell" style="text-align:right;">' + pct + '%</div>' +
    '</div>';
  }).join('');

  const buckets = [
    ['< 500ms', latencies.filter(x => x < 500).length],
    ['500ms – 1.5s', latencies.filter(x => x >= 500 && x < 1500).length],
    ['1.5s – 3s', latencies.filter(x => x >= 1500 && x < 3000).length],
    ['> 3s', latencies.filter(x => x >= 3000).length],
  ];
  const bucketRowsHtml = buckets.map(([label, count]) => {
    const pct = latencies.length ? Math.round((count / latencies.length) * 100) : 0;
    return '<div class="bar-row">' +
      '<div class="mono-cell">' + esc(label) + '</div>' +
      '<div class="bar-track"><div class="' + (label === '> 3s' ? 'bar-fill-red' : 'bar-fill') + '" style="width:' + pct + '%"></div></div>' +
      '<div class="mono-cell" style="text-align:right;">' + count + ' URLs</div>' +
      '<div class="mono-cell" style="text-align:right;">' + pct + '%</div>' +
    '</div>';
  }).join('');

  const slowest = [...withTargets].sort((a, b) => b.t.http.latencyMs - a.t.http.latencyMs).slice(0, 10);
  const brokenList = REPORT.results.filter(r => r.overallStatus === 'broken');
  const totalChecked = REPORT.results.filter(r => r.overallStatus !== 'missing_url').length;
  const overallHealthPct = totalChecked ? Math.round((s.healthy / totalChecked) * 100) : 0;
  const needsAttention = s.broken + s.degraded;

  document.getElementById('overview-body').innerHTML =
    '<div class="overview-grid">' +
      '<div class="panel-box">' +
        '<p class="eyebrow eyebrow-navy" style="margin-bottom:6px;">Directory Health by Group</p>' +
        '<h3>Healthy Rate Across Checked URLs</h3>' +
        '<dl class="perf-dl">' +
          '<div class="perf-cell"><dt>Healthy Rate</dt><dd>' + overallHealthPct + '%</dd></div>' +
          '<div class="perf-cell"><dt>Checked</dt><dd>' + totalChecked + '</dd></div>' +
          '<div class="perf-cell"><dt>Attention</dt><dd style="color:var(--ed-red);">' + needsAttention + '</dd></div>' +
          '<div class="perf-cell"><dt>Missing URL</dt><dd>' + s.missingUrl + '</dd></div>' +
        '</dl>' +
        '<div class="bar-list">' + catRowsHtml + '</div>' +
        '<div class="meta-sub" style="margin-top:10px;">' + totalChecked + ' of ' + s.scannedEntries + ' entries have a live URL; ' + s.repoBroken + ' broken repository link(s).</div>' +
      '</div>' +
      '<div class="panel-box">' +
        '<p class="eyebrow eyebrow-navy" style="margin-bottom:6px;">Response Latency</p>' +
        '<h3>HTTP &amp; Headless Chrome Timing</h3>' +
        '<dl class="perf-dl">' +
          '<div class="perf-cell"><dt>Median (p50)</dt><dd>' + p50Lat + 'ms</dd></div>' +
          '<div class="perf-cell"><dt>p95 Latency</dt><dd>' + p95Lat + 'ms</dd></div>' +
          '<div class="perf-cell"><dt>Average HTTP</dt><dd>' + avgLat + 'ms</dd></div>' +
          '<div class="perf-cell"><dt>Avg Chrome</dt><dd>' + avgBrowser + 'ms</dd></div>' +
        '</dl>' +
        '<div class="bar-list">' + bucketRowsHtml + '</div>' +
        '<div class="meta-sub" style="margin-top:10px;">Max recorded HTTP latency: ' + maxLat + 'ms across ' + latencies.length + ' checked URLs.</div>' +
      '</div>' +
    '</div>' +
    '<div class="section">' +
      '<div class="section-header"><h2>Slowest Live Targets (Top 10)</h2><span class="meta">Sorted by HTTP response time</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Status</th><th>Tool / Organization</th><th>Group</th><th>Target URL</th><th>HTTP / Latency</th><th>Verification Details</th></tr></thead><tbody>' +
      slowest.map(({ r, t }) => '<tr>' +
        '<td><span class="flag flag-' + esc(r.overallStatus) + '">' + esc(r.overallStatus.replace('_', ' ')) + '</span></td>' +
        '<td class="cell-tool"><span class="tool-title">' + esc(r.title) + '</span><span class="tool-slug">' + esc(r.slug) + '</span></td>' +
        '<td class="mono-cell">' + esc(getEntryCategory(r)) + '</td>' +
        '<td class="cell-url"><a class="url-link" href="' + esc(t.url) + '" target="_blank" rel="noreferrer">' + esc(stripProto(t.url)) + '</a></td>' +
        '<td class="mono-cell">' + esc(t.http.statusCode ?? 'ERR') + ' · ' + esc(t.http.latencyMs) + 'ms' + (t.browser ? ' · ' + t.browser.loadTimeMs + 'ms Chrome' : '') + '</td>' +
        '<td class="cell-reason">' + formatReasons(r, true) + '</td>' +
      '</tr>').join('') +
      '</tbody></table></div>' +
    '</div>' +
    '<div class="section">' +
      '<div class="section-header"><h2>Broken Tools Requiring Attention (' + brokenList.length + ')</h2><span class="meta">HTTP errors, DNS/TLS failures, blank renders, timeouts</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Status</th><th>Tool / Organization</th><th>Group</th><th>Target URL(s)</th><th>HTTP / Latency</th><th>Verification Details</th></tr></thead><tbody>' +
      brokenList.map(r => '<tr>' +
        '<td><span class="flag flag-broken">broken</span></td>' +
        '<td class="cell-tool"><span class="tool-title">' + esc(r.title) + '</span><span class="tool-slug">' + esc(r.slug) + '</span></td>' +
        '<td class="mono-cell">' + esc(getEntryCategory(r)) + '</td>' +
        '<td class="cell-url">' + formatTargets(r, true) + '</td>' +
        '<td>' + formatMetrics(r, true) + '</td>' +
        '<td class="cell-reason">' + formatReasons(r, true) + '</td>' +
      '</tr>').join('') +
      '</tbody></table></div>' +
    '</div>';

  document.querySelectorAll('[data-ov-route]').forEach(a => {
    a.onclick = (e) => {
      e.preventDefault();
      navigateTo(a.dataset.ovRoute, true);
    };
  });
}

function renderFilterBar() {
  const inCat = REPORT.results.filter(r => getEntryCategory(r) === activeRoute);
  const counts = { broken: 0, degraded: 0, blocked: 0, healthy: 0, missing_url: 0 };
  for (const r of inCat) counts[r.overallStatus] = (counts[r.overallStatus] || 0) + 1;
  const statusTabs = [
    ['all', 'All (' + inCat.length + ')'],
    ['broken', 'Broken (' + counts.broken + ')'],
    ['degraded', 'Degraded (' + counts.degraded + ')'],
    ['blocked', 'Blocked (' + counts.blocked + ')'],
    ['healthy', 'Healthy (' + counts.healthy + ')'],
    ['missing_url', 'Missing URL (' + counts.missing_url + ')'],
  ];
  const bar = document.getElementById('filter-bar');
  bar.innerHTML = statusTabs.map(([key, label]) =>
    '<button type="button" role="tab" aria-selected="' + (statusFilter === key) + '" class="filter-tab ' + (statusFilter === key ? 'active' : '') + '" data-st="' + key + '">' + esc(label) + '</button>'
  ).join('');
  bar.querySelectorAll('button').forEach(btn => {
    btn.onclick = () => {
      statusFilter = btn.dataset.st;
      currentPage = 1;
      renderFilterBar();
      renderResults();
    };
  });
}

function getFiltered() {
  const q = document.getElementById('q').value.trim().toLowerCase();
  return REPORT.results.filter(r => {
    if (getEntryCategory(r) !== activeRoute) return false;
    if (statusFilter !== 'all' && r.overallStatus !== statusFilter) return false;
    if (q) {
      const hay = (r.title + ' ' + r.slug + ' ' + r.reasons.join(' ') + ' ' + r.targets.map(t => t.url).join(' ')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function syncViewToggleButtons() {
  document.getElementById('view-list').classList.toggle('active', viewMode === 'list');
  document.getElementById('view-grid').classList.toggle('active', viewMode === 'grid');
}

let cachedHistory = null;

async function renderHistory() {
  const body = document.getElementById('history-body');
  if (!cachedHistory) {
    body.innerHTML = '<div class="empty-state"><p style="margin:0;font-size:14px;">Loading historical snapshots...</p></div>';
    try {
      const res = await fetch('/history.json');
      if (res.ok) cachedHistory = await res.json();
    } catch {}
    if (!cachedHistory) {
      cachedHistory = { version: 1, retentionDays: 30, snapshots: [] };
    }
  }

  const snaps = Array.isArray(cachedHistory.snapshots) ? cachedHistory.snapshots : [];
  const metaEl = document.getElementById('history-meta');
  metaEl.textContent = snaps.length + ' snapshot(s) · ' + (cachedHistory.retentionDays || 30) + '-day retention';

  if (snaps.length === 0) {
    body.innerHTML = '<div class="empty-state"><p style="font-family:var(--font-serif-ed);font-size:20px;font-weight:600;margin:0 0 8px;">No historical snapshots yet</p><p style="margin:0;font-size:14px;">Snapshots are recorded automatically on every 2-hour scan and manual refresh.</p></div>';
    return;
  }

  const latest = snaps[snaps.length - 1];
  const latestChecked = Math.max(1, (latest.summary.scanned || 0) - (latest.summary.missingUrl || 0));
  const latestPct = Math.round(((latest.summary.healthy || 0) / latestChecked) * 100);

  let transitions = 0;
  for (let i = 1; i < snaps.length; i++) {
    const prevTools = snaps[i - 1].tools || {};
    const curTools = snaps[i].tools || {};
    for (const slug of Object.keys(curTools)) {
      if (prevTools[slug] && prevTools[slug].s !== curTools[slug].s) transitions++;
    }
  }

  // Per-tool 30-day rollup
  const toolAgg = {};
  const titleBySlug = {};
  for (const r of REPORT.results) titleBySlug[r.slug] = r.title;
  for (const snap of snaps) {
    const tools = snap.tools || {};
    for (const [slug, info] of Object.entries(tools)) {
      if (!toolAgg[slug]) toolAgg[slug] = { slug, checks: 0, nonMissing: 0, healthy: 0, msSum: 0, msCount: 0, latest: info.s };
      const a = toolAgg[slug];
      a.checks++;
      a.latest = info.s;
      if (info.s !== 'missing_url') {
        a.nonMissing++;
        if (info.s === 'healthy') a.healthy++;
      }
      if (typeof info.ms === 'number' && info.ms > 0) {
        a.msSum += info.ms;
        a.msCount++;
      }
    }
  }

  const rollupRows = Object.values(toolAgg)
    .filter(a => a.nonMissing > 0)
    .map(a => ({
      ...a,
      title: titleBySlug[a.slug] || a.slug,
      uptime: Math.round((a.healthy / a.nonMissing) * 100),
      avgMs: a.msCount ? Math.round(a.msSum / a.msCount) : null,
    }))
    .sort((a, b) => a.uptime - b.uptime || (b.avgMs || 0) - (a.avgMs || 0));

  const recentSnaps = [...snaps].reverse().slice(0, 30);

  body.innerHTML =
    '<dl class="perf-dl" style="border-bottom:1px solid var(--ed-ink);margin-bottom:24px;">' +
      '<div class="perf-cell"><dt>Snapshots</dt><dd>' + snaps.length + '</dd></div>' +
      '<div class="perf-cell"><dt>Retention</dt><dd>' + (cachedHistory.retentionDays || 30) + 'd</dd></div>' +
      '<div class="perf-cell"><dt>Latest Healthy</dt><dd>' + latestPct + '%</dd></div>' +
      '<div class="perf-cell"><dt>Status Flips</dt><dd>' + transitions + '</dd></div>' +
    '</dl>' +
    '<div class="section">' +
      '<div class="section-header"><h2>Recent Scan Snapshots</h2><span class="meta">Newest first (up to 30 runs)</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Timestamp (UTC)</th><th>Scanned</th><th>Healthy</th><th>Degraded</th><th>Broken</th><th>Blocked</th><th>Healthy Rate</th></tr></thead><tbody>' +
      recentSnaps.map(sp => {
        const chk = Math.max(1, (sp.summary.scanned || 0) - (sp.summary.missingUrl || 0));
        const pct = Math.round(((sp.summary.healthy || 0) / chk) * 100);
        return '<tr>' +
          '<td class="mono-cell">' + esc(sp.t) + '</td>' +
          '<td class="mono-cell">' + esc(sp.summary.scanned) + '</td>' +
          '<td class="mono-cell">' + esc(sp.summary.healthy) + '</td>' +
          '<td class="mono-cell">' + esc(sp.summary.degraded) + '</td>' +
          '<td class="mono-cell" style="color:var(--ed-red-ink);font-weight:600;">' + esc(sp.summary.broken) + '</td>' +
          '<td class="mono-cell">' + esc(sp.summary.blocked) + '</td>' +
          '<td class="mono-cell">' + pct + '%</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>' +
    '</div>' +
    '<div class="section">' +
      '<div class="section-header"><h2>30-Day Tool Uptime &amp; Avg Latency</h2><span class="meta">Sorted by lowest uptime first (' + rollupRows.length + ' checked tools)</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Latest</th><th>Tool / Organization</th><th>Uptime %</th><th>Healthy / Checks</th><th>Avg Latency</th></tr></thead><tbody>' +
      rollupRows.slice(0, 100).map(a => '<tr>' +
        '<td><span class="flag flag-' + esc(a.latest) + '">' + esc(a.latest.replace('_', ' ')) + '</span></td>' +
        '<td class="cell-tool"><span class="tool-title">' + esc(a.title) + '</span><span class="tool-slug">' + esc(a.slug) + '</span></td>' +
        '<td class="mono-cell" style="' + (a.uptime < 100 ? 'color:var(--ed-red-ink);font-weight:600;' : '') + '">' + a.uptime + '%</td>' +
        '<td class="mono-cell">' + a.healthy + ' / ' + a.nonMissing + '</td>' +
        '<td class="mono-cell">' + (a.avgMs !== null ? a.avgMs + 'ms' : '—') + '</td>' +
      '</tr>').join('') +
      '</tbody></table></div>' +
    '</div>';
}

function renderApp() {
  renderSubnav();
  syncViewToggleButtons();
  const ovEl = document.getElementById('overview-view');
  const histEl = document.getElementById('history-view');
  const dirEl = document.getElementById('directory-view');
  if (activeRoute === 'overview') {
    ovEl.style.display = 'block';
    histEl.style.display = 'none';
    dirEl.style.display = 'none';
    renderOverview();
  } else if (activeRoute === 'history') {
    ovEl.style.display = 'none';
    histEl.style.display = 'block';
    dirEl.style.display = 'none';
    void renderHistory();
  } else {
    ovEl.style.display = 'none';
    histEl.style.display = 'none';
    dirEl.style.display = 'block';
    const names = { projects: 'Projects', betterlgu: 'BetterLGU', api: 'API', cso: 'CSOs' };
    document.getElementById('results-heading').textContent = (names[activeRoute] || 'Directory') + ' Verification Results';
    renderFilterBar();
    renderResults();
  }
}

function formatTargets(r, inline = false) {
  if (!r.targets.length) return '<span class="meta-sub">—</span>';
  const parts = r.targets.map(t =>
    '<a class="url-link" href="' + esc(t.url) + '" target="_blank" rel="noreferrer">' + esc(stripProto(t.url)) + '</a>' +
    (r.targets.length > 1 ? ' <span class="meta-sub">(' + esc(t.targetType) + ')</span>' : '')
  );
  return inline ? parts.join(' <span class="meta-sub">·</span> ') : parts.map(p => '<div>' + p + '</div>').join('');
}

function formatMetrics(r, inline = false) {
  if (!r.targets.length) return '<span class="meta-sub">—</span>';
  const parts = r.targets.map(t => {
    const code = t.http.statusCode ?? 'ERR';
    const chars = t.browser ? ' · ' + t.browser.visibleTextLength + ' chars' : '';
    return esc(code) + ' · ' + esc(t.http.latencyMs) + 'ms' + esc(chars);
  });
  return inline
    ? '<span class="mono-cell">' + parts.join(' | ') + '</span>'
    : parts.map(p => '<div class="mono-cell">' + p + '</div>').join('');
}

function formatReasonsText(r) {
  const parts = [...r.reasons];
  if (r.repo && !r.repo.ok) {
    parts.push('Repo broken: ' + stripProto(r.repo.url) + ' (' + r.repo.error + ')');
  }
  return parts.length ? parts.join(' ; ') : 'OK — rendered cleanly';
}

function formatReasons(r, inline = false) {
  const isBroken = r.overallStatus === 'broken';
  if (inline) {
    const text = formatReasonsText(r);
    const cls = r.reasons.length || (r.repo && !r.repo.ok) ? (isBroken ? 'reason-line reason-broken' : 'reason-line') : 'meta-sub';
    return '<span class="' + cls + '" title="' + esc(text) + '">' + esc(text) + '</span>';
  }
  const base = r.reasons.length
    ? r.reasons.map(msg => '<div class="reason-line ' + (isBroken ? 'reason-broken' : '') + '">' + esc(msg) + '</div>').join('')
    : '<span class="meta-sub">OK — rendered cleanly</span>';
  const repo = r.repo && !r.repo.ok
    ? '<div class="reason-line reason-broken" style="margin-top:4px;">Repo broken: <a class="url-link" href="' + esc(r.repo.url) + '" target="_blank" rel="noreferrer">' + esc(stripProto(r.repo.url)) + '</a> (' + esc(r.repo.error) + ')</div>'
    : '';
  return base + repo;
}

function renderResults() {
  const items = getFiltered();
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  const start = (currentPage - 1) * PAGE_SIZE;
  const slice = items.slice(start, start + PAGE_SIZE);

  document.getElementById('showing-meta').textContent =
    items.length === 0 ? '0 results' : 'Showing ' + (start + 1) + '–' + (start + slice.length) + ' of ' + items.length;

  const container = document.getElementById('results-container');
  if (items.length === 0) {
    container.innerHTML = '<div class="empty-state"><p style="font-family:var(--font-serif-ed);font-size:20px;font-weight:600;margin:0 0 8px;">No matching tools found</p><p style="margin:0;font-size:14px;">Try clearing your search query or switching the status filter.</p></div>';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  if (viewMode === 'list') {
    container.innerHTML = '<div class="table-wrap"><table><thead><tr>' +
      '<th>Status</th><th>Tool / Organization</th><th>Kind</th><th>Target URL(s)</th><th>HTTP / Latency</th><th>Verification Details</th>' +
      '</tr></thead><tbody>' +
      slice.map(r => '<tr>' +
        '<td><span class="flag flag-' + esc(r.overallStatus) + '">' + esc(r.overallStatus.replace('_', ' ')) + '</span></td>' +
        '<td class="cell-tool" title="' + esc(r.title + ' (' + r.slug + ')') + '"><span class="tool-title">' + esc(r.title) + '</span><span class="tool-slug">' + esc(r.slug) + '</span></td>' +
        '<td class="mono-cell">' + esc(r.kind) + '</td>' +
        '<td class="cell-url">' + formatTargets(r, true) + '</td>' +
        '<td>' + formatMetrics(r, true) + '</td>' +
        '<td class="cell-reason">' + formatReasons(r, true) + '</td>' +
      '</tr>').join('') +
      '</tbody></table></div>';
  } else {
    container.innerHTML = '<div class="cards-grid">' +
      slice.map(r => '<article class="tool-card">' +
        '<div class="tool-card-top"><span class="flag flag-' + esc(r.overallStatus) + '">' + esc(r.overallStatus.replace('_', ' ')) + '</span><span class="mono-cell" style="color:var(--ed-ink-3);">' + esc(r.kind) + '</span></div>' +
        '<div><h3>' + esc(r.title) + '</h3><div class="tool-slug">' + esc(r.slug) + '</div></div>' +
        '<div>' + formatTargets(r) + '</div>' +
        '<div>' + formatMetrics(r) + '</div>' +
        '<div style="border-top:1px solid var(--ed-rule);padding-top:10px;">' + formatReasons(r) + '</div>' +
      '</article>').join('') +
      '</div>';
  }

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  const nav = document.getElementById('pagination');
  if (totalPages <= 1) { nav.innerHTML = ''; return; }
  let html = '<div class="page-cells">';
  html += '<button type="button" class="page-btn" ' + (currentPage === 1 ? 'disabled' : '') + ' data-p="' + (currentPage - 1) + '">Prev</button>';
  for (let p = 1; p <= totalPages; p++) {
    html += '<button type="button" class="page-btn ' + (p === currentPage ? 'active' : '') + '" data-p="' + p + '">' + p + '</button>';
  }
  html += '<button type="button" class="page-btn" ' + (currentPage === totalPages ? 'disabled' : '') + ' data-p="' + (currentPage + 1) + '">Next</button>';
  html += '</div>';
  nav.innerHTML = html;
  nav.querySelectorAll('button').forEach(b => {
    b.onclick = () => {
      const p = Number(b.dataset.p);
      if (p >= 1 && p <= totalPages) {
        currentPage = p;
        renderResults();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
  });
}

document.getElementById('q').oninput = () => { currentPage = 1; renderResults(); };
document.getElementById('view-list').onclick = () => {
  viewMode = 'list';
  document.getElementById('view-list').classList.add('active');
  document.getElementById('view-grid').classList.remove('active');
  renderResults();
};
document.getElementById('view-grid').onclick = () => {
  viewMode = 'grid';
  document.getElementById('view-grid').classList.add('active');
  document.getElementById('view-list').classList.remove('active');
  renderResults();
};

// Enable live re-scan button on localhost (instant) and Cloudflare Pages (password-protected)
if (location.protocol.startsWith('http')) {
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const btn = document.getElementById('rescan-btn');
  const notice = document.getElementById('scan-notice');
  const noticeText = document.getElementById('scan-notice-text');
  const authBar = document.getElementById('refresh-auth-bar');
  const authForm = document.getElementById('refresh-auth-form');
  const authInput = document.getElementById('refresh-password');
  const authSubmit = document.getElementById('refresh-submit');
  const authCancel = document.getElementById('refresh-cancel');

  btn.style.display = 'inline-flex';
  btn.onclick = async () => {
    if (!isLocal) {
      authBar.classList.toggle('visible');
      if (authBar.classList.contains('visible')) authInput.focus();
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Scanning...';
    notice.classList.add('visible');
    noticeText.textContent = 'Starting scan against https://civictech.ph/api/directory...';
    try {
      const res = await fetch('/api/scan', { method: 'POST' });
      const data = await res.json();
      if (!res.ok && res.status !== 409) throw new Error(data.error || 'Failed to start scan');

      while (true) {
        await new Promise(r => setTimeout(r, 1500));
        const stRes = await fetch('/api/scan-status');
        const st = await stRes.json();
        if (st.total > 0) {
          noticeText.textContent = 'Scanning ' + st.completed + ' / ' + st.total +
            (st.lastSlug ? ' (' + st.lastSlug + ': ' + st.lastStatus + ')' : '') + '...';
        }
        if (!st.running) {
          if (st.error) throw new Error(st.error);
          location.reload();
          return;
        }
      }
    } catch (err) {
      noticeText.textContent = 'Scan error: ' + (err.message || err);
      btn.disabled = false;
      btn.textContent = 'Run Fresh Scan';
    }
  };

  authCancel.onclick = () => {
    authBar.classList.remove('visible');
    authInput.value = '';
  };

  authForm.onsubmit = async (e) => {
    e.preventDefault();
    const password = authInput.value;
    if (!password) return;
    authSubmit.disabled = true;
    authSubmit.textContent = 'Triggering...';
    notice.classList.add('visible');
    noticeText.textContent = 'Verifying password and dispatching scan workflow...';
    try {
      const res = await fetch('/api/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Refresh failed');
      authBar.classList.remove('visible');
      authInput.value = '';
      noticeText.textContent = data.message || 'Scan workflow triggered! Dashboard will update in ~2–3 minutes.';
    } catch (err) {
      noticeText.textContent = 'Refresh error: ' + (err.message || err);
    } finally {
      authSubmit.disabled = false;
      authSubmit.textContent = 'Trigger Scan';
    }
  };
}

window.addEventListener('popstate', () => {
  navigateTo(routeFromPathname(location.pathname), false);
});

activeRoute = routeFromPathname(location.pathname);
renderApp();
</script>
</body>
</html>`;
}

export async function writeReports(
  report: ScanReport,
  outDir: string
): Promise<{ jsonPath: string; mdPath: string; htmlPath: string }> {
  await mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'report.json');
  const mdPath = path.join(outDir, 'report.md');
  const htmlPath = path.join(outDir, 'report.html');

  await Promise.all([
    writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8'),
    writeFile(mdPath, formatMarkdownReport(report), 'utf8'),
    writeFile(htmlPath, formatHtmlReport(report), 'utf8'),
  ]);

  return { jsonPath, mdPath, htmlPath };
}
