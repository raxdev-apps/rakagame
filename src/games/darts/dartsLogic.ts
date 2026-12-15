import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const RIM = 1.1;

export type WheelId = 'roulette' | 'dart' | 'mini';
export type VenueId = 'lounge' | 'neon' | 'yacht' | 'alpine';
export type InOutMode = 'straight' | 'double' | 'master';
export type AiLevelId = 'rookie' | 'club' | 'pro' | 'champion';
export type ThrowStyle = 'sling' | 'flick';

export interface WheelBand {
  r0: number;
  r1: number;
  m: 1 | 2 | 3 | 5;
}

export interface WheelCenter {
  r: number;
  zero?: boolean;
  pts?: number;
  label?: string;
  dbl?: boolean;
}

export interface WheelDef {
  id: WheelId;
  name: string;
  scale: number;
  coMax: number;
  numR: number;
  numFs: number;
  numOnRim: boolean;
  order: number[];
  center: WheelCenter[];
  bands: WheelBand[];
  color: (i: number, num: number, m: number) => string;
}

export const PREFIX: Record<number, string> = { 1: 'S', 2: 'D', 3: 'T', 5: '5×' };
export const KIND: Record<number, 'single' | 'double' | 'triple' | 'x5'> = {
  1: 'single',
  2: 'double',
  3: 'triple',
  5: 'x5',
};

export const WHEELS: Record<WheelId, WheelDef> = {
  roulette: {
    id: 'roulette',
    name: 'Roulette',
    scale: 1,
    coMax: 110,
    numR: 0.715,
    numFs: 0.078,
    numOnRim: false,
    order: [
      0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18,
      29, 7, 28, 12, 35, 3, 26,
    ],
    center: [{ r: 0.14, zero: true }],
    bands: [
      { r0: 0.14, r1: 0.42, m: 1 },
      { r0: 0.42, r1: 0.52, m: 3 },
      { r0: 0.52, r1: 0.88, m: 1 },
      { r0: 0.88, r1: 1, m: 2 },
    ],
    color: (i, num, m) => (num === 0 ? 'g' : i % 2 ? 'r' : 'b') + (m === 1 ? '.s' : '.x'),
  },
  dart: {
    id: 'dart',
    name: 'Dartboard',
    scale: 1,
    coMax: 170,
    numR: 1.05,
    numFs: 0.068,
    numOnRim: true,
    order: [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5],
    center: [
      { r: 0.055, pts: 50, label: 'BULL', dbl: true },
      { r: 0.115, pts: 25, label: '25' },
    ],
    bands: [
      { r0: 0.115, r1: 0.55, m: 1 },
      { r0: 0.55, r1: 0.63, m: 3 },
      { r0: 0.63, r1: 0.9, m: 1 },
      { r0: 0.9, r1: 1, m: 2 },
    ],
    color: (i, _num, m) => (m === 1 ? (i % 2 ? 'w.s' : 'b.s') : i % 2 ? 'g.x' : 'r.x'),
  },
  mini: {
    id: 'mini',
    name: 'Mini 1–11',
    scale: 0.92,
    coMax: 110,
    numR: 0.76,
    numFs: 0.115,
    numOnRim: false,
    order: [1, 8, 3, 10, 5, 2, 7, 4, 9, 6, 11],
    center: [{ r: 0.16, zero: true }],
    bands: [
      { r0: 0.16, r1: 0.3, m: 1 },
      { r0: 0.3, r1: 0.37, m: 5 },
      { r0: 0.37, r1: 0.55, m: 1 },
      { r0: 0.55, r1: 0.63, m: 3 },
      { r0: 0.63, r1: 0.88, m: 1 },
      { r0: 0.88, r1: 1, m: 2 },
    ],
    color: (i, num, m) =>
      m === 5 ? (i % 2 ? 'au2' : 'au') : (num === 11 ? 'w' : i % 2 ? 'b' : 'r') + (m === 1 ? '.s' : '.x'),
  },
};

export interface VenueDef {
  id: VenueId;
  nameSl: string;
  nameEn: string;
  tagSl: string;
  tagEn: string;
  sway: number;
  hasWind: boolean;
  bgHex: number;
  fogHex: number;
  keyHex: number;
  rimHex: number;
  particleHex: number;
}

