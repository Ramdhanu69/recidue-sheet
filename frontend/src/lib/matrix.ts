import type {
  CriterionInfo,
  EvaluateResponse,
  RankingEntry,
  RejectedEntry,
} from '../api/types';
import { getDisagreement, isSingleFeasible, type DisagreementInfo } from './rank';

export type SortDirection = 'best' | 'worst';

export interface MatrixSort {
  criterion: string | null;
  direction: SortDirection;
}

export interface FeasibleMatrixColumn {
  kind: 'feasible';
  pathway: string;
  label: string;
  rank: number;
  isWinner: boolean;
  entry: RankingEntry;
}

export interface RejectedMatrixColumn {
  kind: 'rejected';
  pathway: string;
  label: string;
  gate: string;
  reason: string;
  rejected: RejectedEntry;
}

export type MatrixColumn = FeasibleMatrixColumn | RejectedMatrixColumn;

export interface MatrixCell {
  pathway: string;
  raw: number | null;
  normalised: number | null;
  isWinner: boolean;
  rejected: boolean;
}

export interface MatrixRow {
  criterion: CriterionInfo;
  cells: MatrixCell[];
}

export interface MatrixView {
  columns: MatrixColumn[];
  rows: MatrixRow[];
  disagreement: DisagreementInfo;
  singleFeasible: boolean;
}

function compareFeasible(
  a: RankingEntry,
  b: RankingEntry,
  sort: MatrixSort | null | undefined,
  criteriaMap: Map<string, CriterionInfo>,
): number {
  if (!sort || !sort.criterion) {
    return a.rank - b.rank;
  }

  const key = sort.criterion;
  const dir = sort.direction === 'worst' ? -1 : 1;

  const normA = a.normalised[key];
  const normB = b.normalised[key];
  if (typeof normA === 'number' && typeof normB === 'number' && normA !== normB) {
    return (normB - normA) * dir;
  }

  const rawA = a.criteria[key];
  const rawB = b.criteria[key];
  const meta = criteriaMap.get(key);
  if (typeof rawA === 'number' && typeof rawB === 'number' && rawA !== rawB) {
    const rawOrder = meta?.direction === 'min' ? rawA - rawB : rawB - rawA;
    return rawOrder * dir;
  }

  return a.rank - b.rank;
}

export function buildMatrixColumns(
  result: EvaluateResponse,
  criteriaMeta: readonly CriterionInfo[] = [],
  sort?: MatrixSort | null,
): MatrixColumn[] {
  const criteriaMap = new Map(criteriaMeta.map((c) => [c.id, c]));
  const feasible = [...result.ranking].sort((a, b) =>
    compareFeasible(a, b, sort, criteriaMap),
  );

  const feasibleCols: FeasibleMatrixColumn[] = feasible.map((entry) => ({
    kind: 'feasible',
    pathway: entry.pathway,
    label: entry.label,
    rank: entry.rank,
    isWinner: entry.pathway === result.winner,
    entry,
  }));

  const rejectedCols: RejectedMatrixColumn[] = result.rejected.map((rejected) => ({
    kind: 'rejected',
    pathway: rejected.pathway,
    label: rejected.label,
    gate: rejected.gate,
    reason: rejected.reason,
    rejected,
  }));

  return [...feasibleCols, ...rejectedCols];
}

export function buildMatrixRows(
  columns: readonly MatrixColumn[],
  criteriaMeta: readonly CriterionInfo[],
): MatrixRow[] {
  return criteriaMeta.map((criterion) => ({
    criterion,
    cells: columns.map((col) => {
      if (col.kind === 'rejected') {
        return {
          pathway: col.pathway,
          raw: null,
          normalised: null,
          isWinner: false,
          rejected: true,
        };
      }
      return {
        pathway: col.pathway,
        raw: col.entry.criteria[criterion.id] ?? null,
        normalised: col.entry.normalised[criterion.id] ?? null,
        isWinner: col.isWinner,
        rejected: false,
      };
    }),
  }));
}

export function buildMatrixView(
  result: EvaluateResponse,
  criteriaMeta: readonly CriterionInfo[],
  sort?: MatrixSort | null,
): MatrixView {
  const columns = buildMatrixColumns(result, criteriaMeta, sort);
  const rows = buildMatrixRows(columns, criteriaMeta);
  return {
    columns,
    rows,
    disagreement: getDisagreement(result.ranking),
    singleFeasible: isSingleFeasible(result),
  };
}
