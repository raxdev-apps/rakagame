// Full legal chess engine + iterative deepening Negamax / Quiescence AI
export interface ChessState {
  b: string[];
  t: 'w' | 'b';
  cr: number;
  ep: number;
  hm: number;
  fm: number;
}

export interface ChessMove {
  f: number;
  t: number;
  p: string;
  cap?: string | null;
  promo?: string;
  ep?: boolean;
  dbl?: boolean;
  castle?: number;
}

export const isW = (p: string): boolean => p !== '.' && p === p.toUpperCase();
export const GLYPH: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
export const ROOKHOP: Record<number, [number, number]> = {
  6: [7, 5],
  2: [0, 3],
  62: [63, 61],
  58: [56, 59],
};

const DN = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const DK = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];
const DB = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const DR = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const PST: Record<string, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, -20, -20, 10, 10, 5, 5, -5, -10, 0, 0, -10, -5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5,
    5, 10, 25, 25, 10, 5, 5, 10, 10, 20, 30, 30, 20, 10, 10, 50, 50, 50, 50, 50, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 5, 5, 0, -20, -40, -30, 5, 10, 15, 15, 10, 5, -30, -30, 0, 15,
    20, 20, 15, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 10, 15, 15, 10, 0, -30, -40, -20, 0, 0, 0, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 5, 0, 0, 0, 0, 5, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 0, 10,
    10, 10, 10, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20,
    -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 5, 5, 0, 0, 0, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0,
    0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 5, 10, 10, 10, 10, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 5, 0, 0, 0, 0, -10, -10, 5, 5, 5, 5, 5, 0, -10, 0, 0, 5, 5, 5, 5, 0,
    -5, -5, 0, 5, 5, 5, 5, 0, -5, -10, 0, 5, 5, 5, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10,
    -10, -20,
  ],
  k: [
    20, 30, 10, 0, 0, 10, 30, 20, 20, 20, 0, 0, 0, 0, 20, 20, -10, -20, -20, -20, -20, -20, -20, -10, -20, -30, -30,
    -40, -40, -30, -30, -20, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40,
    -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  ],
};

export function initialChess(): ChessState {
  const b = Array<string>(64).fill('.');
  'RNBQKBNR'.split('').forEach((p, i) => {
    b[i] = p;
    b[56 + i] = p.toLowerCase();
    b[8 + i] = 'P';
    b[48 + i] = 'p';
  });
  return { b, t: 'w', cr: 15, ep: -1, hm: 0, fm: 1 };
}

export function attacked(b: string[], sq: number, byW: boolean): boolean {
  const r = sq >> 3;
  const c = sq & 7;
  const pr = byW ? r - 1 : r + 1;
  const P = byW ? 'P' : 'p';
  if (pr >= 0 && pr < 8) {
    for (const dc of [-1, 1]) {
      const c2 = c + dc;
      if (c2 >= 0 && c2 < 8 && b[pr * 8 + c2] === P) return true;
    }
  }
  const Nn = byW ? 'N' : 'n';
  const Kk = byW ? 'K' : 'k';
  for (const [dr, dc] of DN) {
    const r2 = r + dr;
    const c2 = c + dc;
    if (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && b[r2 * 8 + c2] === Nn) return true;
  }
  for (const [dr, dc] of DK) {
    const r2 = r + dr;
    const c2 = c + dc;
    if (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && b[r2 * 8 + c2] === Kk) return true;
  }
  const Bb = byW ? 'B' : 'b';
  const Rr = byW ? 'R' : 'r';
  const Qq = byW ? 'Q' : 'q';
  for (const [dr, dc] of DB) {
    let r2 = r + dr;
    let c2 = c + dc;
    while (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8) {
      const q = b[r2 * 8 + c2];
      if (q !== '.') {
        if (q === Bb || q === Qq) return true;
        break;
      }
      r2 += dr;
      c2 += dc;
    }
  }
  for (const [dr, dc] of DR) {
    let r2 = r + dr;
    let c2 = c + dc;
    while (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8) {
      const q = b[r2 * 8 + c2];
      if (q !== '.') {
        if (q === Rr || q === Qq) return true;
        break;
      }
      r2 += dr;
      c2 += dc;
    }
  }
  return false;
}

function addP(ms: ChessMove[], f: number, t: number, p: string, cap: string | null, w: boolean): void {
  const r = t >> 3;
  if (r === 7 || r === 0) {
    for (const pr of ['q', 'r', 'b', 'n']) ms.push({ f, t, p, cap, promo: w ? pr.toUpperCase() : pr });
  } else {
    ms.push({ f, t, p, cap });
  }
}

