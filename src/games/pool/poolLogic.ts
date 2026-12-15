export type PoolStyle = 'cue' | 'foot';
export type BallGroup = 'solid' | 'stripe' | null;

export const TABLE_L = 254;
export const TABLE_W = 127;

export interface PoolBall {
  n: number; // 0 = cue, 1-7 = solid, 8 = eight, 9-15 = stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  in: boolean;
  sink: number;
  px: number;
  py: number;
}

export interface PoolPlayer {
  name: string;
  ai: boolean;
  group: BallGroup;
}

export interface PoolParams {
  br: number;
  pr: number;
  fric: number;
  maxV: number;
  pockets: [number, number][];
}

export interface ShotInfo {
  first: number | null;
  potted: number[];
  power: number;
}

export interface StepEvents {
  clacks: number[];
  cushions: number[];
  potted: number[];
}

export function getPoolParams(style: PoolStyle): PoolParams {
  const foot = style === 'foot';
  const br = foot ? 4.15 : 3.05;
  const pr = foot ? 7.6 : 6.1;
  return {
    br,
    pr,
    fric: foot ? 44 : 33,
    maxV: foot ? 310 : 395,
    pockets: [
      [1.2, 1.2],
      [TABLE_L / 2, -1.6],
      [TABLE_L - 1.2, 1.2],
      [1.2, TABLE_W - 1.2],
      [TABLE_L / 2, TABLE_W + 1.6],
      [TABLE_L - 1.2, TABLE_W - 1.2],
    ],
  };
}

export function typeOfBall(n: number): 'cue' | 'eight' | 'solid' | 'stripe' {
  if (n === 0) return 'cue';
  if (n === 8) return 'eight';
  return n < 8 ? 'solid' : 'stripe';
}

export function createRack(style: PoolStyle): PoolBall[] {
  const { br } = getPoolParams(style);
  const balls: PoolBall[] = [
    { n: 0, x: TABLE_L * 0.25, y: TABLE_W / 2, vx: 0, vy: 0, in: false, sink: 0, px: 0, py: 0 },
  ];

  // Standard 8-ball triangle: 8 in center (index 4), solid & stripe on opposite back corners
  const solids = [1, 2, 3, 4, 5, 6, 7];
  const stripes = [9, 10, 11, 12, 13, 14, 15];
  const order = [
    solids[0],
    stripes[0],
    solids[1],
    stripes[1],
    8,
    solids[2],
    solids[3],
    stripes[2],
    solids[4],
    stripes[3],
    stripes[4],
    solids[5],
    stripes[5],
    solids[6],
    stripes[6],
  ];

  const sp = br * 2.04;
  const rx = TABLE_L * 0.72;
  const ry = TABLE_W / 2;
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = rx + row * sp * 0.866;
      const y = ry + (col - row / 2) * sp;
      balls.push({
        n: order[k++],
        x,
        y,
        vx: 0,
        vy: 0,
        in: false,
        sink: 0,
        px: 0,
        py: 0,
      });
    }
  }
  return balls;
}

export function remainingInGroup(balls: PoolBall[], g: BallGroup): number {
  if (!g) return 7;
  return balls.filter((b) => !b.in && typeOfBall(b.n) === g).length;
}

export function placeBallFree(balls: PoolBall[], b: PoolBall, br: number): void {
  for (let k = 0; k < 200; k++) {
    const overlap = balls.some((o) => o !== b && !o.in && Math.hypot(o.x - b.x, o.y - b.y) < br * 2.08);
    if (!overlap) return;
    b.x = Math.max(br, Math.min(TABLE_L - br, b.x + (Math.random() - 0.5) * br * 2.5));
    b.y = Math.max(br, Math.min(TABLE_W - br, b.y + (Math.random() - 0.5) * br * 2.5));
  }
}

export function isAnyMoving(balls: PoolBall[]): boolean {
  return balls.some((b) => !b.in && (Math.abs(b.vx) > 0.1 || Math.abs(b.vy) > 0.1));
}