export const VENUES: Record<VenueId, VenueDef> = {
  lounge: {
    id: 'lounge',
    nameSl: 'Salon Mahagoni',
    nameEn: 'Mahogany Lounge',
    tagSl: 'Mirna roka',
    tagEn: 'Calm air',
    sway: 0.018,
    hasWind: false,
    bgHex: 0x1a110b,
    fogHex: 0x1a110b,
    keyHex: 0xffdfad,
    rimHex: 0xf59e42,
    particleHex: 0xf6d486,
  },
  neon: {
    id: 'neon',
    nameSl: 'Večerni Bulevar',
    nameEn: 'Velvet Boulevard',
    tagSl: 'Živahen utrip',
    tagEn: 'Crowd buzz',
    sway: 0.032,
    hasWind: false,
    bgHex: 0x1c1018,
    fogHex: 0x1c1018,
    keyHex: 0xffd1a8,
    rimHex: 0xf4687d,
    particleHex: 0xffb38a,
  },
  yacht: {
    id: 'yacht',
    nameSl: 'Sončna Riviera',
    nameEn: 'Riviera Sunset Deck',
    tagSl: 'Morski veter',
    tagEn: 'Sea breeze',
    sway: 0.025,
    hasWind: true,
    bgHex: 0x261614,
    fogHex: 0x261614,
    keyHex: 0xffc682,
    rimHex: 0x4cc3c7,
    particleHex: 0xffe4b8,
  },
  alpine: {
    id: 'alpine',
    nameSl: 'Alpska Koča',
    nameEn: 'Alpine Chalet',
    tagSl: 'Mrzel zrak',
    tagEn: 'Crisp mountain sway',
    sway: 0.044,
    hasWind: false,
    bgHex: 0x13171d,
    fogHex: 0x13171d,
    keyHex: 0xffe4c4,
    rimHex: 0x89c4f4,
    particleHex: 0xeef7ff,
  },
};

export interface AiLevelDef {
  id: AiLevelId;
  labelSl: string;
  labelEn: string;
  stars: number;
  sigma: number;
  timing: number;
  windComp: number;
  strat: 'single' | 'mixed' | 'triple';
}

export const AI_LEVELS: Record<AiLevelId, AiLevelDef> = {
  rookie: { id: 'rookie', labelSl: 'Začetnik', labelEn: 'Rookie', stars: 1, sigma: 0.145, timing: 0.16, windComp: 0.3, strat: 'single' },
  club: { id: 'club', labelSl: 'Klubski', labelEn: 'Club', stars: 2, sigma: 0.095, timing: 0.1, windComp: 0.65, strat: 'mixed' },
  pro: { id: 'pro', labelSl: 'Mojster', labelEn: 'Pro', stars: 3, sigma: 0.06, timing: 0.055, windComp: 0.85, strat: 'triple' },
  champion: { id: 'champion', labelSl: 'Šampion', labelEn: 'Champion', stars: 4, sigma: 0.042, timing: 0.03, windComp: 0.95, strat: 'triple' },
};

export const PCOLORS = ['#2dd496', '#f2656d', '#e8b95b', '#62b6ff'];
export const DART_FLIGHT_HEX = [0x1ec987, 0xe84b5c, 0xe8b95b, 0x4aa8ff];

export interface DartHit {
  miss?: boolean;
  zero?: boolean;
  kind: 'miss' | 'zero' | 'bull' | 'single' | 'double' | 'triple' | 'x5';
  idx?: number;
  r0?: number;
  r1?: number;
  disc?: [number, number];
  num: number;
  mult: number;
  pts: number;
  label: string;
  isDouble: boolean;
}

export function inOK(m: number, mode: InOutMode): boolean {
  return mode === 'straight' || m === 2 || (mode === 'master' && m >= 3);
}

export function outOK(m: number, mode: InOutMode): boolean {
  return mode === 'straight' || m === 2 || (mode === 'master' && m >= 3);
}

export function hasZero(wheelId: WheelId): boolean {
  const w = WHEELS[wheelId];
  return w.center.some((c) => c.zero) || w.order.includes(0);
}