export function genMoves(s: ChessState): ChessMove[] {
  const ms: ChessMove[] = [];
  const b = s.b;
  const w = s.t === 'w';
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === '.' || isW(p) !== w) continue;
    const r = sq >> 3;
    const c = sq & 7;
    const t = p.toLowerCase();
    if (t === 'p') {
      const dir = w ? 1 : -1;
      const r1 = r + dir;
      if (r1 >= 0 && r1 < 8) {
        const to = r1 * 8 + c;
        if (b[to] === '.') {
          addP(ms, sq, to, p, null, w);
          if (r === (w ? 1 : 6) && b[(r + 2 * dir) * 8 + c] === '.') {
            ms.push({ f: sq, t: (r + 2 * dir) * 8 + c, p, dbl: true });
          }
        }
        for (const dc of [-1, 1]) {
          const c2 = c + dc;
          if (c2 < 0 || c2 > 7) continue;
          const to2 = r1 * 8 + c2;
          const q = b[to2];
          if (q !== '.' && isW(q) !== w) addP(ms, sq, to2, p, q, w);
          else if (to2 === s.ep) ms.push({ f: sq, t: to2, p, cap: w ? 'p' : 'P', ep: true });
        }
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? DN : DK) {
        const r2 = r + dr;
        const c2 = c + dc;
        if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
        const to = r2 * 8 + c2;
        const q = b[to];
        if (q === '.' || isW(q) !== w) ms.push({ f: sq, t: to, p, cap: q === '.' ? null : q });
      }
      if (t === 'k') {
        if (w && sq === 4) {
          if (
            s.cr & 1 &&
            b[7] === 'R' &&
            b[5] === '.' &&
            b[6] === '.' &&
            !attacked(b, 4, false) &&
            !attacked(b, 5, false) &&
            !attacked(b, 6, false)
          )
            ms.push({ f: 4, t: 6, p, castle: 1 });
          if (
            s.cr & 2 &&
            b[0] === 'R' &&
            b[3] === '.' &&
            b[2] === '.' &&
            b[1] === '.' &&
            !attacked(b, 4, false) &&
            !attacked(b, 3, false) &&
            !attacked(b, 2, false)
          )
            ms.push({ f: 4, t: 2, p, castle: 1 });
        } else if (!w && sq === 60) {
          if (
            s.cr & 4 &&
            b[63] === 'r' &&
            b[61] === '.' &&
            b[62] === '.' &&
            !attacked(b, 60, true) &&
            !attacked(b, 61, true) &&
            !attacked(b, 62, true)
          )
            ms.push({ f: 60, t: 62, p, castle: 1 });
          if (
            s.cr & 8 &&
            b[56] === 'r' &&
            b[59] === '.' &&
            b[58] === '.' &&
            b[57] === '.' &&
            !attacked(b, 60, true) &&
            !attacked(b, 59, true) &&
            !attacked(b, 58, true)
          )
            ms.push({ f: 60, t: 58, p, castle: 1 });
        }
      }
    } else {
      const dirs = t === 'b' ? DB : t === 'r' ? DR : DK;
      for (const [dr, dc] of dirs) {
        let r2 = r + dr;
        let c2 = c + dc;
        while (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8) {
          const to = r2 * 8 + c2;
          const q = b[to];
          if (q === '.') ms.push({ f: sq, t: to, p });
          else {
            if (isW(q) !== w) ms.push({ f: sq, t: to, p, cap: q });
            break;
          }
          r2 += dr;
          c2 += dc;
        }
      }
    }
  }
  return ms;
}

export function applyMove(s: ChessState, m: ChessMove): ChessState {
  const b = s.b.slice();
  const w = s.t === 'w';
  let cr = s.cr;
  let ep = -1;
  b[m.t] = m.promo || m.p;
  b[m.f] = '.';
  if (m.ep) b[m.t + (w ? -8 : 8)] = '.';
  if (m.castle) {
    const [rf, rt] = ROOKHOP[m.t];
    b[rt] = b[rf];
    b[rf] = '.';
  }
  if (m.dbl) ep = (m.f + m.t) / 2;
  if (m.p === 'K') cr &= ~3;
  if (m.p === 'k') cr &= ~12;
  if (m.f === 0 || m.t === 0) cr &= ~2;
  if (m.f === 7 || m.t === 7) cr &= ~1;
  if (m.f === 56 || m.t === 56) cr &= ~8;
  if (m.f === 63 || m.t === 63) cr &= ~4;
  return {
    b,
    t: w ? 'b' : 'w',
    cr,
    ep,
    hm: m.p === 'p' || m.p === 'P' || m.cap ? 0 : s.hm + 1,
    fm: s.fm + (w ? 0 : 1),
  };
}

