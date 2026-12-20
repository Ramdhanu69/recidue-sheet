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

export const DEFAULT_LABEL_WIDTH = 220;
export const DEFAULT_LABEL_HEIGHT = 36;
export const DEFAULT_LABEL_GAP_X = 6;
export const DEFAULT_LABEL_GAP_Y = 8;

export interface LabelBox {
  pathway: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Lower values stay closer to their projected anchor (e.g. 0 for winner). */
  priority?: number;
}

export interface LabelCollisionOptions {
  gapX?: number;
  gapY?: number;
}

function boxesOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  b: LabelBox,
  gapX: number,
  gapY: number,
): boolean {
  return (
    ax < b.x + b.width + gapX &&
    b.x < ax + aw + gapX &&
    ay < b.y + b.height + gapY &&
    b.y < ay + ah + gapY
  );
}

/**
 * Resolves overlapping projected labels by shifting lower-priority labels
 * vertically while keeping higher-priority ones (e.g. the winner) anchored.
 * Returns a map of pathway id to adjusted anchor y coordinate.
 */
export function resolveLabelCollisions(
  boxes: readonly LabelBox[],
  options: LabelCollisionOptions = {},
): Map<string, number> {
  const gapX = options.gapX ?? DEFAULT_LABEL_GAP_X;
  const gapY = options.gapY ?? DEFAULT_LABEL_GAP_Y;
  const resolved = new Map<string, number>();

  const ordered = [...boxes].sort((a, b) => {
    const pa = a.priority ?? 1;
    const pb = b.priority ?? 1;
    if (pa !== pb) return pa - pb;
    if (a.y !== b.y) return a.y - b.y;
    return a.pathway < b.pathway ? -1 : a.pathway > b.pathway ? 1 : 0;
  });

  const placed: LabelBox[] = [];
  for (const box of ordered) {
    const horizontalNeighbors = placed.filter(
      (other) => box.x < other.x + other.width + gapX && other.x < box.x + box.width + gapX,
    );
    const hasOverlap = (candidateY: number): boolean =>
      horizontalNeighbors.some((other) =>
        boxesOverlap(box.x, candidateY, box.width, box.height, other, gapX, gapY),
      );

    let y = box.y;
    if (hasOverlap(y)) {
      const candidates: number[] = [];
      for (const other of horizontalNeighbors) {
        candidates.push(other.y - box.height - gapY);
        candidates.push(other.y + other.height + gapY);
      }
      let bestY = y;
      let bestDist = Infinity;
      for (const candidateY of candidates) {
        if (hasOverlap(candidateY)) continue;
        const dist = Math.abs(candidateY - box.y);
        if (dist < bestDist || (dist === bestDist && candidateY < bestY)) {
          bestDist = dist;
          bestY = candidateY;
        }
      }
      y = bestY;
    }

    placed.push({ ...box, y });
    resolved.set(box.pathway, y);
  }

  return resolved;
}
