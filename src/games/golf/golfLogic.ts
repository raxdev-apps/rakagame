export type GolfStyle = 'club' | 'foot';

export interface RawHole {
  par: number;
  tee: [number, number];
  cup: [number, number];
  gR: number;
  fair: { pts: [number, number][]; w: number };
  sand: [number, number, number, number][];
  water: ([number, number, number, number] | [number, number, number, number, 'ring'])[];
  trees: [number, number, number][];
  slope: [number, number];
}

export interface BuiltHole {
  index: number;
  par: number;
  tee: [number, number];
  cup: [number, number];
  gR: number;
  gC: [number, number];
  fair: { pts: [number, number][]; w: number };
  sand: [number, number, number, number][];
  water: ([number, number, number, number] | [number, number, number, number, 'ring'])[];
  trees: [number, number, number][];
  slope: [number, number];
  bounds: [number, number, number, number];
  len: number;
  cs: number;
  cupR: number;
  ballR: number;
}

export interface ClubDef {
  id: string;
  nameSl: string;
  nameEn: string;
  max: number;
  ang: number;
  roll: number;
}

export interface GolfBall {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  roll: boolean;
  rollMul: number;
  still: number;
  t0: number;
}

export interface GolfPlayer {
  name: string;
  col: string;
  pos: [number, number] | null;
  strokes: number[];
  done: boolean[];
}

export interface WindState {
  x: number;
  y: number;
  s: number;
  a: number;
}

export type TerrainType = 'tee' | 'fairway' | 'rough' | 'sand' | 'green' | 'fringe' | 'water' | 'ob';

export const GOLF_PLAYER_COLS = ['#e8b95b', '#4fe0a0', '#67c3ff', '#ff7b8e'];

export const HOLES: RawHole[] = [
  { par: 4, tee: [0, 0], cup: [332, 6], gR: 17, fair: { pts: [[30, 0], [180, -8], [300, 4]], w: 22 }, sand: [[215, 30, 14, 8], [230, -34, 16, 8], [345, 22, 9, 6], [312, -14, 8, 6]], water: [], trees: [[80, 46, 9], [140, 50, 10], [200, 56, 8], [110, -44, 10], [170, -50, 9], [260, -58, 11], [270, 60, 9]], slope: [0.25, -0.15] },
  { par: 3, tee: [0, 0], cup: [158, -4], gR: 15, fair: { pts: [[20, 0], [60, 0]], w: 14 }, sand: [[172, 16, 8, 6], [176, -20, 9, 6]], water: [[112, 0, 22, 30]], trees: [[60, 40, 9], [100, -48, 10], [190, 40, 10], [60, -38, 8]], slope: [-0.3, 0.2] },
  { par: 5, tee: [0, 0], cup: [470, -130], gR: 17, fair: { pts: [[30, 0], [180, 0], [290, -20], [380, -80], [455, -122]], w: 24 }, sand: [[300, 22, 14, 9], [420, -78, 12, 7], [482, -150, 9, 6]], water: [[300, -70, 30, 22]], trees: [[120, 44, 10], [210, 46, 11], [90, -40, 9], [190, -44, 10], [360, -10, 12], [420, -40, 10], [500, -100, 10], [400, -150, 9]], slope: [0.35, 0.1] },
  { par: 4, tee: [0, 0], cup: [360, 120], gR: 16, fair: { pts: [[30, 0], [200, 0], [300, 60], [350, 112]], w: 21 }, sand: [[230, -30, 14, 8], [372, 134, 9, 6], [338, 132, 8, 6]], water: [], trees: [[250, 60, 13], [235, 85, 12], [270, 92, 11], [150, 40, 9], [120, -40, 10], [300, 20, 9], [395, 90, 10]], slope: [-0.2, -0.35] },
  { par: 3, tee: [0, 0], cup: [132, 0], gR: 13, fair: { pts: [[20, 0], [40, 0]], w: 12 }, sand: [[146, 10, 5, 4]], water: [[132, 0, 34, 30, 'ring']], trees: [[50, 40, 9], [60, -42, 10], [200, 30, 10], [190, -36, 9]], slope: [0.2, 0.3] },
  { par: 4, tee: [0, 0], cup: [312, -10], gR: 15, fair: { pts: [[30, 0], [170, 4], [300, -8]], w: 15 }, sand: [[300, 14, 9, 6], [322, -30, 9, 6], [150, 26, 10, 6]], water: [[205, 0, 9, 70]], trees: [[60, 30, 8], [100, 34, 9], [140, -30, 10], [250, 32, 9], [260, -36, 10], [80, -30, 9]], slope: [-0.4, 0] },
  { par: 5, tee: [0, 0], cup: [500, 40], gR: 17, fair: { pts: [[30, 0], [150, 50], [280, -30], [400, 10], [490, 40]], w: 22 }, sand: [[160, 84, 12, 7], [270, -64, 13, 8], [395, 46, 12, 7], [515, 62, 9, 6], [478, 16, 8, 5]], water: [], trees: [[90, -40, 10], [210, 20, 11], [230, -10, 9], [340, 50, 10], [330, -60, 11], [450, -20, 10], [60, 60, 9]], slope: [0.2, -0.3] },
  { par: 4, tee: [0, 0], cup: [350, 28], gR: 16, fair: { pts: [[30, 0], [200, 10], [340, 24]], w: 26 }, sand: [[365, 52, 9, 6], [240, 46, 12, 7]], water: [[190, -62, 190, 24]], trees: [[80, 50, 10], [150, 56, 9], [300, 70, 10], [400, 40, 10]], slope: [0, 0.4] },
  { par: 4, tee: [0, 0], cup: [392, -20], gR: 18, fair: { pts: [[30, 0], [170, -6], [290, 4], [380, -16]], w: 21 }, sand: [[380, 14, 10, 7], [408, 6, 8, 6], [250, 32, 13, 7]], water: [[360, -60, 40, 18]], trees: [[70, 40, 9], [120, -40, 10], [200, 40, 10], [190, -44, 9], [300, -40, 11], [320, 46, 10], [430, -10, 10]], slope: [-0.3, -0.25] },
];

