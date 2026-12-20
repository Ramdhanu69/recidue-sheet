export type Method = 'wsm' | 'topsis';

export type Industry =
  | 'textile'
  | 'tannery'
  | 'electroplating'
  | 'food'
  | 'pharma'
  | 'other';

export type Direction = 'min' | 'max';

export type HaulType = 'common' | 'local';

export type CriterionId =
  | 'cost_total_inr_yr'
  | 'net_ghg_tco2e_yr'
  | 'residue_t_yr'
  | 'env_risk'
  | 'recovery'
  | 'compliance'
  | 'maturity'
  | 'risk';

export interface HealthOut {
  status: 'ok';
}

export interface Metals {
  cr: number;
  ni: number;
  zn: number;
  cu: number;
  pb: number;
  cd: number;
}

export interface Profile {
  name: string;
  industry: Industry;
  quantity_tpa: number;
  moisture_pct: number;
  organic_pct: number;
  cv_dry_kcal_kg: number;
  metals_mg_kg: Metals;
  hazardous: boolean;
  haul_distance_km?: number;
  local_distance_km?: number;
}

export interface PresetOut {
  id: string;
  label: string;
  description: string;
  profile: Profile;
}

export interface PathwayInfo {
  id: string;
  label: string;
  description: string;
  haul: HaulType;
}

export interface CriterionInfo {
  id: string;
  label: string;
  direction: Direction;
  unit: string;
}

export interface PathwaysOut {
  pathways: PathwayInfo[];
  criteria: CriterionInfo[];
  default_weights: Record<string, number>;
}

export interface EvaluateRequest {
  profile: Profile;
  weights?: Record<string, number> | null;
  method?: Method;
}

export interface SummaryOut {
  wet_t: number;
  dry_t: number;
  inert_frac: number;
}

export interface MassBalanceOut {
  wet_t: number;
  dry_t: number;
  final_moisture_pct: number;
  received_t: number;
  water_removed_t: number;
  residue_t_yr: number;
  energy_mwh_yr: number;
}

export interface CostOut {
  pretreat: number;
  processing: number;
  haul: number;
  revenue: number;
  total: number;
  per_wet_t: number;
}

export interface RankingEntry {
  rank: number;
  pathway: string;
  label: string;
  score: number;
  score_wsm: number;
  score_topsis: number;
  criteria: Record<string, number>;
  normalised: Record<string, number>;
  mass_balance: MassBalanceOut;
  cost: CostOut;
  notes: string[];
}

export interface RejectedEntry {
  pathway: string;
  label: string;
  gate: string;
  reason: string;
}

export interface EvaluateResponse {
  method: Method;
  winner: string;
  weights: Record<string, number>;
  summary: SummaryOut;
  ranking: RankingEntry[];
  rejected: RejectedEntry[];
}

export interface SweepPoint {
  t: number;
  winner: string;
  order: string[];
}

export interface FlipEvent {
  criterion: string;
  t: number;
  from: string;
  to: string;
}

export interface RobustnessOut {
  n: number;
  seed: number;
  share_first: Record<string, number>;
  mean_rank: Record<string, number>;
}

export interface SensitivityResponse {
  sweeps: Record<string, SweepPoint[]>;
  flips: FlipEvent[];
  robustness: RobustnessOut;
}

export interface ValidationError {
  loc: Array<string | number>;
  msg: string;
  type: string;
  input?: unknown;
  ctx?: Record<string, unknown>;
}

export interface HTTPValidationError {
  detail?: ValidationError[];
}
