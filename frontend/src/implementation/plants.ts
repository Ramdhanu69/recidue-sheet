import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  type Material,
} from 'three';

/** Every plant is built in a local frame: base on y = 0, +y up, fronts facing +z. */

export interface PlantLook {
  lit: boolean;
  desaturated: boolean;
}

export const PALETTE = {
  body: 0xf8f6f1,
  trim: 0xc9c4b8,
  dark: 0x5c6168,
  earth: 0xbdb3a2,
  windowLit: 0xd9efe9,
  windowDark: 0x2a2e34,
  verdigris: 0x17806d,
  reject: 0x7b7f86,
  rejectDark: 0x4a4e55,
  pad: 0xd9d5cb,
  hatch: 0x9a9ea5,
} as const;

/** Segments [x1, z1, x2, z2] of 45-degree hatch lines clipped to a square of side `size` centred on 0. */
export function hatchSegments(size: number, spacing: number): Array<[number, number, number, number]> {
  const h = size / 2;
  const segments: Array<[number, number, number, number]> = [];
  // Lines z = x - c for c in (-size, size).
  const steps = Math.floor(size / spacing);
  for (let i = -steps; i <= steps; i += 1) {
    const c = i * spacing;
    const x1 = Math.max(-h, -h + c);
    const x2 = Math.min(h, h + c);
    if (x2 - x1 > 1e-9) {
      segments.push([x1, x1 - c, x2, x2 - c]);
    }
  }
  return segments;
}

class Kit {
  private readonly materials = new Map<number, MeshLambertMaterial>();

  constructor(private readonly look: PlantLook) {}

  colour(name: keyof typeof PALETTE): number {
    if (this.look.desaturated) {
      if (name === 'dark' || name === 'windowDark' || name === 'windowLit') {
        return PALETTE.rejectDark;
      }
      return PALETTE.reject;
    }
    return PALETTE[name];
  }

  material(name: keyof typeof PALETTE): MeshLambertMaterial {
    const colour = this.colour(name);
    let mat = this.materials.get(colour);
    if (!mat) {
      mat = new MeshLambertMaterial({ color: colour, flatShading: true });
      this.materials.set(colour, mat);
    }
    return mat;
  }

  windowMaterial(): Material {
    if (this.look.lit && !this.look.desaturated) {
      return new MeshBasicMaterial({ color: PALETTE.windowLit });
    }
    return this.material('windowDark');
  }

  box(group: Group, w: number, h: number, d: number, x: number, y: number, z: number, tone: keyof typeof PALETTE = 'body'): Mesh {
    const mesh = new Mesh(new BoxGeometry(w, h, d), this.material(tone));
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  }

  cylinder(group: Group, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, tone: keyof typeof PALETTE = 'body', segments = 10): Mesh {
    const mesh = new Mesh(new CylinderGeometry(rTop, rBottom, h, segments), this.material(tone));
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  }