/**
 * Evaluate normalized board-local hit coordinates (nx, ny) where +ny is UP (3D Y)
 * and r=1 is the outer scoring edge.
 */
export function evalLocal3D(wheelId: WheelId, nx: number, ny: number, zeroBonus: boolean): DartHit {
  const w = WHEELS[wheelId];
  const n = w.order.length;
  const seg = TAU / n;
  const d = Math.hypot(nx, ny);
  const zp = zeroBonus ? 25 : 0;

  if (d > 1) {
    return { miss: true, kind: 'miss', num: 0, mult: 0, pts: 0, label: 'MISS', isDouble: false };
  }

  let prev = 0;
  for (const c of w.center) {
    if (d < c.r) {
      if (c.zero) {
        return { zero: true, kind: 'zero', disc: [prev, c.r], num: 0, mult: 1, pts: zp, label: '0', isDouble: false };
      }
      return {
        kind: 'bull',
        disc: [prev, c.r],
        num: c.pts ?? 25,
        mult: c.dbl ? 2 : 1,
        pts: c.pts ?? 25,
        label: c.label ?? '25',
        isDouble: !!c.dbl,
      };
    }
    prev = c.r;
  }

  // Convert 3D (+Y up) to clock angle (0 at 12 o'clock, increasing clockwise)
  let th = Math.atan2(-ny, nx) + Math.PI / 2;
  th = ((th % TAU) + TAU) % TAU;
  const idx = Math.floor((th + seg / 2) / seg) % n;
  const num = w.order[idx];
  const b = w.bands.find((bd) => d >= bd.r0 && d < bd.r1) || w.bands[w.bands.length - 1];

  if (num === 0) {
    return { zero: true, kind: 'zero', idx, r0: prev, r1: 1, num: 0, mult: 1, pts: zp, label: '0', isDouble: false };
  }
  const m = b.m;
  return {
    idx,
    num,
    mult: m,
    kind: KIND[m],
    r0: b.r0,
    r1: b.r1,
    pts: num * m,
    label: PREFIX[m] + num,
    isDouble: m === 2,
  };
}

export interface ThrowOption {
  l: string;
  v: number;
  c: number;
  m: number;
  n?: number;
  cen?: WheelCenter;
}

const COST: Record<number, number> = { 1: 1, 2: 2.2, 3: 3, 5: 3.6 };

export function findCheckout(
  wheelId: WheelId,
  score: number,
  darts: number,
  outMode: InOutMode,
  zeroBonus: boolean
): ThrowOption[] | null {
  if (score <= 0) return null;
  const w = WHEELS[wheelId];
  const T: ThrowOption[] = [];
  const nums = [...new Set(w.order)].filter((x) => x > 0);
  const mults = [...new Set(w.bands.map((b) => b.m))];
  for (const n of nums) {
    for (const m of mults) {
      T.push({ l: PREFIX[m] + n, v: n * m, c: COST[m], m, n });
    }
  }
  for (const c of w.center) {
    if (c.zero) {
      if (zeroBonus) T.push({ l: '0(−25)', v: 25, c: 2.6, m: 1, cen: c });
    } else {
      T.push({ l: c.label ?? '25', v: c.pts ?? 25, c: c.dbl ? 3.5 : 2.6, m: c.dbl ? 2 : 1, cen: c });
    }
  }

  const fin = new Map<number, ThrowOption>();
  for (const t of T) {
    if (!outOK(t.m, outMode)) continue;
    const b = fin.get(t.v);
    if (!b || t.c < b.c) fin.set(t.v, t);
  }
  if (fin.has(score)) return [fin.get(score)!];

  let best: ThrowOption[] | null = null;
  let bc = Infinity;
  const strict = outMode !== 'straight';
  const okRest = (r: number) => r > 0 && !(strict && r < 2);

  if (darts >= 2) {
    for (const a of T) {
      const r = score - a.v;
      if (!okRest(r)) continue;
      const f = fin.get(r);
      if (f) {
        const c = a.c + f.c - a.v * 0.001 + (f.v < 10 ? 0.3 : 0);
        if (c < bc) {
          bc = c;
          best = [a, f];
        }
      }
    }
    if (best) return best;
  }

  if (darts >= 3) {
    for (const a of T) {
      for (const b of T) {
        if (b.v > a.v) continue;
        const r = score - a.v - b.v;
        if (!okRest(r)) continue;
        const f = fin.get(r);
        if (f) {
          const c = a.c + b.c + f.c - (a.v + b.v) * 0.001 + (f.v < 10 ? 0.3 : 0);
          if (c < bc) {
            bc = c;
            best = [a, b, f];
          }
        }
      }
    }
  }
  return best;
}