export const CLUBS_GOLF: ClubDef[] = [
  { id: 'driver', nameSl: 'Driver', nameEn: 'Driver', max: 245, ang: 12, roll: 1 },
  { id: 'iron', nameSl: 'Iron', nameEn: 'Iron', max: 165, ang: 22, roll: 0.75 },
  { id: 'wedge', nameSl: 'Wedge', nameEn: 'Wedge', max: 95, ang: 44, roll: 0.35 },
  { id: 'putter', nameSl: 'Putter', nameEn: 'Putter', max: 32, ang: 0, roll: 1 },
];

export const CLUBS_FOOT: ClubDef[] = [
  { id: 'driver', nameSl: 'Dolgi brc', nameEn: 'Long Kick', max: 92, ang: 18, roll: 1 },
  { id: 'iron', nameSl: 'Lob', nameEn: 'Chip', max: 48, ang: 34, roll: 0.55 },
  { id: 'putter', nameSl: 'Podaja', nameEn: 'Pass', max: 22, ang: 0, roll: 1 },
];

export const ROLLF: Record<string, number> = {
  tee: 4.5,
  fairway: 4.5,
  fringe: 3.4,
  green: 1.9,
  rough: 10,
  sand: 34,
};

export const BOUNCE: Record<string, [number, number]> = {
  tee: [0.35, 0.7],
  fairway: [0.35, 0.7],
  fringe: [0.3, 0.65],
  green: [0.25, 0.6],
  rough: [0.18, 0.42],
  sand: [0, 0.05],
};

export function getClubs(style: GolfStyle): ClubDef[] {
  return style === 'foot' ? CLUBS_FOOT : CLUBS_GOLF;
}

export function buildHole(index: number, style: GolfStyle): BuiltHole {
  const foot = style === 'foot';
  const cs = foot ? 0.4 : 1;
  const h = HOLES[index];
  const P = (p: [number, number]): [number, number] => [p[0] * cs, p[1] * cs];
  const tee = P(h.tee);
  const cup = P(h.cup);
  const trees: [number, number, number][] = h.trees.map((t) => [t[0] * cs, t[1] * cs, t[2] * cs * (foot ? 1.2 : 1)]);
  const xs = [tee[0], cup[0], ...trees.map((t) => t[0])];
  const ys = [tee[1], cup[1], ...trees.map((t) => t[1])];
  const m = 70 * cs;

  return {
    index,
    par: h.par,
    tee,
    cup,
    gR: h.gR * cs * (foot ? 1.35 : 1),
    gC: cup,
    fair: { pts: h.fair.pts.map(P), w: h.fair.w * cs },
    sand: h.sand.map((b) => [b[0] * cs, b[1] * cs, b[2] * cs, b[3] * cs]),
    water: h.water.map((w) =>
      w[4] === 'ring' ? [w[0] * cs, w[1] * cs, w[2] * cs, w[3] * cs, 'ring'] : [w[0] * cs, w[1] * cs, w[2] * cs, w[3] * cs]
    ),
    trees,
    slope: [h.slope[0] * (foot ? 0.6 : 1), h.slope[1] * (foot ? 0.6 : 1)],
    bounds: [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m],
    len: Math.round(Math.hypot(cup[0] - tee[0], cup[1] - tee[1])),
    cs,
    cupR: foot ? 1.6 : 0.75,
    ballR: foot ? 0.55 : 0.3,
  };
}

