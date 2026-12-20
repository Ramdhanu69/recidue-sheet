import type { Industry, Metals, Profile } from '../api/types';

export const INDUSTRIES: ReadonlyArray<{ value: Industry; label: string }> = [
  { value: 'food', label: 'Food processing' },
  { value: 'textile', label: 'Textile & dyeing' },
  { value: 'tannery', label: 'Tannery' },
  { value: 'electroplating', label: 'Electroplating' },
  { value: 'pharma', label: 'Pharmaceutical' },
  { value: 'other', label: 'Other' },
];

export const METAL_KEYS: ReadonlyArray<keyof Metals> = ['cr', 'ni', 'zn', 'cu', 'pb', 'cd'];

export const METAL_LABELS: Record<keyof Metals, string> = {
  cr: 'Cr (Chromium)',
  ni: 'Ni (Nickel)',
  zn: 'Zn (Zinc)',
  cu: 'Cu (Copper)',
  pb: 'Pb (Lead)',
  cd: 'Cd (Cadmium)',
};

const VALID_INDUSTRIES = new Set<string>(INDUSTRIES.map((item) => item.value));

export type ProfileErrors = Record<string, string>;

export function validateProfile(profile: Profile): ProfileErrors {
  const errors: ProfileErrors = {};

  if (!VALID_INDUSTRIES.has(profile.industry)) {
    errors.industry = 'Choose a valid industry category.';
  }

  if (!Number.isFinite(profile.quantity_tpa) || profile.quantity_tpa <= 0) {
    errors.quantity_tpa = 'Must be greater than 0.';
  }

  if (
    !Number.isFinite(profile.moisture_pct) ||
    profile.moisture_pct < 0 ||
    profile.moisture_pct > 99
  ) {
    errors.moisture_pct = 'Must be between 0 and 99.';
  }

  if (
    !Number.isFinite(profile.organic_pct) ||
    profile.organic_pct < 0 ||
    profile.organic_pct > 100
  ) {
    errors.organic_pct = 'Must be between 0 and 100.';
  }

  if (!Number.isFinite(profile.cv_dry_kcal_kg) || profile.cv_dry_kcal_kg < 0) {
    errors.cv_dry_kcal_kg = 'Must be 0 or greater.';
  }

  for (const key of METAL_KEYS) {
    const val = profile.metals_mg_kg[key];
    if (!Number.isFinite(val) || val < 0) {
      errors[`metals_mg_kg.${key}`] = 'Must be 0 or greater.';
    }
  }

  if (
    profile.haul_distance_km !== undefined &&
    (!Number.isFinite(profile.haul_distance_km) || profile.haul_distance_km < 0)
  ) {
    errors.haul_distance_km = 'Must be 0 or greater.';
  }

  if (
    profile.local_distance_km !== undefined &&
    (!Number.isFinite(profile.local_distance_km) || profile.local_distance_km < 0)
  ) {
    errors.local_distance_km = 'Must be 0 or greater.';
  }

  return errors;
}

export function hasProfileErrors(errors: ProfileErrors): boolean {
  return Object.keys(errors).length > 0;
}
