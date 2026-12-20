import { describe, it, expect } from 'vitest';
import { Box3, Mesh } from 'three';
import {
  ORBIT_LIMITS,
  PLANT_ORDER,
  applyDrag,
  applyZoom,
  cappedPixelRatio,
  derivePlantVisuals,
  lerpOrbit,
  orbitForNormal,
  orbitToPosition,
  placePlants,
  shortestAngle,
  type Vec3,
} from '../src/implementation/scene';
import { PAD_SIZE, PLANT_KINDS, buildPad, buildPlant, hatchSegments } from '../src/implementation/plants';
import type { EvaluateResponse } from '../src/api/types';
import { electroplatingFixture, foodFixture, textileFixture } from './fixtures';

const FIXTURES: Array<[string, EvaluateResponse]> = [
  ['food', foodFixture],
  ['textile', textileFixture],
  ['electroplating', electroplatingFixture],
];

function length(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function angleBetween(a: Vec3, b: Vec3): number {
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (length(a) * length(b));
  return Math.acos(Math.min(1, Math.max(-1, dot)));
}

describe('derivePlantVisuals (state to visual mapping)', () => {
  it.each(FIXTURES)('%s: one plant per pathway, exactly one winner with ring and beacon', (_name, result) => {
    const visuals = derivePlantVisuals(result);
    expect(visuals).toHaveLength(result.ranking.length + result.rejected.length);
    expect(new Set(visuals.map((v) => v.pathway)).size).toBe(visuals.length);

    const winners = visuals.filter((v) => v.status === 'winner');
    expect(winners).toHaveLength(1);
    expect(winners[0].pathway).toBe(result.winner);
    expect(winners[0]).toMatchObject({ ring: true, beacon: true, lit: true, rank: 1 });
    expect(visuals.filter((v) => v.ring || v.beacon)).toEqual(winners);
  });

  it.each(FIXTURES)('%s: rejected plants are desaturated, unlit, hatched and carry gate and reason', (_name, result) => {
    const visuals = derivePlantVisuals(result);
    const rejected = visuals.filter((v) => v.status === 'rejected');
    expect(rejected.map((v) => v.pathway)).toEqual(result.rejected.map((r) => r.pathway));
    for (const visual of rejected) {
      const source = result.rejected.find((r) => r.pathway === visual.pathway)!;
      expect(visual).toMatchObject({
        lit: false,
        desaturated: true,
        hatchedPad: true,
        rank: null,
        score: null,
        gate: source.gate,
        reason: source.reason,
      });
    }
    for (const visual of visuals.filter((v) => v.status !== 'rejected')) {
      expect(visual).toMatchObject({ lit: true, desaturated: false, hatchedPad: false });
    }
  });

  it('keeps ranked plants in rank order with the score from the response', () => {
    const visuals = derivePlantVisuals(foodFixture);
    const ranked = visuals.filter((v) => v.status !== 'rejected');
    expect(ranked.map((v) => v.rank)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ranked.map((v) => v.score)).toEqual(foodFixture.ranking.map((r) => r.score));
  });

  it('moves the glow when a new result changes the winner', () => {
    const [first, second, ...rest] = foodFixture.ranking;
    const reweighted: EvaluateResponse = {
      ...foodFixture,
      winner: second.pathway,
      ranking: [{ ...second, rank: 1 }, { ...first, rank: 2 }, ...rest],
    };
    const before = derivePlantVisuals(foodFixture).find((v) => v.ring)!;
    const after = derivePlantVisuals(reweighted).find((v) => v.ring)!;
    expect(before.pathway).toBe('anaerobic_digestion');
    expect(after.pathway).toBe('cement_coprocessing');
  });

  it('electroplating has a single lit plant and six rejected', () => {
    const visuals = derivePlantVisuals(electroplatingFixture);
    expect(visuals.filter((v) => v.lit).map((v) => v.pathway)).toEqual(['secured_landfill']);
    expect(visuals.filter((v) => v.status === 'rejected')).toHaveLength(6);
  });
});

describe('placePlants', () => {
  const ids = [...PLANT_ORDER];

  it('puts every plant on the planet surface with a unit outward normal', () => {
    const placements = placePlants(ids, 1.5);
    expect(placements.size).toBe(7);
    for (const { position, normal } of placements.values()) {
      expect(length(position)).toBeCloseTo(1.5, 9);
      expect(length(normal)).toBeCloseTo(1, 9);
      expect(position[0] / 1.5).toBeCloseTo(normal[0], 9);
      expect(position[1] / 1.5).toBeCloseTo(normal[1], 9);
      expect(position[2] / 1.5).toBeCloseTo(normal[2], 9);
      expect(normal[1]).toBeGreaterThanOrEqual(0); // upper band, faces the default camera
    }
  });

  it('keeps plants apart so footprints never overlap', () => {
    const normals = [...placePlants(ids).values()].map((p) => p.normal);
    let min = Infinity;
    for (let i = 0; i < normals.length; i += 1) {
      for (let j = i + 1; j < normals.length; j += 1) {
        min = Math.min(min, angleBetween(normals[i], normals[j]));
      }
    }
    // Pad diagonal is PAD_SIZE * sqrt(2) on a unit planet.
    expect(min).toBeGreaterThan(PAD_SIZE * Math.SQRT2);
  });

  it('is independent of ranking order, so a plant keeps its place when weights change', () => {
    const a = placePlants(ids);
    const b = placePlants([...ids].reverse());
    const c = placePlants(derivePlantVisuals(textileFixture).map((v) => v.pathway));
    for (const id of ids) {
      expect(b.get(id)).toEqual(a.get(id));
      expect(c.get(id)).toEqual(a.get(id));
    }
  });

  it('places unknown pathway ids after the known ones', () => {
    const placements = placePlants([...ids, 'future_route']);
    expect(placements.size).toBe(8);
    expect(length(placements.get('future_route')!.position)).toBeCloseTo(1, 9);
  });
});

describe('orbit maths', () => {
  it('orbitForNormal places the camera on the normal ray (fly-to target)', () => {
    for (const { normal } of placePlants([...PLANT_ORDER]).values()) {
      const orbit = orbitForNormal(normal, 2.1);
      const position = orbitToPosition(orbit);
      expect(length(position)).toBeCloseTo(2.1, 9);
      expect(angleBetween(position, normal)).toBeLessThan(1e-6);
    }
  });

  it('clamps drag tilt and zoom to the limits', () => {
    const start = { theta: 0, phi: 1, radius: 3 };
    expect(applyDrag(start, 0, 10_000).phi).toBe(ORBIT_LIMITS.phiMin);
    expect(applyDrag(start, 0, -10_000).phi).toBe(ORBIT_LIMITS.phiMax);
    expect(applyDrag(start, 100, 0).theta).toBeLessThan(0);
    expect(applyZoom(start, 100).radius).toBe(ORBIT_LIMITS.radiusMax);
    expect(applyZoom(start, 0.01).radius).toBe(ORBIT_LIMITS.radiusMin);
  });

  it('interpolates along the shortest arc and lands exactly on the target', () => {
    expect(shortestAngle(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2, 9);
    expect(shortestAngle(Math.PI * 2 - 0.1, 0.1)).toBeCloseTo(0.2, 9);
    const from = { theta: 0.1, phi: 1, radius: 3.6 };
    const to = { theta: Math.PI * 2 - 0.1, phi: 1.3, radius: 2.1 };
    const mid = lerpOrbit(from, to, 0.5);
    expect(mid.theta).toBeLessThan(0.1);
    expect(mid.theta).toBeGreaterThan(-0.1);
    const end = lerpOrbit(from, to, 1);
    expect(end.phi).toBeCloseTo(1.3, 9);
    expect(end.radius).toBeCloseTo(2.1, 9);
    expect(Math.cos(end.theta)).toBeCloseTo(Math.cos(to.theta), 9);
  });

  it('caps device pixel ratio at 2', () => {
    expect(cappedPixelRatio(3)).toBe(2);
    expect(cappedPixelRatio(1.25)).toBe(1.25);
    expect(cappedPixelRatio(0)).toBe(1);
  });
});

describe('plants and pads', () => {
  it('builds a distinct primitive-only plant for each of the 7 pathways', () => {
    expect([...PLANT_KINDS].sort()).toEqual([...PLANT_ORDER].sort());
    for (const id of PLANT_KINDS) {
      const plant = buildPlant(id, { lit: true, desaturated: false });
      let meshes = 0;
      plant.traverse((child) => {
        if (child instanceof Mesh) meshes += 1;
      });
      expect(meshes).toBeGreaterThanOrEqual(4);
      const box = new Box3().setFromObject(plant);
      expect(box.min.y).toBeGreaterThanOrEqual(-1e-6); // sits on the ground
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(PAD_SIZE);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(PAD_SIZE);
    }
  });

  it('hatch segments are 45-degree lines clipped inside the pad', () => {
    const half = PAD_SIZE / 2;
    const segments = hatchSegments(PAD_SIZE, 0.04);
    expect(segments.length).toBeGreaterThan(10);
    for (const [x1, z1, x2, z2] of segments) {
      for (const v of [x1, z1, x2, z2]) {
        expect(Math.abs(v)).toBeLessThanOrEqual(half + 1e-9);
      }
      expect(z2 - z1).toBeCloseTo(x2 - x1, 9);
      expect(x2).toBeGreaterThan(x1);
    }
  });

  it('only the winner pad gets the ring and the beacon', () => {
    const names = (g: ReturnType<typeof buildPad>) => g.children.map((c) => c.name);
    expect(names(buildPad({ hatched: false, ring: true, beacon: true }))).toContain('beacon');
    expect(names(buildPad({ hatched: true, ring: false, beacon: false }))).not.toContain('beacon');
  });
});