export const kingSq = (b: string[], w: boolean): number => b.indexOf(w ? 'K' : 'k');
export const inCheck = (s: ChessState): boolean => attacked(s.b, kingSq(s.b, s.t === 'w'), s.t !== 'w');

export function legalMoves(s: ChessState): ChessMove[] {
  const w = s.t === 'w';
  return genMoves(s).filter((m) => {
    const n = applyMove(s, m);
    return !attacked(n.b, kingSq(n.b, w), !w);
  });
}

function evaluate(s: ChessState): number {
  let sc = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.b[i];
    if (p === '.') continue;
    const t = p.toLowerCase();
    if (isW(p)) sc += VAL[t] + PST[t][i];
    else sc -= VAL[t] + PST[t][(7 - (i >> 3)) * 8 + (i & 7)];
  }
  return s.t === 'w' ? sc : -sc;
}

const mscore = (m: ChessMove): number =>
  (m.cap ? 10 * VAL[m.cap.toLowerCase()] - VAL[m.p.toLowerCase()] + 1000 : 0) + (m.promo ? 800 : 0);
const orderMoves = (ms: ChessMove[]): ChessMove[] => ms.sort((a, b) => mscore(b) - mscore(a));

let deadline = Infinity;
let nodes = 0;
const TIMEUP = { t: 1 };
const tick = () => {
  if ((++nodes & 511) === 0 && performance.now() > deadline) throw TIMEUP;
};

function quiesce(s: ChessState, a: number, b: number, qd: number): number {
  tick();
  const st = evaluate(s);
  if (st >= b) return st;
  if (st > a) a = st;
  if (qd >= 4) return st;
  const w = s.t === 'w';
  for (const m of orderMoves(genMoves(s).filter((x) => x.cap || x.promo))) {
    const n = applyMove(s, m);
    if (attacked(n.b, kingSq(n.b, w), !w)) continue;
    const v = -quiesce(n, -b, -a, qd + 1);
    if (v >= b) return v;
    if (v > a) a = v;
  }
  return a;
}

function negamax(s: ChessState, d: number, a: number, b: number, ply: number): number {
  tick();
  if (d === 0) return quiesce(s, a, b, 0);
  const w = s.t === 'w';
  let best = -Infinity;
  let cnt = 0;
  for (const m of orderMoves(genMoves(s))) {
    const n = applyMove(s, m);
    if (attacked(n.b, kingSq(n.b, w), !w)) continue;
    cnt++;
    const v = -negamax(n, d - 1, -b, -a, ply + 1);
    if (v > best) best = v;
    if (v > a) a = v;
    if (a >= b) break;
  }
  if (!cnt) return inCheck(s) ? -100000 + ply : 0;
  return best;
}

export function aiChooseMove(s: ChessState, lvl: number, budget?: number): ChessMove | null {
  const maxD = lvl === 3 ? 4 : lvl;
  const noise = [0, 120, 30, 0][lvl] ?? 30;
  let ms = orderMoves(legalMoves(s));
  if (!ms.length) return null;
  let best = ms[0];
  deadline = performance.now() + (budget || [0, 450, 850, 1300][lvl] || 850);
  try {
    for (let d = 1; d <= maxD; d++) {
      let bv = -Infinity;
      let bm: ChessMove | null = null;
      const scored: [number, ChessMove][] = [];
      for (const m of ms) {
        const v = -negamax(applyMove(s, m), d - 1, -Infinity, noise ? Infinity : -bv, 1) + Math.random() * noise;
        scored.push([v, m]);
        if (v > bv) {
          bv = v;
          bm = m;
        }
      }
      if (bm) best = bm;
      ms = scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    }
  } catch (e) {
    if (e !== TIMEUP) throw e;
  }
  deadline = Infinity;
  return best;
}

export function insufficientMaterial(b: string[]): boolean {
  const ps = b.filter((p) => p !== '.' && p.toLowerCase() !== 'k');
  return ps.length === 0 || (ps.length === 1 && 'nNbB'.includes(ps[0]));
}

export const posKey = (s: ChessState): string => s.b.join('') + s.t + s.cr + s.ep;