export function stepPoolPhysics(
  balls: PoolBall[],
  params: PoolParams,
  dt: number,
  shotInfo: ShotInfo | null
): StepEvents {
  const { br, pr, fric, pockets } = params;
  const ev: StepEvents = { clacks: [], cushions: [], potted: [] };

  const pocketBall = (b: PoolBall, px: number, py: number) => {
    b.in = true;
    b.sink = 0;
    b.px = px;
    b.py = py;
    b.vx = 0;
    b.vy = 0;
    ev.potted.push(b.n);
    if (shotInfo) shotInfo.potted.push(b.n);
  };

  for (const b of balls) {
    if (b.in) {
      if (b.sink < 1) b.sink = Math.min(1, b.sink + dt * 3.2);
      continue;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp - fric * dt);
      if (ns < 1.3) {
        b.vx = 0;
        b.vy = 0;
      } else {
        b.vx *= ns / sp;
        b.vy *= ns / sp;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }

    let near = false;
    for (const [px, py] of pockets) {
      const d = Math.hypot(b.x - px, b.y - py);
      if (d < pr) {
        pocketBall(b, px, py);
        near = true;
        break;
      }
      if (d < pr * 1.85) near = true;
    }
    if (b.in) continue;

    if (!near) {
      if (b.x < br) {
        b.x = br;
        if (b.vx < 0) {
          ev.cushions.push(-b.vx);
          b.vx = -b.vx * 0.78;
          b.vy *= 0.95;
        }
      }
      if (b.x > TABLE_L - br) {
        b.x = TABLE_L - br;
        if (b.vx > 0) {
          ev.cushions.push(b.vx);
          b.vx = -b.vx * 0.78;
          b.vy *= 0.95;
        }
      }
      if (b.y < br) {
        b.y = br;
        if (b.vy < 0) {
          ev.cushions.push(-b.vy);
          b.vy = -b.vy * 0.78;
          b.vx *= 0.95;
        }
      }
      if (b.y > TABLE_W - br) {
        b.y = TABLE_W - br;
        if (b.vy > 0) {
          ev.cushions.push(b.vy);
          b.vy = -b.vy * 0.78;
          b.vx *= 0.95;
        }
      }
    } else if (b.x < -pr || b.x > TABLE_L + pr || b.y < -pr || b.y > TABLE_W + pr) {
      let best = pockets[0];
      let bd = 1e9;
      for (const p of pockets) {
        const d = Math.hypot(b.x - p[0], b.y - p[1]);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      pocketBall(b, best[0], best[1]);
    }
  }

  // Elastic ball-ball collisions
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.in) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.in) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = br * 2;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const ov = (min - d) / 2;
        a.x -= nx * ov;
        a.y -= ny * ov;
        b.x += nx * ov;
        b.y += ny * ov;
        const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rv > 0) {
          const imp = (rv * 1.95) / 2;
          a.vx -= imp * nx;
          a.vy -= imp * ny;
          b.vx += imp * nx;
          b.vy += imp * ny;
          ev.clacks.push(rv);
          if (shotInfo && shotInfo.first == null) {
            if (a.n === 0) shotInfo.first = b.n;
            else if (b.n === 0) shotInfo.first = a.n;
          }
        }
      }
    }
  }

  return ev;
}

export interface SettleResult {
  nextTurn: number;
  ballInHand: boolean;
  foul: boolean;
  messageSl?: string;
  messageEn?: string;
  winner?: number;
  winReasonSl?: string;
  winReasonEn?: string;
}

