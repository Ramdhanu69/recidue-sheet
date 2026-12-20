import type { EvaluateResponse, Method, RankingEntry } from '../api/types';
import { roundTo } from './format';

export interface DisagreementInfo {
  disagrees: boolean;
  wsmWinner: RankingEntry | null;
  topsisWinner: RankingEntry | null;
  message: string | null;
}

export function normaliseWeights(
  weights: Record<string, number> | null | undefined,
  defaults: Record<string, number>,
): Record<string, number> {
  const keys = Object.keys(defaults);
  const merged: Record<string, number> = {};

  let total = 0;
  for (const key of keys) {
    const hasOverride =
      weights !== null &&
      weights !== undefined &&
      Object.prototype.hasOwnProperty.call(weights, key);
    const raw = hasOverride ? weights[key] : defaults[key];
    const value = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    merged[key] = value;
    total += value;
  }

  if (total === 0) {
    let defaultTotal = 0;
    for (const key of keys) {
      const value = Number.isFinite(defaults[key]) ? Math.max(0, defaults[key]) : 0;
      merged[key] = value;
      defaultTotal += value;
    }
    if (defaultTotal === 0) {
      const equal = keys.length > 0 ? 1 / keys.length : 0;
      for (const key of keys) {
        merged[key] = equal;
      }
      return merged;
    }
    total = defaultTotal;
  }

  const normalised: Record<string, number> = {};
  for (const key of keys) {
    normalised[key] = merged[key] / total;
  }
  return normalised;
}

export function rankEntriesByMethod(
  entries: readonly RankingEntry[],
  method: Method,
): RankingEntry[] {
  return [...entries].sort((a, b) => {
    const scoreA = roundTo(method === 'topsis' ? a.score_topsis : a.score_wsm, 12);
    const scoreB = roundTo(method === 'topsis' ? b.score_topsis : b.score_wsm, 12);
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    if (a.cost.total !== b.cost.total) {
      return a.cost.total - b.cost.total;
    }
    return a.pathway.localeCompare(b.pathway);
  });
}

export function getDisagreement(entries: readonly RankingEntry[]): DisagreementInfo {
  if (entries.length === 0) {
    return {
      disagrees: false,
      wsmWinner: null,
      topsisWinner: null,
      message: null,
    };
  }
  const wsmWinner = rankEntriesByMethod(entries, 'wsm')[0];
  const topsisWinner = rankEntriesByMethod(entries, 'topsis')[0];
  const disagrees = wsmWinner.pathway !== topsisWinner.pathway;

  return {
    disagrees,
    wsmWinner,
    topsisWinner,
    message: disagrees
      ? `TOPSIS prefers ${topsisWinner.label}; the weighted sum prefers ${wsmWinner.label}`
      : null,
  };
}

export function isSingleFeasible(result: EvaluateResponse): boolean {
  return result.ranking.length === 1;
}

export function getWinner(result: EvaluateResponse): RankingEntry | null {
  return result.ranking.find((entry) => entry.pathway === result.winner) ?? result.ranking[0] ?? null;
}
