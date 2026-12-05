import type { AiEnrichmentResult } from '../types';
import { isNativeAndroidApp } from './appUpdater';

export const ADMIN_TRANS_VER = 999;

/**
 * Strictly true ONLY when running in a desktop browser against the local Admin server
 * (e.g. http://localhost:3001). NEVER true inside Capacitor Android/iOS APK or public URLs!
 */
export function isLocalAdminServer(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeAndroidApp()) return false;
  const cap = (
    window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
  ).Capacitor;
  if (cap?.isNativePlatform?.()) return false;
  const host = window.location.hostname;
  return (host === 'localhost' || host === '127.0.0.1') && window.location.port !== '';
}

export interface AdminStatus {
  hasApiKey: boolean;
  maskedKey: string;
  preferredModel: string;
  resolvedModel: string;
  aiCachedCount: number;
  summaryMmCount: number;
  levelCounts: Array<{ level: number; total: number; done: number }>;
  batchState: {
    running: boolean;
    targetGroup: string;
    done: number;
    total: number;
    currentWord: string;
    lastError: string;
  };
}

export async function fetchAdminStatus(): Promise<AdminStatus | null> {
  try {
    const res = await fetch('/api/admin/status');
    if (!res.ok) return null;
    return (await res.json()) as AdminStatus;
  } catch {
    return null;
  }
}

export async function saveAdminConfig(
  geminiApiKey: string,
  preferredModel = 'auto'
): Promise<{ ok: boolean; detectedModel?: string; error?: string }> {
  const res = await fetch('/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geminiApiKey, preferredModel }),
  });
  return await res.json();
}

export async function saveAdminWordEdit(
  wordId: number,
  payload: {
    summaryMm: string;
    usageMm: string;
    defsJp: string[];
    defsMm: string[];
    examples: Array<{ jp: string; mm: string; tag?: string }>;
  }
): Promise<{ ok: boolean; aiEnriched?: AiEnrichmentResult; error?: string }> {
  const res = await fetch(`/api/admin/word/${wordId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function generateAdminWordAi(
  wordId: number,
  defsJp: string[],
  nativeSentences: string[]
): Promise<{ ok: boolean; aiEnriched?: AiEnrichmentResult; error?: string }> {
  const res = await fetch(`/api/admin/word/${wordId}/ai-generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ defsJp, nativeSentences }),
  });
  return await res.json();
}

export async function startAdminBatch(group: string, limit = 300): Promise<void> {
  await fetch('/api/admin/batch/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ group, limit }),
  });
}

export async function stopAdminBatch(): Promise<void> {
  await fetch('/api/admin/batch/stop', { method: 'POST' });
}

export async function publishAdminRelease(
  releaseNotes: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const res = await fetch('/api/admin/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ releaseNotes }),
  });
  return await res.json();
}