export function settlePoolShot(
  balls: PoolBall[],
  players: PoolPlayer[],
  turn: number,
  isBreak: boolean,
  shotInfo: ShotInfo,
  br: number
): SettleResult {
  const P = players[turn];
  const O = players[1 - turn];
  const potted = shotInfo.potted;
  const cuePot = potted.includes(0);
  const eightPot = potted.includes(8);

  let foul = false;
  let whySl = '';
  let whyEn = '';

  if (cuePot) {
    foul = true;
    whySl = 'PREKRŠEK · BELA KROGLA V LUKNJI';
    whyEn = 'SCRATCH · CUE BALL POTTED';
  } else if (shotInfo.first == null) {
    foul = true;
    whySl = 'PREKRŠEK · NOBENA KROGLA NI ZADETA';
    whyEn = 'FOUL · NO BALL HIT';
  } else if (P.group) {
    const ft = typeOfBall(shotInfo.first);
    const clearedBefore = remainingInGroup(balls, P.group) + potted.filter((n) => typeOfBall(n) === P.group).length === 0;
    if (ft !== P.group && !(clearedBefore && ft === 'eight')) {
      foul = true;
      whySl = 'PREKRŠEK · NAPAČNA PRVA KROGLA';
      whyEn = 'FOUL · WRONG BALL FIRST';
    }
  } else if (typeOfBall(shotInfo.first) === 'eight' && !isBreak) {
    foul = true;
    whySl = 'PREKRŠEK · ZADETA 8-KA';
    whyEn = 'FOUL · HIT THE 8 FIRST';
  }

  if (eightPot) {
    const clearedBefore =
      !!P.group && remainingInGroup(balls, P.group) === 0 && !potted.some((n) => typeOfBall(n) === P.group);
    const wins = !isBreak && clearedBefore && !foul;
    if (isBreak && !cuePot) {
      // Respot 8-ball on the break
      const b8 = balls.find((x) => x.n === 8);
      if (b8) {
        b8.in = false;
        b8.sink = 0;
        b8.x = TABLE_L * 0.72;
        b8.y = TABLE_W / 2;
        placeBallFree(balls, b8, br);
      }
      return {
        nextTurn: turn,
        ballInHand: false,
        foul: false,
        messageSl: '8-KA NA OTVORITVI · PONOVNO POSTAVLJENA',
        messageEn: '8-BALL ON BREAK · RE-SPOTTED',
      };
    }
    return {
      nextTurn: wins ? turn : 1 - turn,
      ballInHand: false,
      foul,
      winner: wins ? turn : 1 - turn,
      winReasonSl: wins ? `${P.name} potopi črno 8-ko!` : `${P.name} prehitro potopi 8-ko.`,
      winReasonEn: wins ? `${P.name} sinks the 8-ball!` : `${P.name} potted the 8-ball too early.`,
    };
  }

  let assignSl: string | undefined;
  let assignEn: string | undefined;
  const nonCue = potted.filter((n) => n !== 0 && n !== 8);
  if (!P.group && !foul && nonCue.length > 0 && !isBreak) {
    const g = typeOfBall(nonCue[0]) as 'solid' | 'stripe';
    P.group = g;
    O.group = g === 'solid' ? 'stripe' : 'solid';
    assignSl = `${P.name.toUpperCase()} IGRA ${g === 'solid' ? 'POLNE (1–7)' : 'ČRTATE (9–15)'}`;
    assignEn = `${P.name.toUpperCase()} IS ${g === 'solid' ? 'SOLIDS (1–7)' : 'STRIPES (9–15)'}`;
  }

  const ownPot = P.group ? potted.some((n) => typeOfBall(n) === P.group) : nonCue.length > 0;

  if (cuePot) {
    const cb = balls[0];
    cb.in = false;
    cb.sink = 0;
    cb.x = TABLE_L * 0.25;
    cb.y = TABLE_W / 2;
    placeBallFree(balls, cb, br);
  }

  if (foul) {
    return {
      nextTurn: 1 - turn,
      ballInHand: true,
      foul: true,
      messageSl: `${whySl} · KROGLA V ROKI`,
      messageEn: `${whyEn} · BALL IN HAND`,
    };
  }

  return {
    nextTurn: ownPot ? turn : 1 - turn,
    ballInHand: false,
    foul: false,
    messageSl: assignSl,
    messageEn: assignEn,
  };
}

