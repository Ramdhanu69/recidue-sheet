import { describe, it, expect } from 'vitest';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import {
  accessibleName,
  facesCamera,
  labelLines,
  projectToScreen,
  resolveLabelCollisions,
  type LabelBox,
} from '../src/implementation/labels';
import { derivePlantVisuals, type Vec3 } from '../src/implementation/scene';
import { foodFixture } from './fixtures';

function cameraAt(position: Vec3, aspect: number): { camera: PerspectiveCamera; vp: Matrix4 } {
  const camera = new PerspectiveCamera(38, aspect, 0.05, 40);
  camera.position.set(...position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return { camera, vp };
}

describe('projectToScreen', () => {
  it('maps NDC corners and centre to CSS pixels with y pointing down', () => {
    const identity = new Matrix4().elements;
    expect(projectToScreen([0, 0, 0], identity, 800, 600)).toMatchObject({ x: 400, y: 300, inFrustum: true });
    expect(projectToScreen([-1, 1, 0], identity, 800, 600)).toMatchObject({ x: 0, y: 0 });
    expect(projectToScreen([1, -1, 0], identity, 800, 600)).toMatchObject({ x: 800, y: 600 });
    expect(projectToScreen([1.2, 0, 0], identity, 800, 600).inFrustum).toBe(false);
  });

  it('agrees with three.js Vector3.project for a perspective camera', () => {
    const width = 1280;
    const height = 720;
    const { camera, vp } = cameraAt([1.2, 2.4, 2.6], width / height);
    const points: Vec3[] = [
      [0, 0, 0],
      [0.3, 1.1, 0.2],
      [-0.5, 0.4, 0.9],
      [0.8, -0.2, 0.6],
    ];
    for (const point of points) {
      const ours = projectToScreen(point, vp.elements, width, height);
      const ndc = new Vector3(...point).project(camera);
      expect(ours.x).toBeCloseTo(((ndc.x + 1) / 2) * width, 6);
      expect(ours.y).toBeCloseTo(((1 - ndc.y) / 2) * height, 6);
      expect(ours.depth).toBeCloseTo(ndc.z, 9);
    }
  });

  it('projects the planet centre to the middle of the viewport', () => {
    const { vp } = cameraAt([0, 1.5, 3.3], 4 / 3);
    const p = projectToScreen([0, 0, 0], vp.elements, 400, 300);
    expect(p.x).toBeCloseTo(200, 6);
    expect(p.y).toBeCloseTo(150, 6);
  });

  it('marks points behind the camera as not visible', () => {
    const { vp } = cameraAt([0, 0, 3], 1);
    expect(projectToScreen([0, 0, 5], vp.elements, 100, 100).inFrustum).toBe(false);
  });
});

describe('facesCamera', () => {
  it('hides labels on the far side of the planet', () => {
    const camera: Vec3 = [0, 0, 3];
    expect(facesCamera([0, 0, 1.2], [0, 0, 1], camera)).toBe(true);
    expect(facesCamera([0, 0, -1.2], [0, 0, -1], camera)).toBe(false);
    expect(facesCamera([1.2, 0, 0], [1, 0, 0], camera)).toBe(false); // grazing
  });
});

describe('label text', () => {
  const visuals = derivePlantVisuals(foodFixture);
  const winner = visuals.find((v) => v.status === 'winner')!;
  const second = visuals.find((v) => v.rank === 2)!;
  const rejected = visuals.find((v) => v.status === 'rejected')!;

  it('winner shows 1 and its score', () => {
    expect(labelLines(winner)).toEqual({
      rank: '1',
      title: 'Anaerobic digestion',
      meta: `Score ${foodFixture.ranking[0].score.toFixed(3)}`,
    });
    expect(accessibleName(winner)).toMatch(/^Rank 1, Anaerobic digestion, score 0\.\d{3}, recommended$/);
  });

  it('feasible non-winner shows its rank and score', () => {
    expect(labelLines(second).rank).toBe('2');
    expect(labelLines(second).meta).toBe(`Score ${foodFixture.ranking[1].score.toFixed(3)}`);
    expect(accessibleName(second)).not.toMatch(/recommended/);
  });

  it('rejected shows the gate and the reason', () => {
    expect(labelLines(rejected)).toEqual({
      rank: 'Gate',
      title: 'Brick / construction-material reuse',
      meta: 'organic_pct_max: Organic content 78% exceeds maximum 35%',
    });
    expect(accessibleName(rejected)).toBe(
      'Brick / construction-material reuse, rejected at gate organic_pct_max: Organic content 78% exceeds maximum 35%',
    );
  });
});

describe('resolveLabelCollisions', () => {
  function overlaps(a: LabelBox, ay: number, b: LabelBox, by: number): boolean {
    return a.x < b.x + b.width && b.x < a.x + a.width && ay < by + b.height && by < ay + a.height;
  }

  it('keeps the winner anchored and shifts overlapping labels vertically', () => {
    const winner: LabelBox = {
      pathway: 'secured_landfill',
      x: 640,
      y: 330,
      width: 240,
      height: 36,
      priority: 0,
    };
    const leftRejected: LabelBox = {
      pathway: 'brick_reuse',
      x: 445,
      y: 350,
      width: 260,
      height: 36,
      priority: 2,
    };
    const rightRejected: LabelBox = {
      pathway: 'anaerobic_digestion',
      x: 825,
      y: 300,
      width: 260,
      height: 36,
      priority: 2,
    };

    const resolved = resolveLabelCollisions([leftRejected, rightRejected, winner]);
    const wy = resolved.get('secured_landfill')!;
    const ly = resolved.get('brick_reuse')!;
    const ry = resolved.get('anaerobic_digestion')!;

    expect(wy).toBe(winner.y);
    expect(ly).toBeGreaterThanOrEqual(wy + winner.height + 8);
    expect(ry + rightRejected.height + 8).toBeLessThanOrEqual(wy);
    expect(overlaps(winner, wy, leftRejected, ly)).toBe(false);
    expect(overlaps(winner, wy, rightRejected, ry)).toBe(false);
  });

  it('leaves non-overlapping labels unchanged', () => {
    const a: LabelBox = { pathway: 'a', x: 100, y: 100, width: 150, height: 36, priority: 0 };
    const b: LabelBox = { pathway: 'b', x: 400, y: 100, width: 150, height: 36, priority: 2 };

    const resolved = resolveLabelCollisions([a, b]);
    expect(resolved.get('a')).toBe(100);
    expect(resolved.get('b')).toBe(100);
  });

  it('resolves a stack of three colliding labels without any pairwise overlap', () => {
    const boxes: LabelBox[] = [
      { pathway: 'winner', x: 200, y: 200, width: 200, height: 36, priority: 0 },
      { pathway: 'second', x: 210, y: 205, width: 200, height: 36, priority: 1 },
      { pathway: 'third', x: 220, y: 210, width: 200, height: 36, priority: 2 },
    ];

    const resolved = resolveLabelCollisions(boxes);
    expect(resolved.get('winner')).toBe(200);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(
          overlaps(boxes[i], resolved.get(boxes[i].pathway)!, boxes[j], resolved.get(boxes[j].pathway)!),
        ).toBe(false);
      }
    }
  });
});