function inEll(x: number, y: number, e: [number, number, number, number, ...unknown[]]): boolean {
  const dx = (x - e[0]) / e[2];
  const dy = (y - e[1]) / e[3];
  return dx * dx + dy * dy <= 1;
}

function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export function terrainOf(H: BuiltHole, x: number, y: number): TerrainType {
  const b = H.bounds;
  if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return 'ob';
  for (const w of H.water) {
    if (w[4] === 'ring') {
      const d = Math.hypot(x - w[0], y - w[1]);
      if (inEll(x, y, w) && d > H.gR + 2 * H.cs) return 'water';
    } else if (inEll(x, y, w)) {
      return 'water';
    }
  }
  for (const s of H.sand) {
    if (inEll(x, y, s)) return 'sand';
  }
  const dg = Math.hypot(x - H.gC[0], y - H.gC[1]);
  if (dg < H.gR) return 'green';
  if (dg < H.gR + 3 * H.cs) return 'fringe';
  const f = H.fair.pts;
  for (let i = 0; i < f.length - 1; i++) {
    if (distSeg(x, y, f[i][0], f[i][1], f[i + 1][0], f[i + 1][1]) < H.fair.w) return 'fairway';
  }
  if (Math.abs(x - H.tee[0]) < 9 * H.cs && Math.abs(y - H.tee[1]) < 6 * H.cs) return 'tee';
  return 'rough';
}

export function carryOf(club: ClubDef, power: number, lie: TerrainType): number {
  return club.max * power * (lie === 'rough' ? 0.85 : lie === 'sand' && club.ang > 0 ? 0.6 : 1);
}

export function suggestClub(H: BuiltHole, x: number, y: number, style: GolfStyle): number {
  const clubs = getClubs(style);
  const lie = terrainOf(H, x, y);
  const d = Math.hypot(H.cup[0] - x, H.cup[1] - y);
  if (lie === 'green' || lie === 'fringe') return clubs.length - 1;
  for (let i = clubs.length - 2; i >= 0; i--) {
    if (carryOf(clubs[i], 1, lie) >= d * 1.02) return i;
  }
  return 0;
}

export function launchBall(
  ball: GolfBall,
  H: BuiltHole,
  club: ClubDef,
  dir: number,
  power: number
): { putt: boolean } {
  const lie = terrainOf(H, ball.x, ball.y);
  const putt = club.ang === 0;
  const gauss = () => {
    let u = 0;
    while (!u) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * Math.random());
  };

  const spread =
    ((putt ? 0.45 : 1.15) * (lie === 'rough' ? 1.55 : lie === 'sand' ? 2.1 : 1) * (power > 0.96 ? 1.6 : 1) * Math.PI) /
    180;
  const a = dir + gauss() * spread;
  const pp = power * (1 + gauss() * (putt ? 0.018 : 0.03));

  if (putt) {
    const d = club.max * pp;
    const v = Math.sqrt(2 * ROLLF.green * d);
    ball.vx = Math.cos(a) * v;
    ball.vy = Math.sin(a) * v;
    ball.z = 0;
    ball.vz = 0;
    ball.roll = true;
    ball.rollMul = 1;
  } else {
    const D = carryOf(club, pp, lie);
    const ang = (club.ang * Math.PI) / 180;
    const g = 9.8;
    const v = Math.sqrt((Math.max(1, D) * g) / Math.sin(2 * ang));
    ball.vx = Math.cos(a) * v * Math.cos(ang);
    ball.vy = Math.sin(a) * v * Math.cos(ang);
    ball.vz = v * Math.sin(ang);
    ball.z = 0.02;
    ball.roll = false;
    ball.rollMul = club.roll;
  }
  ball.still = 0;
  ball.t0 = performance.now();
  return { putt };
}

export interface GolfStepOutcome {
  event: 'none' | 'land' | 'tree' | 'water' | 'ob' | 'holed' | 'stopped';
  speed?: number;
  direct?: boolean;
  treePos?: [number, number];
}

