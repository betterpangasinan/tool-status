export type EntryKind = 'project' | 'cso';

export interface DirectoryEntry {
  slug: string;
  kind: EntryKind;
  title: string;
  summary: string;
  status: string;
  sectors: string[];
  owner?: string;
  repoUrl?: string;
  website?: string;
  demo?: string;
  featured?: boolean;
}

export type ToolHealthStatus =
  | 'healthy'
  | 'degraded'
  | 'broken'
  | 'blocked'
  | 'missing_url';

export interface HttpCheckResult {
  url: string;
  ok: boolean;
  statusCode: number | null;
  finalUrl: string | null;
  redirected: boolean;
  latencyMs: number;
  contentType: string | null;
  title: string | null;
  bodyBytes: number;
  isSpaShell: boolean;
  botProtected: boolean;
  softError: string | null;
  error: string | null;
}

export interface BrowserCheckResult {
  url: string;
  ok: boolean;
  finalUrl: string | null;
  statusCode: number | null;
  loadTimeMs: number;
  title: string | null;
  visibleTextLength: number;
  visibleTextSample: string;
  pageErrors: string[];
  consoleErrors: string[];
  failedRequests: Array<{ url: string; status: number | null; reason: string }>;
  crashScreen: string | null;
  error: string | null;
}

export interface RepoCheckResult {
  url: string;
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  error: string | null;
}

export interface TargetCheckResult {
  targetType: 'website' | 'demo';
  url: string;
  status: ToolHealthStatus;
  reasons: string[];
  http: HttpCheckResult;
  browser?: BrowserCheckResult;
}

export interface ToolScanResult {
  slug: string;
  title: string;
  kind: EntryKind;
  declaredStatus: string;
  sectors: string[];
  overallStatus: ToolHealthStatus;
  reasons: string[];
  targets: TargetCheckResult[];
  repo?: RepoCheckResult;
  checkedAt: string;
}

export interface ScanSummary {
  totalEntries: number;
  scannedEntries: number;
  healthy: number;
  degraded: number;
  broken: number;
  blocked: number;
  missingUrl: number;
  repoBroken: number;
  durationMs: number;
}

export interface ScanReport {
  source: string;
  generatedAt: string;
  browserEnabled: boolean;
  summary: ScanSummary;
  results: ToolScanResult[];
}

export interface ScanOptions {
  source: string;
  kind: 'all' | EntryKind;
  slug?: string;
  limit?: number;
  concurrency: number;
  browserConcurrency: number;
  timeoutMs: number;
  browser: boolean;
  checkRepos: boolean;
  outDir: string;
  failOnBroken: boolean;
}
