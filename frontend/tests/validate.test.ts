import { describe, it, expect } from 'vitest';
import { hasProfileErrors, validateProfile } from '../src/lib/validate';
import type { Profile } from '../src/api/types';

const validProfile: Profile = {
  name: 'Test textile mill',
  industry: 'textile',
  quantity_tpa: 2500,
  moisture_pct: 80,
  organic_pct: 52,
  cv_dry_kcal_kg: 2600,
  metals_mg_kg: { cr: 120, ni: 40, zn: 250, cu: 150, pb: 30, cd: 2 },
  hazardous: true,
  haul_distance_km: 100,
  local_distance_km: 20,
};

describe('validateProfile', () => {
  it('accepts a valid profile', () => {
    const errors = validateProfile(validProfile);
    expect(hasProfileErrors(errors)).toBe(false);
    expect(errors).toEqual({});
  });

  it('rejects non-positive quantity and out-of-range moisture/organic values', () => {
    const errors = validateProfile({
      ...validProfile,
      quantity_tpa: 0,
      moisture_pct: 99.5,
      organic_pct: 101,
      cv_dry_kcal_kg: -10,
    });
    expect(errors.quantity_tpa).toBeTruthy();
    expect(errors.moisture_pct).toBeTruthy();
    expect(errors.organic_pct).toBeTruthy();
    expect(errors.cv_dry_kcal_kg).toBeTruthy();
  });

  it('rejects negative metals and distances', () => {
    const errors = validateProfile({
      ...validProfile,
      metals_mg_kg: { ...validProfile.metals_mg_kg, cr: -1, cd: Number.NaN },
      haul_distance_km: -5,
      local_distance_km: Number.NaN,
    });
    expect(errors['metals_mg_kg.cr']).toBeTruthy();
    expect(errors['metals_mg_kg.cd']).toBeTruthy();
    expect(errors.haul_distance_km).toBeTruthy();
    expect(errors.local_distance_km).toBeTruthy();
  });

  it('accepts boundary values and omitted optional distances', () => {
    const { haul_distance_km: _h, local_distance_km: _l, ...withoutDistances } = validProfile;
    const errors = validateProfile({
      ...withoutDistances,
      moisture_pct: 99,
      organic_pct: 0,
      cv_dry_kcal_kg: 0,
    });
    expect(hasProfileErrors(errors)).toBe(false);
  });
});
