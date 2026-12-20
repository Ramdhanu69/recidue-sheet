import { useEffect, useState, type RefObject } from 'react';
import type { CriterionInfo, Industry, Method, Metals, PresetOut, Profile } from '../api/types';
import {
  INDUSTRIES,
  METAL_KEYS,
  METAL_LABELS,
  hasProfileErrors,
  type ProfileErrors,
} from '../lib/validate';
import { Weights } from './Weights';

export interface InputPanelProps {
  presets: PresetOut[];
  activePresetId: string | 'custom' | null;
  profile: Profile | null;
  errors: ProfileErrors;
  criteria: CriterionInfo[];
  weights: Record<string, number>;
  method: Method;
  onSelectPreset: (presetId: string) => void;
  onProfileChange: (patch: Partial<Profile>) => void;
  onWeightChange: (criterionId: string, value: number) => void;
  onResetWeights: () => void;
  onMethodChange: (method: Method) => void;
  onCloseDrawer?: () => void;
  drawerCloseRef?: RefObject<HTMLButtonElement>;
}

type DraftMap = Record<string, string>;

function profileToDrafts(profile: Profile): DraftMap {
  return {
    quantity_tpa: String(profile.quantity_tpa),
    moisture_pct: String(profile.moisture_pct),
    organic_pct: String(profile.organic_pct),
    cv_dry_kcal_kg: String(profile.cv_dry_kcal_kg),
    haul_distance_km: String(profile.haul_distance_km ?? 100),
    local_distance_km: String(profile.local_distance_km ?? 20),
    'metals_mg_kg.cr': String(profile.metals_mg_kg.cr),
    'metals_mg_kg.ni': String(profile.metals_mg_kg.ni),
    'metals_mg_kg.zn': String(profile.metals_mg_kg.zn),
    'metals_mg_kg.cu': String(profile.metals_mg_kg.cu),
    'metals_mg_kg.pb': String(profile.metals_mg_kg.pb),
    'metals_mg_kg.cd': String(profile.metals_mg_kg.cd),
  };
}

function parseDraftNumber(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return Number.NaN;
  }
  return Number(trimmed);
}