export function stepGolfBall(
  ball: GolfBall,
  H: BuiltHole,
  wind: WindState,
  style: GolfStyle,
  dt: number
): GolfStepOutcome {
  const g = 9.8;
  const foot = style === 'foot';

  const checkTrees = (): [number, number] | null => {
    for (const t of H.trees) {
      const d = Math.hypot(ball.x - t[0], ball.y - t[1]);
      if (d < t[2] * 0.8 && ball.z < 14 * H.cs) {
        const nx = (ball.x - t[0]) / (d || 1);
        const ny = (ball.y - t[1]) / (d || 1);
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx = (ball.vx - 2 * dot * nx) * 0.3;
          ball.vy = (ball.vy - 2 * dot * ny) * 0.3;
          ball.vz = Math.min(ball.vz, 0) * 0.3;
          ball.x = t[0] + nx * t[2] * 0.82;
          ball.y = t[1] + ny * t[2] * 0.82;
          return [t[0], t[1]];
        }
      }
    }
    return null;
  };

  if (!ball.roll) {
    if (ball.z > 0.5) {
      ball.vx += wind.x * 0.36 * dt;
      ball.vy += wind.y * 0.36 * dt;
    }
    ball.vz -= g * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    const hitTree = checkTrees();
    if (hitTree) return { event: 'tree', treePos: hitTree };

    if (ball.z <= 0) {
      ball.z = 0;
      const lie = terrainOf(H, ball.x, ball.y);
      const sp = Math.hypot(ball.vx, ball.vy);
      if (lie === 'water' || lie === 'ob') return { event: lie };
      if (Math.hypot(ball.x - H.cup[0], ball.y - H.cup[1]) < H.cupR && sp < 14) {
        return { event: 'holed', direct: true };
      }
      const impactV = -ball.vz;
      const [bz, bv] = BOUNCE[lie] || [0.2, 0.5];
      ball.vz = -ball.vz * bz;
      ball.vx *= bv * (0.6 + 0.4 * ball.rollMul);
      ball.vy *= bv * (0.6 + 0.4 * ball.rollMul);
      if (ball.vz < 1.4) {
        ball.vz = 0;
        ball.roll = true;
      }
      return { event: 'land', speed: impactV };
    }
  } else {
    const lie = terrainOf(H, ball.x, ball.y);
    if (lie === 'water' || lie === 'ob') return { event: lie };

    const sp = Math.hypot(ball.vx, ball.vy);
    if (lie === 'green' || lie === 'fringe') {
      ball.vx += H.slope[0] * dt;
      ball.vy += H.slope[1] * dt;
    }
    const ns = Math.max(0, sp - (ROLLF[lie] || 5) * dt);
    if (sp > 0.001) {
      ball.vx *= ns / sp;
      ball.vy *= ns / sp;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    const hitTree = checkTrees();
    if (hitTree) return { event: 'tree', treePos: hitTree };

    const dc = Math.hypot(ball.x - H.cup[0], ball.y - H.cup[1]);
    if (dc < H.cupR) {
      if (ns < (foot ? 5.5 : 3.4)) return { event: 'holed', direct: false };
      const nx = (ball.x - H.cup[0]) / (dc || 1);
      const ny = (ball.y - H.cup[1]) / (dc || 1);
      ball.vx = (ball.vx + nx * ns * 0.25) * 0.7;
      ball.vy = (ball.vy + ny * ns * 0.25) * 0.7;
    }

    const slopeOn = lie === 'green' || lie === 'fringe' ? Math.hypot(H.slope[0], H.slope[1]) : 0;
    if (ns < 0.14 && slopeOn < (ROLLF[lie] || 5) * 0.5) {
      ball.vx = 0;
      ball.vy = 0;
      ball.still += dt;
      if (ball.still > 0.25) return { event: 'stopped' };
    } else {
      ball.still = 0;
    }
  }

  if (performance.now() - ball.t0 > 22000) return { event: 'stopped' };
  return { event: 'none' };
}

export function scoreCallout(strokes: number, par: number, lang: 'sl' | 'en'): string {
  if (strokes === 1) return lang === 'sl' ? 'ZADETEK V ENEM!' : 'HOLE IN ONE!';
  const d = strokes - par;
  if (d <= -3) return 'ALBATROSS';
  if (d === -2) return 'EAGLE';
  if (d === -1) return 'BIRDIE';
  if (d === 0) return 'PAR';
  if (d === 1) return 'BOGEY';
  if (d === 2) return lang === 'sl' ? 'DVOJNI BOGEY' : 'DOUBLE BOGEY';
  return `+${d}`;
}
