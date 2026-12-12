/**
 * Procedural tree skeletons. A skeleton is generated once per species/seed; the
 * growth value g (0..1) then decides which branches and leaves exist and how long,
 * thick and coloured they are, so every stage has different geometry, not a scaled copy.
 */
export type Species = "oak" | "sakura" | "spruce";
export type Vec3 = [number, number, number];

export type Branch = { parent: number; at: number; dir: Vec3; length: number; radius: number; appear: number; depth: number };
export type Leaf = { branch: number; at: number; dir: Vec3; size: number; appear: number; vanish?: number; kind: "leaf" | "cotyledon" | "blossom" | "needle" };
export type Skeleton = { branches: Branch[]; leaves: Leaf[] };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Direction rotated away from `base` by `tilt` radians around azimuth `az`. */
function spread(base: Vec3, tilt: number, az: number): Vec3 {
  const b = norm(base);
  const helper: Vec3 = Math.abs(b[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm([b[1] * helper[2] - b[2] * helper[1], b[2] * helper[0] - b[0] * helper[2], b[0] * helper[1] - b[1] * helper[0]]);
  const w: Vec3 = [b[1] * u[2] - b[2] * u[1], b[2] * u[0] - b[0] * u[2], b[0] * u[1] - b[1] * u[0]];
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const ca = Math.cos(az), sa = Math.sin(az);
  return norm([b[0] * c + (u[0] * ca + w[0] * sa) * s, b[1] * c + (u[1] * ca + w[1] * sa) * s, b[2] * c + (u[2] * ca + w[2] * sa) * s]);
}

export function buildSkeleton(species: Species, seed = 7): Skeleton {
  const r = rng(seed * 9973 + species.length * 131);
  const branches: Branch[] = [];
  const leaves: Leaf[] = [];
  // Stem/trunk: a slightly leaning main axis made of 3 segments so it can curve.
  const lean: Vec3 = [(r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12];
  let prev = -1;
  const trunkLen = species === "spruce" ? [0.55, 0.75, 0.8, 0.7] : [0.5, 0.65, 0.6];
  trunkLen.forEach((len, i) => {
    branches.push({ parent: prev, at: 1, dir: norm([lean[0] + (r() - 0.5) * 0.15, 1, lean[2] + (r() - 0.5) * 0.15]), length: len, radius: 0.16 - i * 0.03, appear: i === 0 ? 0 : 0.06 + i * 0.12, depth: 0 });
    prev = branches.length - 1;
  });
  // Two seed leaves on the young stem; they fall away once real branches form.
  leaves.push({ branch: 0, at: 1, dir: [1, 0.35, 0], size: 0.16, appear: 0, vanish: 0.38, kind: "cotyledon" });
  leaves.push({ branch: 0, at: 1, dir: [-1, 0.35, 0], size: 0.16, appear: 0.01, vanish: 0.38, kind: "cotyledon" });
  // Early single leaves along the stem (stage 2).
  for (let i = 0; i < 6; i++) {
    leaves.push({ branch: Math.min(1, Math.floor(i / 3)), at: 0.35 + (i % 3) * 0.25, dir: spread([0, 1, 0], 1.1, i * 2.4 + r()), size: 0.13 + r() * 0.04, appear: 0.12 + i * 0.03, vanish: 0.6, kind: "leaf" });
  }

  const trunkIds = branches.map((_, i) => i);
  if (species === "spruce") {
    // Whorls of near-horizontal branches, shorter towards the top: a conical silhouette.
    trunkIds.forEach((tid, ti) => {
      const whorls = 3;
      for (let w = 0; w < whorls; w++) {
        const height = (ti * whorls + w) / (trunkIds.length * whorls);
        const count = 5;
        for (let k = 0; k < count; k++) {
          const len = (1.05 - height * 0.9) * (0.85 + r() * 0.3);
          const dir = norm([Math.cos((k / count) * Math.PI * 2 + w + ti), -0.15 - r() * 0.1, Math.sin((k / count) * Math.PI * 2 + w + ti)]);
          branches.push({ parent: tid, at: 0.2 + w * 0.3, dir, length: len, radius: 0.035 * (1.2 - height), appear: 0.3 + (1 - height) * 0.05 + height * 0.5, depth: 1 });
          const bid = branches.length - 1;
          for (let n = 0; n < 4; n++) leaves.push({ branch: bid, at: 0.3 + n * 0.22, dir: spread(dir, 0.3, n * 1.7), size: 0.2 - height * 0.08, appear: branches[bid].appear + 0.05 + n * 0.02, kind: "needle" });
        }
      }
    });
    leaves.push({ branch: trunkIds[trunkIds.length - 1], at: 1, dir: [0, 1, 0], size: 0.22, appear: 0.6, kind: "needle" });
    return { branches, leaves };
  }

  // Broadleaf trees: primary branches from the upper trunk, secondary and tertiary off them.
  const primaries = species === "sakura" ? 5 : 6;
  const tilt = species === "sakura" ? 1.0 : 0.75;
  for (let i = 0; i < primaries; i++) {
    const tid = trunkIds[1 + (i % (trunkIds.length - 1))];
    const dir = spread(branches[tid].dir, tilt + r() * 0.35, i * 2.399 + r() * 0.6);
    branches.push({ parent: tid, at: 0.45 + r() * 0.5, dir, length: 0.75 + r() * 0.35, radius: 0.06, appear: 0.3 + i * 0.045, depth: 1 });
    const p = branches.length - 1;
    const secondaries = 2 + Math.floor(r() * 2);
    for (let j = 0; j < secondaries; j++) {
      const d2 = spread(dir, 0.55 + r() * 0.4, j * 2.1 + r());
      branches.push({ parent: p, at: 0.45 + j * 0.25, dir: d2, length: 0.45 + r() * 0.25, radius: 0.035, appear: 0.5 + i * 0.03 + j * 0.04, depth: 2 });
      const s = branches.length - 1;
      for (let k = 0; k < 2; k++) {
        const d3 = spread(d2, 0.6 + r() * 0.3, k * 3 + r());
        branches.push({ parent: s, at: 0.6 + k * 0.3, dir: d3, length: 0.28 + r() * 0.15, radius: 0.018, appear: 0.7 + r() * 0.15, depth: 3 });
      }
    }
  }
  // Leaf clusters: on secondary and tertiary branches, density rising with growth.
  branches.forEach((b, bi) => {
    if (b.depth < 1) return;
    const n = b.depth === 1 ? 3 : b.depth === 2 ? 5 : 6;
    for (let k = 0; k < n; k++) {
      leaves.push({
        branch: bi,
        at: 0.35 + (k / n) * 0.65,
        dir: spread(b.dir, 0.9 + r() * 0.6, k * 2.4 + r() * 2),
        size: (species === "sakura" ? 0.15 : 0.19) * (0.8 + r() * 0.4),
        appear: b.appear + 0.04 + k * 0.025 + r() * 0.05,
        kind: species === "sakura" && r() < 0.55 ? "blossom" : "leaf",
      });
    }
  });
  return { branches, leaves };
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type Placed = { start: Vec3; end: Vec3; radius: number; visible: boolean; woody: number };

/** Positions every branch for growth g (pure, used by the renderer and tests). */
export function placeSkeleton(sk: Skeleton, g: number): Placed[] {
  const out: Placed[] = [];
  sk.branches.forEach((b, i) => {
    const grow = smooth(b.appear, b.appear + (b.depth === 0 ? 0.2 : 0.18), g);
    const base: Vec3 = b.parent < 0 ? [0, 0, 0] : (() => {
      const p = out[b.parent];
      return [p.start[0] + (p.end[0] - p.start[0]) * b.at, p.start[1] + (p.end[1] - p.start[1]) * b.at, p.start[2] + (p.end[2] - p.start[2]) * b.at] as Vec3;
    })();
    // Trunk length: a tiny sprout at g=0, full height at adulthood.
    const scale = b.depth === 0 ? (i === 0 ? 0.35 + 0.65 * smooth(0, 0.6, g) : 0.55 + 0.45 * smooth(0.3, 0.95, g)) : 0.6 + 0.4 * smooth(b.appear, 1, g);
    const len = b.length * grow * scale;
    const thick = b.depth === 0 ? 0.012 + (b.radius - 0.012) * smooth(0.15, 1, g) : b.radius * (0.4 + 0.6 * smooth(b.appear, 1, g));
    out.push({ start: base, end: [base[0] + b.dir[0] * len, base[1] + b.dir[1] * len, base[2] + b.dir[2] * len], radius: thick, visible: len > 0.004, woody: b.depth === 0 ? smooth(0.25, 0.55, g) : smooth(b.appear + 0.1, b.appear + 0.4, g) });
  });
  return out;
}

export function leafScale(l: Leaf, g: number) {
  const inS = smooth(l.appear, l.appear + 0.08, g);
  const outS = l.vanish ? 1 - smooth(l.vanish, l.vanish + 0.08, g) : 1;
  return inS * outS;
}