/**
 * Returns local normalized target point (nx, ny) on the board (with +ny UP) for AI throw.
 */
export function pickAiTarget3D(
  wheelId: WheelId,
  score: number,
  dartsLeft: number,
  opened: boolean,
  inMode: InOutMode,
  outMode: InOutMode,
  zeroBonus: boolean,
  aiLevel: AiLevelId
): { nx: number; ny: number } {
  const w = WHEELS[wheelId];
  const lvl = AI_LEVELS[aiLevel];
  const n = w.order.length;
  const seg = TAU / n;

  const pointFor = (num: number, mult: number): { nx: number; ny: number } => {
    const idx = w.order.indexOf(num);
    if (idx < 0) return { nx: 0, ny: 0 };
    const band = w.bands.find((b) => b.m === mult) || w.bands[0];
    const r = (band.r0 + band.r1) * 0.5;
    // Clock angle 0 at 12 o'clock -> 3D (sin(th), cos(th))
    const th = idx * seg;
    return { nx: Math.sin(th) * r, ny: Math.cos(th) * r };
  };

  if (!opened && inMode !== 'straight') {
    const high = Math.max(...w.order);
    return pointFor(high, inMode === 'master' ? 3 : 2);
  }

  if (score <= w.coMax) {
    const co = findCheckout(wheelId, score, dartsLeft, outMode, zeroBonus);
    if (co && co[0]) {
      const first = co[0];
      if (first.cen) {
        return { nx: 0, ny: first.cen.dbl ? 0 : first.cen.r * 0.72 };
      }
      if (first.n != null) {
        return pointFor(first.n, first.m);
      }
    }
  }

  const maxNum = Math.max(...w.order);
  const has5 = w.bands.some((b) => b.m === 5);
  if (lvl.strat === 'triple') {
    return pointFor(maxNum, has5 ? 5 : 3);
  }
  if (lvl.strat === 'mixed') {
    return pointFor(maxNum, Math.random() < 0.55 ? (has5 ? 5 : 3) : 1);
  }
  return pointFor(maxNum, 1);
}

/**
 * Generates a crisp 1024x1024 CanvasTexture for the 3D spinning wheel face.
 */
