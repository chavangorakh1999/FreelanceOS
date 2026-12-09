import type { EstimateGroup } from '@freelanceos/shared';

/** Where the pricing calculator keeps its current estimate in this browser. */
export const ESTIMATOR_STORE = 'fos.estimator.v1';

export interface StoredLine { key: string; itemId?: string; name?: string; qty: number; hours?: string; group?: EstimateGroup }

export function readEstimator(): Record<string, unknown> & { lines?: StoredLine[] } {
  try { return JSON.parse(localStorage.getItem(ESTIMATOR_STORE) ?? '{}') as Record<string, unknown> & { lines?: StoredLine[] }; } catch { return {}; }
}

/** Replaces the calculator's lines (and, when given, its payment plan) and keeps your rate, currency and overheads. */
export function writeEstimator(patch: Record<string, unknown>) {
  try { localStorage.setItem(ESTIMATOR_STORE, JSON.stringify({ ...readEstimator(), ...patch })); return true; } catch { return false; }
}