export function rayCastAim(balls: PoolBall[], aim: number, br: number): { t: number; ball: PoolBall | null } {
  const cb = balls[0];
  const dx = Math.cos(aim);
  const dy = Math.sin(aim);
  let tmin = 1e9;
  let hit: PoolBall | null = null;

  for (const b of balls) {
    if (b.in || b.n === 0) continue;
    const fx = b.x - cb.x;
    const fy = b.y - cb.y;
    const tc = fx * dx + fy * dy;
    if (tc < 0) continue;
    const d2 = fx * fx + fy * fy - tc * tc;
    const rr2 = 4 * br * br;
    if (d2 > rr2) continue;
    const t = tc - Math.sqrt(rr2 - d2);
    if (t < tmin) {
      tmin = t;
      hit = b;
    }
  }

  const twx = dx > 0 ? (TABLE_L - br - cb.x) / dx : dx < 0 ? (br - cb.x) / dx : 1e9;
  const twy = dy > 0 ? (TABLE_W - br - cb.y) / dy : dy < 0 ? (br - cb.y) / dy : 1e9;
  const tw = Math.min(twx, twy);
  if (tw < tmin) return { t: Math.max(0, tw), ball: null };
  return { t: Math.max(0, tmin), ball: hit };
}

function segClear(
  balls: PoolBall[],
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ignore: PoolBall[],
  rad: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  for (const o of balls) {
    if (o.in || ignore.includes(o)) continue;
    const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / l2));
    if (Math.hypot(ax + dx * t - o.x, ay + dy * t - o.y) < rad) return false;
  }
  return true;
}

export function findBestAiShot(
  balls: PoolBall[],
  group: BallGroup,
  params: PoolParams,
  cx: number,
  cy: number
): { score: number; angle: number; pw: number } {
  const { br, pockets } = params;
  const cb = balls[0];
  const cleared = group ? remainingInGroup(balls, group) === 0 : false;
  const own = balls.filter(
    (b) => !b.in && b.n !== 0 && (group ? typeOfBall(b.n) === group || (cleared && b.n === 8) : b.n !== 8)
  );

  let best: { score: number; angle: number; pw: number } | null = null;
  for (const t of own) {
    for (const [px, py] of pockets) {
      const tx = Math.max(2, Math.min(TABLE_L - 2, px));
      const ty = Math.max(2, Math.min(TABLE_W - 2, py));
      const ux = tx - t.x;
      const uy = ty - t.y;
      const ud = Math.hypot(ux, uy);
      if (ud < 1) continue;
      const gx = t.x - (ux / ud) * br * 2;
      const gy = t.y - (uy / ud) * br * 2;
      const ax = gx - cx;
      const ay = gy - cy;
      const ad = Math.hypot(ax, ay);
      if (ad < 1) continue;
      const cut = Math.acos(Math.max(-1, Math.min(1, (ax * ux + ay * uy) / (ad * ud))));
      if (cut > 1.28) continue;
      if (!segClear(balls, cx, cy, gx, gy, [cb, t], br * 1.95)) continue;
      if (!segClear(balls, t.x, t.y, tx, ty, [t, cb], br * 1.95)) continue;
      const score = Math.cos(cut) * 3 - ad / TABLE_L - (ud / TABLE_L) * 1.2;
      const pw = Math.max(0.24, Math.min(0.92, 0.24 + (ad + ud * 1.6) / (TABLE_L * 1.4) / Math.max(0.35, Math.cos(cut))));
      if (!best || score > best.score) {
        best = { score, angle: Math.atan2(ay, ax), pw };
      }
    }
  }

  if (!best && own.length > 0) {
    const nearest = own.slice().sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
    return { score: -9, angle: Math.atan2(nearest.y - cy, nearest.x - cx), pw: 0.55 };
  }
  return best || { score: -10, angle: 0, pw: 0.6 };
}

export function aimAtNearestTarget(balls: PoolBall[], group: BallGroup): number {
  const cb = balls[0];
  const cleared = group ? remainingInGroup(balls, group) === 0 : false;
  const targets = balls.filter(
    (b) => !b.in && b.n !== 0 && (group ? typeOfBall(b.n) === group || (cleared && b.n === 8) : b.n !== 8)
  );
  if (!targets.length) return 0;
  targets.sort((a, b) => Math.hypot(a.x - cb.x, a.y - cb.y) - Math.hypot(b.x - cb.x, b.y - cb.y));
  return Math.atan2(targets[0].y - cb.y, targets[0].x - cb.x);
}
