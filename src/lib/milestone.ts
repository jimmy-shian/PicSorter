import type { SQLiteDatabase } from 'expo-sqlite';
import { getPref, setPref } from './db';

export const MILESTONE_INTERVAL = 50;
export const MILESTONE_WATERMARKS_PREF_KEY = 'milestone_session_watermarks';
export const LEGACY_MILESTONE_PREF_KEYS = ['milestone_sorted_total', 'milestone_since_last_ad'] as const;
const MAX_STORED_SESSIONS = 40;

export type MilestoneDb = Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>;

export function floorMilestone(count: number, interval: number = MILESTONE_INTERVAL): number {
  if (!Number.isFinite(interval) || interval <= 0) return 0;
  if (!Number.isFinite(count) || count < interval) return 0;
  return Math.floor(count / interval) * interval;
}

export function resolveSessionBaseline(
  processedCount: number,
  savedWatermark: number,
  interval: number = MILESTONE_INTERVAL,
): number {
  return Math.max(floorMilestone(processedCount, interval), floorMilestone(savedWatermark, interval));
}

export function evaluateSessionMilestone(
  processedCount: number,
  lastShownMilestone: number,
  interval: number = MILESTONE_INTERVAL,
): { triggered: boolean; nextMilestone: number } {
  const safeLast = floorMilestone(lastShownMilestone, interval);
  const reached = floorMilestone(processedCount, interval);
  if (reached > safeLast) {
    return { triggered: true, nextMilestone: reached };
  }
  return { triggered: false, nextMilestone: safeLast };
}

export function parseSessionWatermarks(
  raw: string,
  interval: number = MILESTONE_INTERVAL,
): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key || typeof value !== 'number') continue;
      const aligned = floorMilestone(value, interval);
      if (aligned > 0) out[key] = aligned;
    }
    return out;
  } catch {
    return {};
  }
}

export function upsertSessionWatermark(
  map: Record<string, number>,
  sessionId: string,
  milestone: number,
  maxEntries: number = MAX_STORED_SESSIONS,
  interval: number = MILESTONE_INTERVAL,
): Record<string, number> {
  if (!sessionId) return { ...map };
  const aligned = floorMilestone(milestone, interval);
  const nextValue = Math.max(floorMilestone(map[sessionId] ?? 0, interval), aligned);
  const entries = Object.entries(map).filter(([key]) => key !== sessionId);
  if (nextValue > 0) {
    entries.push([sessionId, nextValue]);
  }
  const trimmed = maxEntries > 0 && entries.length > maxEntries ? entries.slice(-maxEntries) : entries;
  return Object.fromEntries(trimmed);
}

export async function loadSessionMilestoneWatermark(db: MilestoneDb, sessionId: string): Promise<number> {
  if (!sessionId) return 0;
  const raw = await getPref(db as SQLiteDatabase, MILESTONE_WATERMARKS_PREF_KEY, '');
  const map = parseSessionWatermarks(raw);
  return map[sessionId] ?? 0;
}

export async function saveSessionMilestoneWatermark(
  db: MilestoneDb,
  sessionId: string,
  milestone: number,
): Promise<void> {
  if (!sessionId) return;
  const raw = await getPref(db as SQLiteDatabase, MILESTONE_WATERMARKS_PREF_KEY, '');
  const next = upsertSessionWatermark(parseSessionWatermarks(raw), sessionId, milestone);
  await setPref(db as SQLiteDatabase, MILESTONE_WATERMARKS_PREF_KEY, JSON.stringify(next));
}

export async function clearLegacyMilestonePrefs(db: MilestoneDb): Promise<void> {
  await db.runAsync(
    'DELETE FROM prefs WHERE key IN (?, ?)',
    LEGACY_MILESTONE_PREF_KEYS[0],
    LEGACY_MILESTONE_PREF_KEYS[1],
  );
}
