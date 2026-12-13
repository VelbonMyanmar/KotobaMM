import type { AiEnrichmentResult, GrammarPoint } from '../types';
import { isNativeAndroidApp } from './appUpdater';

export const ADMIN_TRANS_VER = 999;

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

export interface TierStat {
  label: string;
  key: string;
  total: number;
  done: number;
}

export interface PublicSavedKey {
  id: string;
  label: string;
  maskedKey: string;
  coolingModelsCount: number;
}

export interface AdminStatus {
  hasApiKey: boolean;
  savedKeys: PublicSavedKey[];
  activeKeyId: string;
  preferredModel: string;
  autoFallbackModelOn429: boolean;
  chunkSize: number;
  resolvedModel: string;
  availableModels: string[];
  totalDbWords: number;
  summaryMmCount: number;
  totalKanji: number;
  doneKanji: number;
  tierStats: TierStat[];
  batchState: {
    running: boolean;
    targetGroup: string;
    continuous: boolean;
    doneInSession: number;
    totalRemainingAtStart: number;
    remainingNow: number;
    activeKeyLabel: string;
    activeModel: string;
    currentWord: string;
    statusNote: string;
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

export async function saveAdminConfig(opts: {
  geminiApiKey?: string;
  keyLabel?: string;
  activeKeyId?: string;
  preferredModel?: string;
  autoFallbackModelOn429?: boolean;
  chunkSize?: number;
}): Promise<{
  ok: boolean;
  detectedModel?: string;
  savedKeysCount?: number;
  activeKeyId?: string;
  error?: string;
}> {
  const res = await fetch('/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  return await res.json();
}

export async function updateSavedAdminKey(
  id: string,
  payload: { label?: string; key?: string }
): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/admin/keys/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function deleteSavedAdminKey(id: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/admin/keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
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

export async function startAdminBatch(group: string, limit = 0): Promise<void> {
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

export async function syncLatestCorpus(): Promise<{
  ok: boolean;
  release?: string;
  newWordsAdded?: number;
  categoriesUpdated?: number;
  error?: string;
}> {
  const res = await fetch('/api/admin/sync-corpus', { method: 'POST' });
  return await res.json();
}

export async function addAdminLexiconPack(payload: {
  category: 'grammar' | 'slang' | 'kotowaza' | 'onomatopoeia';
  jlpt?: number;
  itemsText?: string;
}): Promise<{ ok: boolean; addedCount?: number; category?: string; error?: string }> {
  const res = await fetch('/api/admin/lexicon/add-pack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function generateAdminGrammarAi(
  id: number
): Promise<{ ok: boolean; item?: GrammarPoint; error?: string }> {
  const res = await fetch(`/api/admin/grammar/${id}/ai-generate`, { method: 'POST' });
  return await res.json();
}

export interface AdminAuditResult {
  ok: boolean;
  totalWords: number;
  translatedWords: number;
  untranslatedWords: number;
  incompleteDefsWords: number;
  untranslatedWiktExWords: number;
  totalRepairableWords: number;
  missingDefJp: number;
  grammarTotal: number;
  grammarIncomplete: number;
  latestGithubRelease: string;
  latestPublishedAt: string;
}

export async function fetchAdminAudit(): Promise<AdminAuditResult | null> {
  try {
    const res = await fetch('/api/admin/audit');
    if (!res.ok) return null;
    return (await res.json()) as AdminAuditResult;
  } catch {
    return null;
  }
}

export async function saveAdminGrammarEdit(
  id: number,
  payload: Partial<GrammarPoint>
): Promise<{ ok: boolean; item?: GrammarPoint; error?: string }> {
  const res = await fetch(`/api/admin/grammar/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export interface JlptLevelCounts {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
  none: number;
}

export interface JlptAuditSample {
  id: string | number;
  label: string;
  reading?: string;
  currentLevel: number | null;
  targetLevel: number | null;
}

export interface JlptCategoryAudit {
  total: number;
  mismatchesCount: number;
  fixLevelCount: number;
  addMissingCount: number;
  removeBadCount: number;
  beforeCounts: JlptLevelCounts;
  afterCounts: JlptLevelCounts;
  samples: JlptAuditSample[];
}

export interface FullJlptAuditResponse {
  ok: boolean;
  checkedAt: string;
  sources: {
    hasKanjidicRef: boolean;
    hasOpenJlpt: boolean;
    hasTanosCsv: boolean;
    openJlptUpdatedAt: string | null;
    kanjidicRefUpdatedAt: string | null;
  };
  totalMismatches: number;
  kanji: JlptCategoryAudit;
  vocab: JlptCategoryAudit;
  grammar: JlptCategoryAudit;
  error?: string;
}

export async function fetchJlptLevelAudit(): Promise<FullJlptAuditResponse | null> {
  try {
    const res = await fetch('/api/admin/jlpt-audit');
    if (!res.ok) return null;
    return (await res.json()) as FullJlptAuditResponse;
  } catch {
    return null;
  }
}

export async function applyJlptLevelAudit(
  targets: Array<'kanji' | 'vocab' | 'grammar'>
): Promise<{
  ok: boolean;
  updatedKanji?: number;
  updatedVocab?: number;
  updatedGrammar?: number;
  backupFile?: string;
  audit?: FullJlptAuditResponse;
  error?: string;
}> {
  const res = await fetch('/api/admin/jlpt-audit/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targets }),
  });
  return await res.json();
}

export async function syncJlptReferenceSources(): Promise<{
  ok: boolean;
  synced?: string[];
  audit?: FullJlptAuditResponse;
  error?: string;
}> {
  const res = await fetch('/api/admin/jlpt-audit/sync-sources', { method: 'POST' });
  return await res.json();
}
