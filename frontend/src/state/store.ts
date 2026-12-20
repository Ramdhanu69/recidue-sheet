import {
  createContext,
  createElement,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import type {
  EvaluateResponse,
  Method,
  PathwaysOut,
  PresetOut,
  Profile,
  SensitivityResponse,
} from '../api/types';
import { normaliseWeights } from '../lib/rank';

export type AppMode = 'blueprint' | 'implementation';

export type RequestStatus = 'idle' | 'loading' | 'success' | 'error';

export interface BootProgress {
  presetsLoaded: boolean;
  pathwaysLoaded: boolean;
  firstEvaluateDone: boolean;
  fontsReady: boolean;
}

export interface AppState {
  mode: AppMode;
  presets: PresetOut[];
  pathwaysMeta: PathwaysOut | null;
  activePresetId: string | 'custom' | null;
  profile: Profile | null;
  weights: Record<string, number>;
  method: Method;
  result: EvaluateResponse | null;
  sensitivity: SensitivityResponse | null;
  selectedPathway: string | null;
  hoveredPathway: string | null;
  status: RequestStatus;
  sensitivityStatus: RequestStatus;
  error: string | null;
  sensitivityError: string | null;
  boot: BootProgress;
}

export type AppAction =
  | { type: 'SET_MODE'; mode: AppMode }
  | { type: 'SET_PRESETS'; presets: PresetOut[] }
  | { type: 'SET_PATHWAYS_META'; meta: PathwaysOut }
  | { type: 'SELECT_PRESET'; presetId: string }
  | { type: 'UPDATE_PROFILE'; patch: Partial<Profile> }
  | { type: 'UPDATE_WEIGHT'; criterion: string; value: number }
  | { type: 'SET_WEIGHTS'; weights: Record<string, number> }
  | { type: 'RESET_WEIGHTS' }
  | { type: 'SET_METHOD'; method: Method }
  | { type: 'EVALUATE_START' }
  | { type: 'EVALUATE_SUCCESS'; result: EvaluateResponse }
  | { type: 'EVALUATE_ERROR'; error: string }
  | { type: 'SENSITIVITY_START' }
  | { type: 'SENSITIVITY_SUCCESS'; sensitivity: SensitivityResponse }
  | { type: 'SENSITIVITY_ERROR'; error: string }
  | { type: 'SELECT_PATHWAY'; pathway: string | null }
  | { type: 'HOVER_PATHWAY'; pathway: string | null }
  | { type: 'SET_FONTS_READY' };

export const initialState: AppState = {
  mode: 'blueprint',
  presets: [],
  pathwaysMeta: null,
  activePresetId: null,
  profile: null,
  weights: {},
  method: 'wsm',
  result: null,
  sensitivity: null,
  selectedPathway: null,
  hoveredPathway: null,
  status: 'idle',
  sensitivityStatus: 'idle',
  error: null,
  sensitivityError: null,
  boot: {
    presetsLoaded: false,
    pathwaysLoaded: false,
    firstEvaluateDone: false,
    fontsReady: false,
  },
};

export function createInitialState(overrides?: Partial<AppState>): AppState {
  return {
    ...initialState,
    ...overrides,
    boot: {
      ...initialState.boot,
      ...overrides?.boot,
    },
  };
}

function cloneProfile(profile: Profile): Profile {
  return {
    ...profile,
    metals_mg_kg: { ...profile.metals_mg_kg },
  };
}

function getDefaults(state: AppState): Record<string, number> {
  if (state.pathwaysMeta) {
    return state.pathwaysMeta.default_weights;
  }
  return state.weights;
}

function hasPathway(result: EvaluateResponse, pathwayId: string | null): boolean {
  if (!pathwayId) {
    return false;
  }
  return (
    result.ranking.some((entry) => entry.pathway === pathwayId) ||
    result.rejected.some((entry) => entry.pathway === pathwayId)
  );
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_MODE':
      if (state.mode === action.mode) {
        return state;
      }
      return { ...state, mode: action.mode };

    case 'SET_PRESETS':
      return {
        ...state,
        presets: action.presets,
        boot: { ...state.boot, presetsLoaded: true },
      };

    case 'SET_PATHWAYS_META': {
      const hasExistingWeights = Object.keys(state.weights).length > 0;
      const weights = hasExistingWeights
        ? normaliseWeights(state.weights, action.meta.default_weights)
        : normaliseWeights(null, action.meta.default_weights);
      return {
        ...state,
        pathwaysMeta: action.meta,
        weights,
        boot: { ...state.boot, pathwaysLoaded: true },
      };
    }

    case 'SELECT_PRESET': {
      const preset = state.presets.find((item) => item.id === action.presetId);
      if (!preset) {
        return state;
      }
      return {
        ...state,
        activePresetId: preset.id,
        profile: cloneProfile(preset.profile),
        error: null,
      };
    }

    case 'UPDATE_PROFILE': {
      if (!state.profile) {
        return state;
      }
      const nextMetals = action.patch.metals_mg_kg
        ? { ...state.profile.metals_mg_kg, ...action.patch.metals_mg_kg }
        : state.profile.metals_mg_kg;
      return {
        ...state,
        activePresetId: 'custom',
        profile: {
          ...state.profile,
          ...action.patch,
          metals_mg_kg: nextMetals,
        },
      };
    }

    case 'UPDATE_WEIGHT': {
      const defaults = getDefaults(state);
      if (Object.keys(defaults).length === 0) {
        return state;
      }
      const nextWeights = normaliseWeights(
        { ...state.weights, [action.criterion]: action.value },
        defaults,
      );
      return { ...state, weights: nextWeights };
    }

    case 'SET_WEIGHTS': {
      const defaults =
        state.pathwaysMeta?.default_weights ??
        (Object.keys(action.weights).length > 0 ? action.weights : state.weights);
      if (Object.keys(defaults).length === 0) {
        return state;
      }
      return {
        ...state,
        weights: normaliseWeights(action.weights, defaults),
      };
    }

    case 'RESET_WEIGHTS': {
      if (!state.pathwaysMeta) {
        return state;
      }
      return {
        ...state,
        weights: normaliseWeights(null, state.pathwaysMeta.default_weights),
      };
    }

    case 'SET_METHOD':
      if (state.method === action.method) {
        return state;
      }
      return { ...state, method: action.method };

    case 'EVALUATE_START':
      return {
        ...state,
        status: 'loading',
        error: null,
      };

    case 'EVALUATE_SUCCESS':
      return {
        ...state,
        status: 'success',
        error: null,
        result: action.result,
        selectedPathway: hasPathway(action.result, state.selectedPathway)
          ? state.selectedPathway
          : null,
        boot: { ...state.boot, firstEvaluateDone: true },
      };

    case 'EVALUATE_ERROR':
      return {
        ...state,
        status: 'error',
        error: action.error,
      };

    case 'SENSITIVITY_START':
      return {
        ...state,
        sensitivityStatus: 'loading',
        sensitivityError: null,
      };

    case 'SENSITIVITY_SUCCESS':
      return {
        ...state,
        sensitivityStatus: 'success',
        sensitivityError: null,
        sensitivity: action.sensitivity,
      };

    case 'SENSITIVITY_ERROR':
      return {
        ...state,
        sensitivityStatus: 'error',
        sensitivityError: action.error,
      };

    case 'SELECT_PATHWAY':
      return { ...state, selectedPathway: action.pathway };

    case 'HOVER_PATHWAY':
      return { ...state, hoveredPathway: action.pathway };

    case 'SET_FONTS_READY':
      if (state.boot.fontsReady) {
        return state;
      }
      return {
        ...state,
        boot: { ...state.boot, fontsReady: true },
      };
  }
}

export interface StoreContextValue {
  state: AppState;
  dispatch: Dispatch<AppAction>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export interface StoreProviderProps {
  children: ReactNode;
  initial?: Partial<AppState>;
}

export function StoreProvider({ children, initial }: StoreProviderProps) {
  const [state, dispatch] = useReducer(
    appReducer,
    initial,
    (overrides) => createInitialState(overrides),
  );
  return createElement(StoreContext.Provider, { value: { state, dispatch } }, children);
}

export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
}
