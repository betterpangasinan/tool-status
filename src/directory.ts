import { readFile } from 'node:fs/promises';
import type { DirectoryEntry, EntryKind } from './types.ts';

export const DEFAULT_DIRECTORY_API = 'https://civictech.ph/api/directory';

export function normalizeHttpUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function loadDirectoryEntries(
  source: string,
  filters: { kind: 'all' | EntryKind; slug?: string; limit?: number }
): Promise<DirectoryEntry[]> {
  let entries: DirectoryEntry[];

  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CivicTools-Scanner/1.0 (+https://civictech.ph/civictools)',
      },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch directory from ${source}: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { ok?: boolean; entries?: DirectoryEntry[] } | DirectoryEntry[];
    if (Array.isArray(payload)) {
      entries = payload;
    } else if (payload && Array.isArray(payload.entries)) {
      entries = payload.entries;
    } else {
      throw new Error(`Unexpected JSON structure from ${source}`);
    }
  } else {
    const raw = await readFile(source, 'utf8');
    const parsed = JSON.parse(raw) as { entries?: DirectoryEntry[] } | DirectoryEntry[];
    entries = Array.isArray(parsed) ? parsed : parsed.entries ?? [];
  }

  let filtered = entries;
  if (filters.kind !== 'all') {
    filtered = filtered.filter((e) => e.kind === filters.kind);
  }
  if (filters.slug) {
    filtered = filtered.filter((e) => e.slug === filters.slug);
  }
  if (filters.limit && filters.limit > 0) {
    filtered = filtered.slice(0, filters.limit);
  }
  return filtered;
}
