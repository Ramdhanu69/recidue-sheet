const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const integerInFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const oneDecimalInFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const QUALITATIVE_CRITERIA = new Set([
  'env_risk',
  'recovery',
  'compliance',
  'maturity',
  'risk',
]);

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatNumberIn(value: number, decimals = 0): string {
  const safe = roundTo(value, decimals);
  if (decimals === 0) {
    return integerInFormatter.format(safe);
  }
  if (decimals === 1) {
    return oneDecimalInFormatter.format(safe);
  }
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatInr(value: number): string {
  const rounded = roundTo(value, 0);
  return inrFormatter.format(rounded);
}

export function formatTonnes(value: number, withUnit = true): string {
  const formatted = formatNumberIn(value, 1);
  return withUnit ? `${formatted} t/yr` : formatted;
}

export function formatGhg(value: number, withUnit = true): string {
  const formatted = formatNumberIn(value, 1);
  return withUnit ? `${formatted} tCO2e/yr` : formatted;
}

export function formatMwh(value: number, withUnit = true): string {
  const formatted = formatNumberIn(value, 1);
  return withUnit ? `${formatted} MWh/yr` : formatted;
}

export function formatScore(value: number): string {
  return roundTo(value, 3).toFixed(3);
}

export function formatPercent(fraction: number, decimals = 0): string {
  return `${roundTo(fraction * 100, decimals).toFixed(decimals)}%`;
}

export function formatCriterionValue(criterionId: string, value: number): string {
  if (criterionId === 'cost_total_inr_yr') {
    return formatInr(value);
  }
  if (criterionId === 'net_ghg_tco2e_yr' || criterionId === 'residue_t_yr') {
    return formatNumberIn(value, 1);
  }
  if (QUALITATIVE_CRITERIA.has(criterionId)) {
    const rounded = roundTo(value, 1);
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }
  return formatNumberIn(value, 2);
}
