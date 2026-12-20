import { formatScore } from '../lib/format';
import type { PlantVisual, Vec3 } from './scene';

export interface ScreenPoint {
  x: number;
  y: number;
  /** Normalised device depth, -1 (near) to 1 (far). */
  depth: number;
  inFrustum: boolean;
}

/**
 * Projects a world-space point to CSS pixels with a column-major 4x4
 * view-projection matrix (the layout of three's Matrix4.elements).
 */
export function projectToScreen(
  point: Vec3,
  viewProjection: ArrayLike<number>,
  width: number,
  height: number,
): ScreenPoint {
  const m = viewProjection;
  const [x, y, z] = point;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (cw <= 0) {
    return { x: 0, y: 0, depth: Infinity, inFrustum: false };
  }
  const nx = cx / cw;
  const ny = cy / cw;
  const nz = cz / cw;
  return {
    x: ((nx + 1) / 2) * width,
    y: ((1 - ny) / 2) * height,
    depth: nz,
    inFrustum: Math.abs(nx) <= 1 && Math.abs(ny) <= 1 && nz >= -1 && nz <= 1,
  };
}

/** True when the surface at `point` with outward `normal` is on the camera's side of the planet. */
export function facesCamera(point: Vec3, normal: Vec3, cameraPosition: Vec3): boolean {
  const dx = cameraPosition[0] - point[0];
  const dy = cameraPosition[1] - point[1];
  const dz = cameraPosition[2] - point[2];
  return normal[0] * dx + normal[1] * dy + normal[2] * dz > 0;
}

export interface LabelLines {
  rank: string;
  title: string;
  meta: string;
}

export function labelLines(visual: PlantVisual): LabelLines {
  if (visual.status === 'rejected') {
    return {
      rank: 'Gate',
      title: visual.label,
      meta: `${visual.gate ?? ''}: ${visual.reason ?? ''}`,
    };
  }
  return {
    rank: String(visual.rank),
    title: visual.label,
    meta: `Score ${formatScore(visual.score ?? 0)}`,
  };
}

export function accessibleName(visual: PlantVisual): string {
  if (visual.status === 'rejected') {
    return `${visual.label}, rejected at gate ${visual.gate}: ${visual.reason}`;
  }
  const base = `Rank ${visual.rank}, ${visual.label}, score ${formatScore(visual.score ?? 0)}`;
  return visual.status === 'winner' ? `${base}, recommended` : base;
}