export function InputPanel({
  presets,
  activePresetId,
  profile,
  errors,
  criteria,
  weights,
  method,
  onSelectPreset,
  onProfileChange,
  onWeightChange,
  onResetWeights,
  onMethodChange,
  onCloseDrawer,
  drawerCloseRef,
}: InputPanelProps) {
  const [drafts, setDrafts] = useState<DraftMap>(() => (profile ? profileToDrafts(profile) : {}));

  // Sync draft text inputs when switching preset or when profile first loads.
  useEffect(() => {
    if (!profile) {
      return;
    }
    if (activePresetId !== 'custom') {
      setDrafts(profileToDrafts(profile));
    }
  }, [activePresetId, profile?.name, profile === null]);

  function setNumericField(
    field:
      | 'quantity_tpa'
      | 'moisture_pct'
      | 'organic_pct'
      | 'cv_dry_kcal_kg'
      | 'haul_distance_km'
      | 'local_distance_km',
    raw: string,
  ) {
    setDrafts((prev) => ({ ...prev, [field]: raw }));
    onProfileChange({ [field]: parseDraftNumber(raw) });
  }

  function setMetalField(metal: keyof Metals, raw: string) {
    const key = `metals_mg_kg.${metal}`;
    setDrafts((prev) => ({ ...prev, [key]: raw }));
    if (profile) {
      onProfileChange({
        metals_mg_kg: {
          ...profile.metals_mg_kg,
          [metal]: parseDraftNumber(raw),
        },
      });
    }
  }

  const blocked = hasProfileErrors(errors);

  return (
    <aside className="input-panel" aria-label="Sludge profile and weights">
      {onCloseDrawer ? (
        <div className="input-panel__drawer-head">
          <span className="type-eyebrow input-panel__heading">Inputs &amp; weights</span>
          <button
            ref={drawerCloseRef}
            type="button"
            className="sheet-btn"
            onClick={onCloseDrawer}
          >
            Close
          </button>
        </div>
      ) : null}
      <div className="input-panel__section">
        <h2 className="type-eyebrow input-panel__heading">Presets</h2>
        <div className="preset-chips" role="group" aria-label="Sludge presets">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="chip"
              aria-pressed={activePresetId === preset.id}
              onClick={() => onSelectPreset(preset.id)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className="chip"
            aria-pressed={activePresetId === 'custom'}
            disabled
          >
            Custom
          </button>
        </div>
      </div>

      {profile ? (
        <>
          <div className="input-panel__section">
            <h2 className="type-eyebrow input-panel__heading">Profile</h2>
            <div className="field-grid">
              <div className="field field--full">
                <label className="field__label" htmlFor="field-name">
                  Profile name
                </label>
                <input
                  id="field-name"
                  className="field__input"
                  type="text"
                  value={profile.name}
                  onChange={(event) => onProfileChange({ name: event.target.value })}
                />
              </div>

              <div className="field field--full">
                <label className="field__label" htmlFor="field-industry">
                  Industry
                </label>
                <select
                  id="field-industry"
                  className="field__select"
                  value={profile.industry}
                  aria-invalid={Boolean(errors.industry)}
                  onChange={(event) =>
                    onProfileChange({ industry: event.target.value as Industry })
                  }
                >
                  {INDUSTRIES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {errors.industry ? (
                  <span className="field__error" role="alert">
                    {errors.industry}
                  </span>
                ) : null}
              </div>

              <NumberField
                id="field-quantity"
                label="Quantity (t/yr wet)"
                value={drafts.quantity_tpa ?? String(profile.quantity_tpa)}
                min="0"
                step="any"
                error={errors.quantity_tpa}
                onChange={(raw) => setNumericField('quantity_tpa', raw)}
              />
              <NumberField
                id="field-moisture"
                label="Moisture (%)"
                value={drafts.moisture_pct ?? String(profile.moisture_pct)}
                min="0"
                max="99"
                step="any"
                error={errors.moisture_pct}
                onChange={(raw) => setNumericField('moisture_pct', raw)}
              />
              <NumberField
                id="field-organic"
                label="Organic (% dry)"
                value={drafts.organic_pct ?? String(profile.organic_pct)}
                min="0"
                max="100"
                step="any"
                error={errors.organic_pct}
                onChange={(raw) => setNumericField('organic_pct', raw)}
              />
              <NumberField
                id="field-cv"
                label="CV (kcal/kg dry)"
                value={drafts.cv_dry_kcal_kg ?? String(profile.cv_dry_kcal_kg)}
                min="0"
                step="any"
                error={errors.cv_dry_kcal_kg}
                onChange={(raw) => setNumericField('cv_dry_kcal_kg', raw)}
              />
              <NumberField
                id="field-haul"
                label="Common haul (km)"
                value={drafts.haul_distance_km ?? String(profile.haul_distance_km ?? 100)}
                min="0"
                step="any"
                error={errors.haul_distance_km}
                onChange={(raw) => setNumericField('haul_distance_km', raw)}
              />
              <NumberField
                id="field-local"
                label="Local distance (km)"
                value={drafts.local_distance_km ?? String(profile.local_distance_km ?? 20)}
                min="0"
                step="any"
                error={errors.local_distance_km}
                onChange={(raw) => setNumericField('local_distance_km', raw)}
              />

              <div className="field field--full">
                <label className="field__check">
                  <input
                    id="field-hazardous"
                    type="checkbox"
                    checked={profile.hazardous}
                    onChange={(event) => onProfileChange({ hazardous: event.target.checked })}
                  />
                  <span>Classified as hazardous waste</span>
                </label>
              </div>
            </div>
          </div>

          <div className="input-panel__section">
            <h2 className="type-eyebrow input-panel__heading">Heavy metals (mg/kg dry)</h2>
            <div className="field-grid">
              {METAL_KEYS.map((metal) => {
                const key = `metals_mg_kg.${metal}`;
                return (
                  <NumberField
                    key={metal}
                    id={`field-metal-${metal}`}
                    label={METAL_LABELS[metal]}
                    value={drafts[key] ?? String(profile.metals_mg_kg[metal])}
                    min="0"
                    step="any"
                    error={errors[key]}
                    onChange={(raw) => setMetalField(metal, raw)}
                  />
                );
              })}
            </div>
          </div>

          {blocked ? (
            <div className="input-panel__blocked" role="status">
              Fix highlighted fields to run evaluation.
            </div>
          ) : null}
        </>
      ) : (
        <div className="input-panel__section">
          <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
            Loading presets…
          </p>
        </div>
      )}

      {criteria.length > 0 ? (
        <div className="input-panel__section">
          <Weights
            criteria={criteria}
            weights={weights}
            method={method}
            onWeightChange={onWeightChange}
            onReset={onResetWeights}
            onMethodChange={onMethodChange}
          />
        </div>
      ) : null}
    </aside>
  );
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  min?: string;
  max?: string;
  step?: string;
  error?: string;
  onChange: (value: string) => void;
}

function NumberField({ id, label, value, min, max, step, error, onChange }: NumberFieldProps) {
  const errId = error ? `${id}-error` : undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field__input"
        type="number"
        inputMode="decimal"
        value={value}
        min={min}
        max={max}
        step={step}
        aria-invalid={Boolean(error)}
        aria-describedby={errId}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <span id={errId} className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
