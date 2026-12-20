import foodRaw from '../../docs/sample-responses/food_processing.json';
import textileRaw from '../../docs/sample-responses/textile_dyeing.json';
import electroplatingRaw from '../../docs/sample-responses/electroplating.json';
import type { CriterionInfo, EvaluateResponse } from '../src/api/types';

export const foodFixture = foodRaw as EvaluateResponse;
export const textileFixture = textileRaw as EvaluateResponse;
export const electroplatingFixture = electroplatingRaw as EvaluateResponse;

export const CRITERIA_META: CriterionInfo[] = [
  { id: 'cost_total_inr_yr', label: 'Total annual cost', direction: 'min', unit: 'INR/yr' },
  { id: 'net_ghg_tco2e_yr', label: 'Net GHG emissions', direction: 'min', unit: 'tCO2e/yr' },
  { id: 'residue_t_yr', label: 'Residue to landfill', direction: 'min', unit: 't/yr' },
  { id: 'env_risk', label: 'Environmental risk', direction: 'min', unit: 'score 1-5' },
  { id: 'recovery', label: 'Resource recovery', direction: 'max', unit: 'score 1-5' },
  { id: 'compliance', label: 'Regulatory compliance', direction: 'max', unit: 'score 1-5' },
  { id: 'maturity', label: 'Technology maturity', direction: 'max', unit: 'score 1-5' },
  { id: 'risk', label: 'Operational risk', direction: 'min', unit: 'score 1-5' },
];