export function buildWheelTexture(renderer: THREE.WebGLRenderer, wheelId: WheelId): THREE.CanvasTexture {
  const w = WHEELS[wheelId];
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const R = size / (2 * RIM); // so RIM * R == size / 2 (outer circle matches CircleGeometry edge!)

  ctx.save();
  ctx.translate(cx, cy);

  const n = w.order.length;
  const seg = TAU / n;
  const innerR = w.center[w.center.length - 1].r;

  // Outer walnut wood rim
  const rimG = ctx.createRadialGradient(0, 0, R * 0.98, 0, 0, R * RIM);
  rimG.addColorStop(0, '#180f08');
  rimG.addColorStop(0.45, '#4b2d17');
  rimG.addColorStop(0.82, '#2d1a0d');
  rimG.addColorStop(1, '#140b05');
  ctx.beginPath();
  ctx.arc(0, 0, R * RIM, 0, TAU);
  ctx.fillStyle = rimG;
  ctx.fill();

  const goldLin = ctx.createLinearGradient(-R, -R, R, R);
  goldLin.addColorStop(0, '#fff2c4');
  goldLin.addColorStop(0.35, '#e2b857');
  goldLin.addColorStop(0.68, '#9a7122');
  goldLin.addColorStop(1, '#f6dc8e');

  // Rim inlay diamonds if numbers aren't on rim
  if (!w.numOnRim) {
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.rotate((k * TAU) / 8 + seg / 2);
      ctx.translate(0, -R * 1.05);
      const s = R * 0.025;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.65, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.65, 0);
      ctx.closePath();
      ctx.fillStyle = goldLin;
      ctx.fill();
      ctx.restore();
    }
  }

  // Sector gradients (warm rich luxury palette)
  const mk = (a: string, b: string) => {
    const g = ctx.createRadialGradient(0, 0, R * innerR, 0, 0, R);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };
  const COL: Record<string, CanvasGradient> = {
    'r.s': mk('#6e101c', '#b31b2f'),
    'r.x': mk('#bd1e33', '#eb384e'),
    'b.s': mk('#141112', '#262124'),
    'b.x': mk('#292428', '#423b42'),
    'g.s': mk('#0a4f34', '#149461'),
    'g.x': mk('#128f5b', '#22c47e'),
    'w.s': mk('#c9b58d', '#f5e8cb'),
    'w.x': mk('#dfd0ad', '#fff6df'),
    au: mk('#a87e22', '#fae29e'),
    au2: mk('#7d5c18', '#deb44b'),
  };

  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + i * seg - seg / 2;
    const a1 = a0 + seg;
    for (const b of w.bands) {
      ctx.beginPath();
      ctx.arc(0, 0, b.r1 * R, a0, a1);
      ctx.arc(0, 0, b.r0 * R, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = COL[w.color(i, w.order[i], b.m)] || COL['b.s'];
      ctx.fill();
    }
  }

  // Fine radial metallic wire dividers
  ctx.strokeStyle = goldLin;
  ctx.lineWidth = Math.max(2, R * 0.007);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * seg - seg / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * innerR, Math.sin(a) * R * innerR);
    ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
    ctx.stroke();
  }

  // Concentric wire rings
  const radii = [...new Set(w.bands.flatMap((b) => [b.r0, b.r1]))].filter((r) => r > innerR);
  for (const r of radii) {
    ctx.beginPath();
    ctx.arc(0, 0, R * r, 0, TAU);
    ctx.lineWidth = Math.max(2, R * (r === 1 ? 0.015 : 0.008));
    ctx.strokeStyle = goldLin;
    ctx.stroke();
  }

  // Center discs (bull / zero)
  for (let k = w.center.length - 1; k >= 0; k--) {
    const cen = w.center[k];
    const g = ctx.createRadialGradient(-R * cen.r * 0.25, -R * cen.r * 0.25, 0, 0, 0, R * cen.r);
    if (cen.zero) {
      g.addColorStop(0, '#22c47e');
      g.addColorStop(1, '#084f33');
    } else if (cen.dbl) {
      g.addColorStop(0, '#f03e52');
      g.addColorStop(1, '#7a101d');
    } else {
      g.addColorStop(0, '#1ead72');
      g.addColorStop(1, '#085234');
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * cen.r, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = goldLin;
    ctx.lineWidth = Math.max(2, R * 0.009);
    ctx.stroke();
  }

  // Center label
  const inner = w.center[0];
  if (inner.zero) {
    ctx.fillStyle = '#f5fff8';
    ctx.font = `800 ${Math.round(R * 0.13)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0', 0, 2);
  }

  // Sector numbers
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(R * w.numFs)}px "Plus Jakarta Sans", sans-serif`;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * seg;
    ctx.save();
    ctx.rotate(a + Math.PI / 2);
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = w.numOnRim
      ? '#f7dca0'
      : w.color(i, w.order[i], 1)[0] === 'w'
      ? '#261c12'
      : w.order[i] === 0
      ? '#e8fff3'
      : '#faf2e1';
    ctx.fillText(String(w.order[i]), 0, -R * w.numR);
    ctx.restore();
  }

  // x5 marker on mini wheel
  const b5 = w.bands.find((b) => b.m === 5);
  if (b5) {
    ctx.font = `800 ${Math.round(R * (b5.r1 - b5.r0) * 0.62)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(38,24,6,0.85)';
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate(-Math.PI / 2 + i * seg + Math.PI / 2);
      ctx.fillText('×5', 0, -R * ((b5.r0 + b5.r1) / 2));
      ctx.restore();
    }
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
