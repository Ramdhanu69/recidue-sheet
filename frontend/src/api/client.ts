import type {
  EvaluateRequest,
  EvaluateResponse,
  HTTPValidationError,
  HealthOut,
  PathwaysOut,
  PresetOut,
  SensitivityResponse,
} from './types';

const API_BASE = '/api';

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(message: string, status: number, detail: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function formatErrorMessage(status: number, statusText: string, detail: unknown): string {
  if (typeof detail === 'string' && detail.trim().length > 0) {
    return detail;
  }
  if (detail && typeof detail === 'object' && 'detail' in detail) {
    const inner = (detail as { detail?: unknown }).detail;
    if (Array.isArray(inner) && inner.length > 0) {
      return (inner as NonNullable<HTTPValidationError['detail']>)
        .map((item) => {
          const path = Array.isArray(item.loc) ? item.loc.join('.') : '';
          return path ? `${path}: ${item.msg}` : item.msg;
        })
        .join('; ');
    }
    if (typeof inner === 'string' && inner.trim().length > 0) {
      return inner;
    }
  }
  return statusText ? `Request failed (${status} ${statusText})` : `Request failed (${status})`;
}

async function parseError(response: Response): Promise<ApiError> {
  const contentType = response.headers.get('content-type') ?? '';
  let detail: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      detail = await response.json();
    } catch {
      detail = null;
    }
  } else {
    try {
      const text = await response.text();
      detail = text.length > 0 ? text : null;
    } catch {
      detail = null;
    }
  }
  return new ApiError(
    formatErrorMessage(response.status, response.statusText, detail),
    response.status,
    detail,
  );
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as T;
}

function postJsonInit(body: EvaluateRequest, signal?: AbortSignal): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  };
}

export function getHealth(signal?: AbortSignal): Promise<HealthOut> {
  return requestJson<HealthOut>('/health', { signal });
}

export function getPresets(signal?: AbortSignal): Promise<PresetOut[]> {
  return requestJson<PresetOut[]>('/presets', { signal });
}

export function getPathways(signal?: AbortSignal): Promise<PathwaysOut> {
  return requestJson<PathwaysOut>('/pathways', { signal });
}

export function evaluate(
  request: EvaluateRequest,
  signal?: AbortSignal,
): Promise<EvaluateResponse> {
  return requestJson<EvaluateResponse>('/evaluate', postJsonInit(request, signal));
}

export function getSensitivity(
  request: EvaluateRequest,
  signal?: AbortSignal,
): Promise<SensitivityResponse> {
  return requestJson<SensitivityResponse>('/sensitivity', postJsonInit(request, signal));
}

export async function exportXlsx(
  request: EvaluateRequest,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await fetch(`${API_BASE}/export/xlsx`, postJsonInit(request, signal));
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.blob();
}