  dome(group: Group, r: number, x: number, y: number, z: number, tone: keyof typeof PALETTE = 'body'): Mesh {
    const mesh = new Mesh(new SphereGeometry(r, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), this.material(tone));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  cone(group: Group, r: number, h: number, x: number, y: number, z: number, tone: keyof typeof PALETTE = 'trim'): Mesh {
    const mesh = new Mesh(new ConeGeometry(r, h, 10), this.material(tone));
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  }

  windows(group: Group, count: number, x0: number, y: number, z: number, spacing: number): void {
    const mat = this.windowMaterial();
    for (let i = 0; i < count; i += 1) {
      const pane = new Mesh(new BoxGeometry(0.014, 0.014, 0.004), mat);
      pane.position.set(x0 + i * spacing, y, z);
      group.add(pane);
    }
  }
}

function securedLandfill(kit: Kit, g: Group): void {
  kit.box(g, 0.38, 0.012, 0.38, 0, 0, 0, 'dark'); // liner edge
  kit.box(g, 0.34, 0.05, 0.34, 0, 0.012, 0, 'earth');
  kit.box(g, 0.26, 0.05, 0.26, 0, 0.062, 0, 'earth');
  kit.box(g, 0.18, 0.04, 0.18, 0, 0.112, 0, 'earth');
  kit.box(g, 0.2, 0.012, 0.2, 0, 0.152, 0, 'trim'); // cap
}

function incineration(kit: Kit, g: Group): void {
  kit.box(g, 0.22, 0.12, 0.16, 0, 0, 0.02);
  kit.box(g, 0.23, 0.014, 0.17, 0, 0.12, 0.02, 'trim');
  kit.windows(g, 5, -0.08, 0.07, 0.102, 0.04);
  kit.cylinder(g, 0.016, 0.022, 0.42, 0.06, 0, -0.08, 'trim');
  kit.cylinder(g, 0.024, 0.024, 0.012, 0.06, 0.36, -0.08, 'dark');
}

function cementCoprocessing(kit: Kit, g: Group): void {
  const kiln = new Mesh(new CylinderGeometry(0.03, 0.03, 0.3, 10), kit.material('body'));
  kiln.rotation.z = Math.PI / 2 - 0.06;
  kiln.position.set(-0.02, 0.065, 0.06);
  g.add(kiln);
  kit.box(g, 0.02, 0.04, 0.03, -0.1, 0, 0.06, 'dark');
  kit.box(g, 0.02, 0.05, 0.03, 0.04, 0, 0.06, 'dark');
  kit.box(g, 0.07, 0.3, 0.07, 0.15, 0, 0.06); // preheater tower
  kit.windows(g, 1, 0.15, 0.24, 0.097, 0);
  kit.windows(g, 1, 0.15, 0.17, 0.097, 0);
  kit.windows(g, 1, 0.15, 0.1, 0.097, 0);
  kit.cylinder(g, 0.035, 0.035, 0.16, -0.08, 0, -0.08);
  kit.cone(g, 0.037, 0.04, -0.08, 0.16, -0.08);
  kit.cylinder(g, 0.035, 0.035, 0.16, 0.01, 0, -0.08);
  kit.cone(g, 0.037, 0.04, 0.01, 0.16, -0.08);
}

function anaerobicDigestion(kit: Kit, g: Group): void {
  kit.cylinder(g, 0.07, 0.07, 0.08, -0.08, 0, 0.04);
  kit.dome(g, 0.07, -0.08, 0.08, 0.04, 'trim');
  kit.cylinder(g, 0.07, 0.07, 0.08, 0.08, 0, 0.04);
  kit.dome(g, 0.07, 0.08, 0.08, 0.04, 'trim');
  kit.cylinder(g, 0.055, 0.055, 0.02, 0, 0, -0.11, 'dark'); // gas holder
  kit.dome(g, 0.055, 0, 0.02, -0.11);
  kit.box(g, 0.06, 0.05, 0.04, 0, 0, 0.13);
  kit.windows(g, 2, -0.012, 0.03, 0.152, 0.024);
}

function composting(kit: Kit, g: Group): void {
  for (let i = 0; i < 4; i += 1) {
    const r = 0.04;
    const row = new Mesh(new CylinderGeometry(r, r, 0.32, 3), kit.material('earth'));
    row.rotation.x = -Math.PI / 2; // lay along z, ridge up
    row.scale.set(1.5, 1, 1);
    row.position.set(-0.12 + i * 0.075, r * 0.5, 0);
    g.add(row);
  }
  kit.box(g, 0.08, 0.05, 0.05, 0.16, 0, 0.14, 'trim');
  kit.windows(g, 2, 0.15, 0.03, 0.167, 0.02);
}

function brickReuse(kit: Kit, g: Group): void {
  kit.box(g, 0.32, 0.07, 0.09, 0, 0, 0.06); // tunnel kiln
  const roof = new Mesh(new CylinderGeometry(0.045, 0.045, 0.32, 10, 1, false, 0, Math.PI), kit.material('trim'));
  roof.rotation.z = Math.PI / 2;
  roof.position.set(0, 0.07, 0.06);
  g.add(roof);
  kit.windows(g, 6, -0.125, 0.035, 0.107, 0.05);
  kit.cylinder(g, 0.012, 0.014, 0.12, 0.13, 0.07, 0.06, 'dark');
  for (let layer = 0; layer < 3; layer += 1) {
    for (let col = 0; col < 2; col += 1) {
      for (let row = 0; row < 2; row += 1) {
        kit.box(g, 0.045, 0.028, 0.045, -0.06 + col * 0.05, layer * 0.03, -0.1 + row * 0.05, 'earth');
      }
    }
  }
}

function pyrolysis(kit: Kit, g: Group): void {
  kit.cylinder(g, 0.04, 0.045, 0.3, -0.05, 0, 0); // retort tower
  kit.cylinder(g, 0.05, 0.05, 0.012, -0.05, 0.1, 0, 'dark');
  kit.cylinder(g, 0.05, 0.05, 0.012, -0.05, 0.2, 0, 'dark');
  kit.cone(g, 0.045, 0.05, -0.05, 0.3, 0);
  kit.windows(g, 1, -0.05, 0.15, 0.045, 0);
  kit.windows(g, 1, -0.05, 0.25, 0.045, 0);
  for (const [lx, lz] of [[0.06, -0.04], [0.12, -0.04], [0.06, 0.02], [0.12, 0.02]]) {
    kit.box(g, 0.008, 0.08, 0.008, lx, 0, lz, 'dark');
  }
  const hopper = new Mesh(new ConeGeometry(0.05, 0.07, 8), kit.material('trim'));
  hopper.rotation.x = Math.PI; // point down
  hopper.position.set(0.09, 0.115, -0.01);
  g.add(hopper);
  kit.box(g, 0.1, 0.012, 0.1, 0.09, 0.15, -0.01, 'trim');
}

function genericBlock(kit: Kit, g: Group): void {
  kit.box(g, 0.18, 0.1, 0.14, 0, 0, 0);
  kit.windows(g, 4, -0.06, 0.06, 0.072, 0.04);
}

const BUILDERS: Record<string, (kit: Kit, g: Group) => void> = {
  secured_landfill: securedLandfill,
  incineration,
  cement_coprocessing: cementCoprocessing,
  anaerobic_digestion: anaerobicDigestion,
  composting,
  brick_reuse: brickReuse,
  pyrolysis,
};

export const PLANT_KINDS = Object.keys(BUILDERS);

export function buildPlant(pathway: string, look: PlantLook): Group {
  const group = new Group();
  group.name = `plant:${pathway}`;
  (BUILDERS[pathway] ?? genericBlock)(new Kit(look), group);
  return group;
}

export const PAD_SIZE = 0.46;

/** Ground marking under a plant: plain pad, hatched pad (rejected), plus ring and beacon for the winner. */
export function buildPad(options: { hatched: boolean; ring: boolean; beacon: boolean }): Group {
  const group = new Group();
  group.name = 'pad';
  const lift = 0.014;

  if (options.hatched) {
    const half = PAD_SIZE / 2;
    const points: number[] = [
      -half, 0, -half, half, 0, -half,
      half, 0, -half, half, 0, half,
      half, 0, half, -half, 0, half,
      -half, 0, half, -half, 0, -half,
    ];
    for (const [x1, z1, x2, z2] of hatchSegments(PAD_SIZE, 0.04)) {
      points.push(x1, 0, z1, x2, 0, z2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    const lines = new LineSegments(geometry, new LineBasicMaterial({ color: PALETTE.hatch }));
    lines.position.y = lift;
    group.add(lines);
  } else {
    const pad = new Mesh(
      new BoxGeometry(PAD_SIZE, 0.006, PAD_SIZE),
      new MeshLambertMaterial({ color: PALETTE.pad, flatShading: true }),
    );
    pad.position.y = lift - 0.003;
    group.add(pad);
  }

  if (options.ring) {
    const ring = new Mesh(
      new RingGeometry(0.27, 0.3, 48),
      new MeshBasicMaterial({ color: PALETTE.verdigris, side: DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = lift + 0.002;
    group.add(ring);
  }

  if (options.beacon) {
    const height = 0.9;
    const beacon = new Mesh(
      new CylinderGeometry(0.006, 0.006, height, 6, 1, true),
      new MeshBasicMaterial({ color: PALETTE.verdigris, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    beacon.position.y = height / 2;
    beacon.name = 'beacon';
    group.add(beacon);
  }

  return group;
}
