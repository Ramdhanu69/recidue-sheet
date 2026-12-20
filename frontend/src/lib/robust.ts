import type { FlipEvent, SensitivityResponse, SweepPoint } from '../api/types';
import { formatPercent } from './format';

export const ROBUST_THRESHOLD = 0.8;
export const CONTESTED_THRESHOLD = 0.6;

export const ROBUSTNESS_RULE =
  'Robust if the winner takes >= 80% of draws, Contested if < 60%, otherwise Fragile.';

export type RobustnessVerdict = 'Robust' | 'Fragile' | 'Contested';

export interface RobustnessShareRow {
  pathway: string;
  share: number;
  meanRank: number;
  isWinner: boolean;
}

export interface RobustnessSummary {
  verdict: RobustnessVerdict | null;
  winnerShare: number;
  n: number;
  seed: number;
  noAlternatives: boolean;
  shares: RobustnessShareRow[];
  rule: string;
  sentence: string;
}

export function classifyRobustness(shareFirst: number): RobustnessVerdict {
  if (shareFirst >= ROBUST_THRESHOLD) {
    return 'Robust';
  }
  if (shareFirst < CONTESTED_THRESHOLD) {
    return 'Contested';
  }
  return 'Fragile';
}

export function summariseRobustness(
  sensitivity: SensitivityResponse,
  winnerId: string,
  feasibleCount?: number,
): RobustnessSummary {
  const { n, seed, share_first: shareFirst, mean_rank: meanRank } = sensitivity.robustness;
  const pathwayIds = Array.from(
    new Set([...Object.keys(shareFirst), ...Object.keys(meanRank)]),
  );

  const shares: RobustnessShareRow[] = pathwayIds
    .map((pathway) => ({
      pathway,
      share: shareFirst[pathway] ?? 0,
      meanRank: meanRank[pathway] ?? 0,
      isWinner: pathway === winnerId,
    }))
    .sort((a, b) => {
      if (b.share !== a.share) {
        return b.share - a.share;
      }
      if (a.meanRank !== b.meanRank) {
        return a.meanRank - b.meanRank;
      }
      return a.pathway.localeCompare(b.pathway);
    });

  const winnerShare = shareFirst[winnerId] ?? 0;
  const noAlternatives =
    (feasibleCount !== undefined && feasibleCount <= 1) || shares.length <= 1;

  if (noAlternatives) {
    return {
      verdict: null,
      winnerShare,
      n,
      seed,
      noAlternatives: true,
      shares,
      rule: ROBUSTNESS_RULE,
      sentence: 'No alternatives to compare.',
    };
  }

  const verdict = classifyRobustness(winnerShare);
  const shareText = formatPercent(winnerShare, 0);

  return {
    verdict,
    winnerShare,
    n,
    seed,
    noAlternatives: false,
    shares,
    rule: ROBUSTNESS_RULE,
    sentence: `${verdict}: winner takes ${shareText} of ${n} draws. ${ROBUSTNESS_RULE}`,
  };
}

export function getSweepPoints(
  sensitivity: SensitivityResponse,
  criterionId: string,
): SweepPoint[] {
  const points = sensitivity.sweeps[criterionId] ?? [];
  return [...points].sort((a, b) => a.t - b.t);
}

export function getCriterionFlips(
  sensitivity: SensitivityResponse,
  criterionId: string,
): FlipEvent[] {
  return sensitivity.flips
    .filter((flip) => flip.criterion === criterionId)
    .sort((a, b) => a.t - b.t);
}
