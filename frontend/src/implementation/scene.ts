import {
  AmbientLight,
  Box3,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import type { EvaluateResponse } from '../api/types';
import { facesCamera, projectToScreen } from './labels';
import { PALETTE, buildPad, buildPlant } from './plants';

export type Vec3 = [number, number, number];

// ---------------------------------------------------------------------------
// State to visual mapping (pure)
// ---------------------------------------------------------------------------

export type PlantStatus = 'winner' | 'feasible' | 'rejected';

export interface PlantVisual {
  pathway: string;
  label: string;
  status: PlantStatus;
  rank: number | null;
  score: number | null;
  gate: string | null;
  reason: string | null;
  lit: boolean;
  desaturated: boolean;
  ring: boolean;
  beacon: boolean;
  hatchedPad: boolean;
}

/** One visual per pathway: ranked entries in rank order, then rejected ones. */
export function derivePlantVisuals(result: EvaluateResponse): PlantVisual[] {
  const ranked = [...result.ranking]
    .sort((a, b) => a.rank - b.rank)
    .map<PlantVisual>((entry) => {
      const isWinner = entry.pathway === result.winner;
      return {
        pathway: entry.pathway,
        label: entry.label,
        status: isWinner ? 'winner' : 'feasible',
        rank: entry.rank,
        score: entry.score,
        gate: null,
        reason: null,
        lit: true,
        desaturated: false,
        ring: isWinner,
        beacon: isWinner,
        hatchedPad: false,
      };
    });
  const rejected = result.rejected.map<PlantVisual>((entry) => ({
    pathway: entry.pathway,
    label: entry.label,
    status: 'rejected',
    rank: null,
    score: null,
    gate: entry.gate,
    reason: entry.reason,
    lit: false,
    desaturated: true,
    ring: false,
    beacon: false,
    hatchedPad: true,
  }));
  return [...ranked, ...rejected];
}

// ---------------------------------------------------------------------------
// Placement on the planet (pure)
// ---------------------------------------------------------------------------

export const PLANET_RADIUS = 1;

/** Fixed slot order so a plant keeps its place when the ranking changes. */
export const PLANT_ORDER = [
  'anaerobic_digestion',
  'cement_coprocessing',
  'composting',
  'incineration',
  'pyrolysis',
  'brick_reuse',
  'secured_landfill',
] as const;

export interface Placement {
  position: Vec3;
  normal: Vec3;
}

export function placePlants(pathways: readonly string[], radius = PLANET_RADIUS): Map<string, Placement> {
  const known = PLANT_ORDER.filter((id) => pathways.includes(id));
  const unknown = pathways.filter((id) => !(PLANT_ORDER as readonly string[]).includes(id)).sort();
  const ordered = [...known, ...unknown];
  const count = ordered.length;
  const placements = new Map<string, Placement>();
  ordered.forEach((pathway, index) => {
    const lon = (index / count) * Math.PI * 2;
    const lat = index % 2 === 0 ? 0.36 : 0.06;
    const normal: Vec3 = [
      Math.cos(lat) * Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.cos(lon),
    ];
    placements.set(pathway, {
      normal,
      position: [normal[0] * radius, normal[1] * radius, normal[2] * radius],
    });
  });
  return placements;
}

// ---------------------------------------------------------------------------
// Orbit camera maths (pure)
// ---------------------------------------------------------------------------

export interface Orbit {
  /** Azimuth around +y, radians. */
  theta: number;
  /** Polar angle from +y, radians. */
  phi: number;
  radius: number;
}

export const ORBIT_LIMITS = {
  phiMin: 0.35,
  phiMax: Math.PI - 0.6,
  radiusMin: 1.8,
  radiusMax: 6,
} as const;

export const DEFAULT_ORBIT: Orbit = { theta: 0, phi: 0.98, radius: 4.4 };
export const FOCUS_RADIUS = 2.8;
export const FLY_MS = 400;
export const AUTO_ROTATE_RAD_PER_S = 0.05;
export const IDLE_MS = 2500;
const DRAG_RAD_PER_PX = 0.006;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampRadius(radius: number): number {
  return clamp(radius, ORBIT_LIMITS.radiusMin, ORBIT_LIMITS.radiusMax);
}

export function orbitToPosition(orbit: Orbit): Vec3 {
  const s = Math.sin(orbit.phi);
  return [
    orbit.radius * s * Math.sin(orbit.theta),
    orbit.radius * Math.cos(orbit.phi),
    orbit.radius * s * Math.cos(orbit.theta),
  ];
}

/** Orbit that puts the camera straight above a surface normal (planet centre in view). */
export function orbitForNormal(normal: Vec3, radius: number): Orbit {
  return {
    theta: Math.atan2(normal[0], normal[2]),
    phi: clamp(Math.acos(clamp(normal[1], -1, 1)), ORBIT_LIMITS.phiMin, ORBIT_LIMITS.phiMax),
    radius: clampRadius(radius),
  };
}

export function applyDrag(orbit: Orbit, dx: number, dy: number): Orbit {
  return {
    theta: orbit.theta - dx * DRAG_RAD_PER_PX,
    phi: clamp(orbit.phi - dy * DRAG_RAD_PER_PX, ORBIT_LIMITS.phiMin, ORBIT_LIMITS.phiMax),
    radius: orbit.radius,
  };
}

export function applyZoom(orbit: Orbit, factor: number): Orbit {
  return { ...orbit, radius: clampRadius(orbit.radius * factor) };
}

/** Signed smallest rotation from `from` to `to`, in (-PI, PI]. */
export function shortestAngle(from: number, to: number): number {
  const twoPi = Math.PI * 2;
  let delta = (to - from) % twoPi;
  if (delta > Math.PI) delta -= twoPi;
  if (delta <= -Math.PI) delta += twoPi;
  return delta;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function lerpOrbit(from: Orbit, to: Orbit, t: number): Orbit {
  const k = easeOutCubic(t);
  return {
    theta: from.theta + shortestAngle(from.theta, to.theta) * k,
    phi: from.phi + (to.phi - from.phi) * k,
    radius: from.radius + (to.radius - from.radius) * k,
  };
}

export const MAX_PIXEL_RATIO = 2;

export function cappedPixelRatio(deviceRatio: number): number {
  return Math.min(MAX_PIXEL_RATIO, Math.max(1, deviceRatio || 1));
}

// ---------------------------------------------------------------------------
// Imperative three.js scene
// ---------------------------------------------------------------------------

export function isWebGLAvailable(): boolean {
  try {
    if (typeof window === 'undefined' || !('WebGLRenderingContext' in window)) {
      return false;
    }
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export interface LabelFrame {
  pathway: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface WorldSceneOptions {
  reducedMotion: boolean;
  onPick: (pathway: string) => void;
  onLabels: (frames: LabelFrame[]) => void;
}

export interface WorldScene {
  setVisuals(visuals: PlantVisual[]): void;
  flyTo(pathway: string | null): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

interface PlantEntry {
  root: Group;
  normal: Vec3;
  anchor: Vec3;
}

function disposeObject(object: Object3D): void {
  object.traverse((child) => {
    const node = child as Partial<Mesh>;
    node.geometry?.dispose();
    const material = node.material as Material | Material[] | undefined;
    if (Array.isArray(material)) {
      material.forEach((m) => m.dispose());
    } else {
      material?.dispose();
    }
  });
}

/** Builds the planet scene inside `container`; the caller owns the container, the scene owns its canvas. */
export function createWorldScene(container: HTMLElement, options: WorldSceneOptions): WorldScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(cappedPixelRatio(window.devicePixelRatio));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.05, 40);

  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 4, 5);
  scene.add(sun);

  const planet = new Mesh(
    new IcosahedronGeometry(PLANET_RADIUS, 3),
    new MeshLambertMaterial({ color: 0xe4e0d6, flatShading: true }),
  );
  scene.add(planet);

  const ring = new Mesh(
    new TorusGeometry(PLANET_RADIUS * 1.4, 0.006, 6, 160),
    new MeshBasicMaterial({ color: PALETTE.verdigris }),
  );
  ring.rotation.x = Math.PI / 2 + 0.32;
  ring.rotation.y = 0.12;
  scene.add(ring);

  const plantsRoot = new Group();
  scene.add(plantsRoot);
  const plants = new Map<string, PlantEntry>();

  let orbit: Orbit = { ...DEFAULT_ORBIT };
  let animation: { from: Orbit; to: Orbit; start: number } | null = null;
  let focused: string | null = null;
  let lastInteraction = performance.now();
  let width = 1;
  let height = 1;

  const viewProjection = new Matrix4();
  const up = new Vector3(0, 1, 0);

  function setVisuals(visuals: PlantVisual[]): void {
    const isFirst = plants.size === 0;
    for (const entry of plants.values()) {
      plantsRoot.remove(entry.root);
      disposeObject(entry.root);
    }
    plants.clear();

    const placements = placePlants(visuals.map((v) => v.pathway));
    for (const visual of visuals) {
      const placement = placements.get(visual.pathway)!;
      const root = new Group();
      root.userData.pathway = visual.pathway;
      const plant = buildPlant(visual.pathway, { lit: visual.lit, desaturated: visual.desaturated });
      const plantHeight = new Box3().setFromObject(plant).max.y;
      root.add(plant);
      root.add(buildPad({ hatched: visual.hatchedPad, ring: visual.ring, beacon: visual.beacon }));
      const normal = new Vector3(...placement.normal);
      root.position.set(...placement.position).multiplyScalar(0.995);
      root.quaternion.copy(new Quaternion().setFromUnitVectors(up, normal));
      plantsRoot.add(root);
      const lift = PLANET_RADIUS + plantHeight + 0.06;
      plants.set(visual.pathway, {
        root,
        normal: placement.normal,
        anchor: [placement.normal[0] * lift, placement.normal[1] * lift, placement.normal[2] * lift],
      });
    }

    const winner = visuals.find((v) => v.status === 'winner');
    if (isFirst && winner && !focused) {
      orbit = { ...orbit, theta: orbitForNormal(plants.get(winner.pathway)!.normal, orbit.radius).theta };
    }
  }

  function flyTo(pathway: string | null): void {
    const entry = pathway ? plants.get(pathway) : undefined;
    focused = entry ? pathway : null;
    const target = entry
      ? orbitForNormal(entry.normal, FOCUS_RADIUS)
      : { ...orbit, phi: DEFAULT_ORBIT.phi, radius: DEFAULT_ORBIT.radius };
    lastInteraction = performance.now();
    if (options.reducedMotion) {
      orbit = target;
      animation = null;
    } else {
      animation = { from: { ...orbit }, to: target, start: performance.now() };
    }
  }

  function resize(nextWidth: number, nextHeight: number): void {
    width = Math.max(1, nextWidth);
    height = Math.max(1, nextHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // --- input -------------------------------------------------------------
  const pointers = new Map<number, { x: number; y: number }>();
  let dragDistance = 0;
  let pinchDistance = 0;
  const raycaster = new Raycaster();

  function pickAt(clientX: number, clientY: number): string | null {
    const rect = canvas.getBoundingClientRect();
    const ndc = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects([planet, plantsRoot], true);
    const first = hits[0];
    if (!first) return null;
    let node: Object3D | null = first.object;
    while (node && node.userData.pathway === undefined) node = node.parent;
    return node ? (node.userData.pathway as string) : null;
  }

  function currentPinch(): number {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function onPointerDown(event: PointerEvent): void {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) dragDistance = 0;
    if (pointers.size === 2) pinchDistance = currentPinch();
    lastInteraction = performance.now();
  }

  function onPointerMove(event: PointerEvent): void {
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      canvas.style.cursor = pickAt(event.clientX, event.clientY) ? 'pointer' : 'grab';
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    animation = null;
    lastInteraction = performance.now();
    if (pointers.size === 1) {
      dragDistance += Math.abs(dx) + Math.abs(dy);
      orbit = applyDrag(orbit, dx, dy);
    } else if (pointers.size === 2) {
      dragDistance += Math.abs(dx) + Math.abs(dy);
      const next = currentPinch();
      if (pinchDistance > 0 && next > 0) orbit = applyZoom(orbit, pinchDistance / next);
      pinchDistance = next;
    }
  }

  function onPointerUp(event: PointerEvent): void {
    const wasSingle = pointers.size === 1;
    pointers.delete(event.pointerId);
    if (wasSingle && dragDistance < 6) {
      const pathway = pickAt(event.clientX, event.clientY);
      if (pathway) options.onPick(pathway);
    }
  }

  function onPointerCancel(event: PointerEvent): void {
    pointers.delete(event.pointerId);
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    animation = null;
    lastInteraction = performance.now();
    orbit = applyZoom(orbit, Math.exp(event.deltaY * 0.001));
  }

  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // --- loop --------------------------------------------------------------
  let frameId = 0;
  let lastTime = performance.now();

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (animation) {
      const t = (now - animation.start) / FLY_MS;
      orbit = lerpOrbit(animation.from, animation.to, t);
      if (t >= 1) animation = null;
    } else if (
      !options.reducedMotion &&
      !focused &&
      pointers.size === 0 &&
      now - lastInteraction > IDLE_MS
    ) {
      orbit = { ...orbit, theta: orbit.theta + AUTO_ROTATE_RAD_PER_S * dt };
    }

    const position = orbitToPosition(orbit);
    camera.position.set(...position);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);

    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const frames: LabelFrame[] = [];
    for (const [pathway, entry] of plants) {
      const screen = projectToScreen(entry.anchor, viewProjection.elements, width, height);
      frames.push({
        pathway,
        x: screen.x,
        y: screen.y,
        visible: screen.inFrustum && facesCamera(entry.anchor, entry.normal, position),
      });
    }
    options.onLabels(frames);

    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);

  function dispose(): void {
    cancelAnimationFrame(frameId);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('wheel', onWheel);
    disposeObject(scene);
    plants.clear();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  return { setVisuals, flyTo, resize, dispose };
}
