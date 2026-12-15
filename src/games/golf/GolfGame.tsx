import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, ClipboardList, Settings, Trophy, Volume2, VolumeX, Wind } from 'lucide-react';
import { COPY, Lang } from '../../engine/i18n';
import { Progress } from '../../engine/progression';
import { Snd } from '../../engine/sound';
import {
  buildHole,
  BuiltHole,
  carryOf,
  getClubs,
  GOLF_PLAYER_COLS,
  GolfBall,
  GolfPlayer,
  GolfStyle,
  HOLES,
  launchBall,
  scoreCallout,
  stepGolfBall,
  suggestClub,
  terrainOf,
  WindState,
} from './golfLogic';
import { GolfCamMode, GolfScene3D } from './GolfScene3D';

interface GolfConfig {
  style: GolfStyle;
  holes: 3 | 9;
  playerCount: number;
}

interface Props {
  lang: Lang;
  initialStyle?: GolfStyle;
  onExit: () => void;
}

const LIE_SL: Record<string, string> = {
  tee: 'TEIŠČE',
  fairway: 'FAIRWAY',
  rough: 'VISOKA TRAVA',
  sand: 'PESEK',
  green: 'GREEN',
  fringe: 'ROB GREENA',
  water: 'VODA',
  ob: 'IZVEN IGRIŠČA',
};

const LIE_EN: Record<string, string> = {
  tee: 'TEE',
  fairway: 'FAIRWAY',
  rough: 'ROUGH',
  sand: 'BUNKER',
  green: 'GREEN',
  fringe: 'FRINGE',
  water: 'WATER',
  ob: 'OUT OF BOUNDS',
};

export const GolfGame: React.FC<Props> = ({ lang, initialStyle = 'club', onExit }) => {
  const t = COPY[lang];
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GolfScene3D | null>(null);

  const [cfg, setCfg] = useState<GolfConfig>({ style: initialStyle, holes: 3, playerCount: 1 });
  const [camMode, setCamMode] = useState<GolfCamMode>('follow');
  const [soundOn, setSoundOn] = useState(() => Snd.isEnabled());
  const [showSetup, setShowSetup] = useState(true);
  const [cardMode, setCardMode] = useState<'hidden' | 'view' | 'next' | 'done'>('hidden');
  const [aimPreview, setAimPreview] = useState<{ pct: number; dist: number }>({ pct: 0, dist: 0 });
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);

  // HUD mirror state
  const [hud, setHud] = useState<{
    holeIdx: number;
    par: number;
    len: number;
    players: GolfPlayer[];
    cur: number;
    clubIdx: number;
    distToPin: number;
    lie: string;
    wind: WindState;
    phase: 'aim' | 'fly' | 'wait';
  }>({
    holeIdx: 0,
    par: 4,
    len: 332,
    players: [],
    cur: 0,
    clubIdx: 0,
    distToPin: 332,
    lie: 'tee',
    wind: { x: 0, y: 0, s: 0, a: 0 },
    phase: 'aim',
  });

  const gameRef = useRef<{
    cfg: GolfConfig;
    hole: BuiltHole | null;
    holeIdx: number;
    players: GolfPlayer[];
    cur: number;
    clubIdx: number;
    wind: WindState;
    ball: GolfBall;
    prevLie: [number, number];
    phase: 'aim' | 'fly' | 'wait';
  }>({
    cfg: { style: initialStyle, holes: 3, playerCount: 1 },
    hole: null,
    holeIdx: 0,
    players: [],
    cur: 0,
    clubIdx: 0,
    wind: { x: 0, y: 0, s: 0, a: 0 },
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, roll: true, rollMul: 1, still: 0, t0: 0 },
    prevLie: [0, 0],
    phase: 'aim',
  });

  const bannerTimerRef = useRef<number>(0);
  const nextTimerRef = useRef<number>(0);

  const flashBanner = useCallback((title: string, sub: string) => {
    setBanner({ title, sub });
    clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), 1750);
  }, []);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    if (!g.hole) return;
    const lie = terrainOf(g.hole, g.ball.x, g.ball.y);
    const d = Math.round(Math.hypot(g.hole.cup[0] - g.ball.x, g.hole.cup[1] - g.ball.y));
    setHud({
      holeIdx: g.holeIdx,
      par: g.hole.par,
      len: g.hole.len,
      players: g.players.map((p) => ({ ...p, strokes: [...p.strokes], done: [...p.done] })),
      cur: g.cur,
      clubIdx: g.clubIdx,
      distToPin: d,
      lie,
      wind: { ...g.wind },
      phase: g.phase,
    });
  }, []);

  const beginTurn = useCallback(() => {
    const g = gameRef.current;
    if (!g.hole) return;
    const pl = g.players[g.cur];
    const pos = pl.pos || g.hole.tee;
    g.ball = { x: pos[0], y: pos[1], z: 0, vx: 0, vy: 0, vz: 0, roll: true, rollMul: 1, still: 0, t0: 0 };
    g.clubIdx = suggestClub(g.hole, g.ball.x, g.ball.y, g.cfg.style);
    g.phase = 'aim';
    const clubs = getClubs(g.cfg.style);
    sceneRef.current?.syncBall(g.ball, clubs[g.clubIdx], 'aim', true);
    syncHud();
  }, [syncHud]);

  const startHole = useCallback(
    (idx: number) => {
      const g = gameRef.current;
      g.holeIdx = idx;
      const H = buildHole(idx, g.cfg.style);
      g.hole = H;
      g.players.forEach((p) => {
        p.pos = [H.tee[0], H.tee[1]];
        p.done[idx] = false;
        p.strokes[idx] = 0;
      });
      const ws = Math.random() * (g.cfg.style === 'foot' ? 4.5 : 7.5);
      const wa = Math.random() * Math.PI * 2;
      g.wind = { x: Math.cos(wa) * ws, y: Math.sin(wa) * ws, s: ws, a: wa };
      g.cur = 0;
      sceneRef.current?.loadHole(H, g.cfg.style, g.wind);
      beginTurn();
      flashBanner(
        lang === 'sl' ? `LUKNJA ${idx + 1}` : `HOLE ${idx + 1}`,
        `PAR ${H.par} · ${H.len} M`
      );
    },
    [beginTurn, flashBanner, lang]
  );

  const advanceTurn = useCallback(() => {
    const g = gameRef.current;
    if (!g.hole) return;
    const left = g.players.map((_, i) => i).filter((i) => !g.players[i].done[g.holeIdx]);
    if (!left.length) {
      const finished = g.holeIdx >= g.cfg.holes - 1;
      setCardMode(finished ? 'done' : 'next');
      if (finished) {
        Snd.cheer(true);
        const totalPar = HOLES.slice(0, g.cfg.holes).reduce((s, h) => s + h.par, 0);
        const p0Tot = g.players[0].strokes.slice(0, g.cfg.holes).reduce((a, b) => a + b, 0);
        const rel = p0Tot - totalPar;
        Progress.recordResult('golf', rel <= 2, { golfRel: rel });
      }
      syncHud();
      return;
    }
    // Farthest from pin plays next
    left.sort((a, b) => {
      const pa = g.players[a].pos || g.hole!.tee;
      const pb = g.players[b].pos || g.hole!.tee;
      return Math.hypot(g.hole!.cup[0] - pb[0], g.hole!.cup[1] - pb[1]) -
        Math.hypot(g.hole!.cup[0] - pa[0], g.hole!.cup[1] - pa[1]);
    });
    g.cur = left[0];
    beginTurn();
  }, [beginTurn, syncHud]);

  const startNewRound = useCallback(
    (nextCfg: GolfConfig) => {
      clearTimeout(nextTimerRef.current);
      const g = gameRef.current;
      g.cfg = nextCfg;
      g.players = Array.from({ length: nextCfg.playerCount }, (_, i) => ({
        name: lang === 'sl' ? `Igralec ${i + 1}` : `Player ${i + 1}`,
        col: GOLF_PLAYER_COLS[i % GOLF_PLAYER_COLS.length],
        pos: [0, 0],
        strokes: Array(nextCfg.holes).fill(0),
        done: Array(nextCfg.holes).fill(false),
      }));
      setCfg(nextCfg);
      setShowSetup(false);
      setCardMode('hidden');
      Snd.warmChord();
      startHole(0);
    },
    [lang, startHole]
  );

  const handleShoot = useCallback(
    (dir: number, power: number) => {
      const g = gameRef.current;
      if (g.phase !== 'aim' || !g.hole) return;
      const clubs = getClubs(g.cfg.style);
      const club = clubs[g.clubIdx];
      g.prevLie = [g.ball.x, g.ball.y];
      g.players[g.cur].strokes[g.holeIdx]++;
      const { putt } = launchBall(g.ball, g.hole, club, dir, power);
      g.phase = 'fly';
      Snd.golfHit(power, putt, g.cfg.style === 'foot');
      sceneRef.current?.syncBall(g.ball, club, 'fly', false);
      syncHud();
    },
    [syncHud]
  );

  // Mount Three.js Scene
  useEffect(() => {
    if (!mountRef.current) return;
    const sc = new GolfScene3D(mountRef.current, initialStyle, {
      onShoot: (dir, pw) => handleShoot(dir, pw),
      onAimUpdate: (pw, dist) => setAimPreview({ pct: Math.round(pw * 100), dist }),
    });
    sceneRef.current = sc;
    // Preview Hole 1 behind setup modal
    const previewH = buildHole(0, initialStyle);
    sc.loadHole(previewH, initialStyle, { x: 2, y: 1, s: 2.2, a: 0.4 });
    sc.syncBall(
      { x: previewH.tee[0], y: previewH.tee[1], z: 0, vx: 0, vy: 0, vz: 0, roll: true, rollMul: 1, still: 0, t0: 0 },
      getClubs(initialStyle)[0],
      'aim',
      true
    );

    return () => {
      clearTimeout(bannerTimerRef.current);
      clearTimeout(nextTimerRef.current);
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ball Physics Loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const g = gameRef.current;

      if (g.phase === 'fly' && g.hole) {
        const sub = 4;
        const clubs = getClubs(g.cfg.style);
        for (let k = 0; k < sub; k++) {
          const out = stepGolfBall(g.ball, g.hole, g.wind, g.cfg.style, dt / sub);
          if (out.event === 'land') {
            Snd.golfLand(out.speed || 5);
          } else if (out.event === 'tree' && out.treePos) {
            Snd.golfTree();
            sceneRef.current?.spawnLeaves(out.treePos[0], out.treePos[1]);
          } else if (out.event === 'water' || out.event === 'ob') {
            g.phase = 'wait';
            g.players[g.cur].strokes[g.holeIdx]++;
            if (out.event === 'water') {
              Snd.golfSplash();
              sceneRef.current?.spawnSplash(g.ball.x, g.ball.y);
              flashBanner(lang === 'sl' ? 'PLJUSK!' : 'SPLASH!', lang === 'sl' ? 'VODA · +1 UDAREC' : 'WATER HAZARD · +1 STROKE');
            } else {
              flashBanner(lang === 'sl' ? 'IZVEN IGRIŠČA' : 'OUT OF BOUNDS', '+1');
            }
            nextTimerRef.current = window.setTimeout(() => {
              g.ball.x = g.prevLie[0];
              g.ball.y = g.prevLie[1];
              g.ball.z = 0;
              g.ball.vx = g.ball.vy = g.ball.vz = 0;
              g.players[g.cur].pos = [g.ball.x, g.ball.y];
              advanceTurn();
            }, 1400);
            break;
          } else if (out.event === 'holed') {
            g.phase = 'wait';
            const pl = g.players[g.cur];
            pl.done[g.holeIdx] = true;
            pl.pos = null;
            Snd.golfCup();
            const n = pl.strokes[g.holeIdx];
            const diff = n - g.hole.par;
            if (diff <= 0 || n === 1) Snd.cheer(n === 1 || diff <= -2);
            flashBanner(scoreCallout(n, g.hole.par, lang), `${pl.name.toUpperCase()} · ${n}`);
            nextTimerRef.current = window.setTimeout(advanceTurn, 1750);
            break;
          } else if (out.event === 'stopped') {
            g.phase = 'wait';
            const pl = g.players[g.cur];
            pl.pos = [g.ball.x, g.ball.y];
            if (pl.strokes[g.holeIdx] >= 10) {
              pl.done[g.holeIdx] = true;
              pl.pos = null;
              flashBanner(lang === 'sl' ? 'MAKSIMUM' : 'PICK UP', 'MAX 10');
              nextTimerRef.current = window.setTimeout(advanceTurn, 1300);
            } else {
              nextTimerRef.current = window.setTimeout(advanceTurn, 480);
            }
            break;
          }
        }
        sceneRef.current?.syncBall(g.ball, clubs[g.clubIdx], g.phase, false);
        syncHud();
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advanceTurn, flashBanner, lang, syncHud]);

  const selectClub = (idx: number) => {
    const g = gameRef.current;
    if (g.phase !== 'aim') return;
    Snd.init();
    Snd.click();
    g.clubIdx = idx;
    sceneRef.current?.syncBall(g.ball, getClubs(g.cfg.style)[idx], 'aim', false);
    syncHud();
  };

  const toggleCam = () => {
    Snd.init();
    Snd.click();
    const next: GolfCamMode = camMode === 'follow' ? 'aerial' : 'follow';
    setCamMode(next);
    sceneRef.current?.setCameraMode(next);
  };

  const clubs = getClubs(cfg.style);
  const activePlayer = hud.players[hud.cur];

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#1a2417] text-[#faf3e6] select-none">
      {/* Isolated 3D Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Perimeter HUD */}
      <header className="pointer-events-none absolute top-0 inset-x-0 z-10 flex items-center justify-between gap-2 px-4 pt-3 pb-6 bg-gradient-to-b from-[#130e08]/88 via-[#130e08]/40 to-transparent">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => {
              Snd.init();
              Snd.click();
              onExit();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/40 bg-[#1d1510]/92 px-3 py-2 text-xs font-bold tracking-wider text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backToHub}
          </button>
        </div>

        {!showSetup && (
          <div className="text-center">
            <div className="font-display text-base sm:text-lg font-bold text-[#faf3e6] drop-shadow">
              {lang === 'sl' ? 'LUKNJA' : 'HOLE'} {hud.holeIdx + 1}/{cfg.holes} · PAR {hud.par}
            </div>
            <div className="font-mono-num text-[11px] font-semibold text-[#f3d48c] drop-shadow">
              {hud.len} m · {cfg.style === 'foot' ? 'FOOT GOLF' : 'CLASSIC GOLF'}
            </div>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={toggleCam}
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 px-2.5 py-2 text-xs font-bold text-[#f3d48c] hover:border-[#e8b95b] cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{camMode === 'follow' ? '3D' : 'Map'}</span>
          </button>
          {!showSetup && (
            <button
              onClick={() => {
                Snd.init();
                Snd.click();
                setCardMode('view');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 px-2.5 py-2 text-xs font-bold text-[#faf3e6] hover:border-[#e8b95b] cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#e8b95b]" />
              <span className="hidden sm:inline">{lang === 'sl' ? 'Karta' : 'Card'}</span>
            </button>
          )}
          <button
            onClick={() => setSoundOn(Snd.toggle())}
            className="rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/92 p-2 text-[#f3d48c] hover:border-[#e8b95b] cursor-pointer"
            aria-label="Toggle Sound"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 opacity-60" />}
          </button>
          <button
            onClick={() => {
              Snd.init();
              Snd.click();
              setShowSetup(true);
            }}
            className="rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 p-2 text-[#e8b95b] hover:border-[#e8b95b] cursor-pointer"
            aria-label="Setup"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Top-Left Active Player & Lie Card */}
      {!showSetup && activePlayer && (
        <div className="pointer-events-none absolute left-4 top-20 z-10 rounded-xl border border-[#e8b95b]/35 bg-[#1b140e]/90 px-3.5 py-2.5 shadow-xl">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: activePlayer.col }} />
            <span className="text-[#faf3e6]">{activePlayer.name}</span>
          </div>
          <div className="mt-0.5 font-mono-num text-xs text-[#f3d48c]">
            {lang === 'sl' ? 'Udarec' : 'Stroke'} {activePlayer.strokes[hud.holeIdx] + (hud.phase === 'aim' ? 1 : 0)} ·{' '}
            {hud.distToPin} m
          </div>
          <div className="mt-0.5 text-[10px] font-bold tracking-widest uppercase text-[#9ed988]">
            {lang === 'sl' ? LIE_SL[hud.lie] || hud.lie : LIE_EN[hud.lie] || hud.lie}
          </div>
        </div>
      )}

      {/* Top-Right Wind Compass */}
      {!showSetup && (
        <div className="pointer-events-none absolute right-4 top-20 z-10 rounded-xl border border-[#e8b95b]/35 bg-[#1b140e]/90 px-3.5 py-2.5 shadow-xl flex items-center gap-2.5">
          <Wind className="w-4 h-4 text-[#8ad4ff]" />
          <div className="font-mono-num text-xs font-bold text-[#e6f6ff]">{hud.wind.s.toFixed(1)} m/s</div>
          <div
            className="w-5 h-5 flex items-center justify-center text-[#f7dca0] font-bold"
            style={{ transform: `rotate(${(hud.wind.a * 180) / Math.PI}deg)` }}
          >
            →
          </div>
        </div>
      )}

      {/* Aiming Power Callout */}
      {aimPreview.pct > 0 && (
        <div className="pointer-events-none absolute top-24 inset-x-0 z-20 flex justify-center">
          <div className="rounded-xl border border-[#e8b95b]/50 bg-[#1c140e]/94 px-4 py-1.5 font-mono-num text-xs font-bold text-[#fbe19e] shadow-xl">
            {aimPreview.pct}% · ~{aimPreview.dist} m
          </div>
        </div>
      )}

      {/* Event Banner */}
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 text-center">
          <div className="font-display text-4xl sm:text-5xl font-black text-[#fff1c7] drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
            {banner.title}
          </div>
          <div className="mt-1 text-xs font-bold tracking-[0.24em] uppercase text-[#faf3e6] drop-shadow">
            {banner.sub}
          </div>
        </div>
      )}

      {/* Bottom Club Selector Dock */}
      {!showSetup && cardMode === 'hidden' && (
        <div className="pointer-events-none absolute bottom-3 inset-x-0 z-10 flex flex-col items-center px-3">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#e8b95b]/35 bg-[#1b130e]/92 p-1.5 shadow-2xl">
            {clubs.map((c, idx) => {
              const active = idx === hud.clubIdx;
              const est = Math.round(carryOf(c, 1, (hud.lie as 'fairway') || 'fairway'));
              return (
                <button
                  key={c.id}
                  onClick={() => selectClub(idx)}
                  className={`rounded-xl px-3.5 py-2 text-left transition cursor-pointer ${
                    active
                      ? 'bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] text-[#1a1108] shadow-md'
                      : 'bg-[#120c08] text-[#cbb89e] hover:text-[#faf3e6]'
                  }`}
                >
                  <div className="text-xs font-extrabold">{lang === 'sl' ? c.nameSl : c.nameEn}</div>
                  <div className={`font-mono-num text-[10px] ${active ? 'text-[#3b270d]' : 'text-[#9a866d]'}`}>
                    {est} m
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-[#faf3e6] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            {lang === 'sl'
              ? 'Povleci nazaj kjerkoli na zaslonu in spusti za udarec'
              : 'Drag back anywhere on screen and release to swing'}
          </div>
        </div>
      )}

      {/* Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/78 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#e8b95b]/45 bg-[#1b130e] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-[#e8b95b]">RAKAGAME 3D</div>
              <h2 className="mt-1 font-display text-3xl font-bold text-[#faf3e6]">
                {cfg.style === 'foot' ? 'Foot Golf 3D' : 'Golden Links Golf 3D'}
              </h2>
              <p className="mt-1 text-xs text-[#bfa98d]">{t.games.golf.tagline}</p>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Slog igrišča' : 'Course Style'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['club', 'foot'] as GolfStyle[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => setCfg((c) => ({ ...c, style: st }))}
                      className={`rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                        cfg.style === st
                          ? 'border-[#e8b95b] bg-[#e8b95b]/18 text-[#fbe19e]'
                          : 'border-[#e8b95b]/20 bg-[#120c08] text-[#bfa98d]'
                      }`}
                    >
                      {st === 'club' ? (lang === 'sl' ? 'Klasični Golf' : 'Classic Golf') : 'Foot Golf'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                    {lang === 'sl' ? 'Dolžina runde' : 'Round'}
                  </div>
                  <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                    {([3, 9] as const).map((h) => (
                      <button
                        key={h}
                        onClick={() => setCfg((c) => ({ ...c, holes: h }))}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                          cfg.holes === h ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                        }`}
                      >
                        {h === 3 ? (lang === 'sl' ? 'Hitrih 3' : 'Quick 3') : lang === 'sl' ? 'Vseh 9' : 'Full 9'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                    {lang === 'sl' ? 'Igralci' : 'Players'}
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                    {[1, 2, 3, 4].map((cnt) => (
                      <button
                        key={cnt}
                        onClick={() => setCfg((c) => ({ ...c, playerCount: cnt }))}
                        className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                          cfg.playerCount === cnt ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2.5">
              <button
                onClick={() => {
                  Snd.init();
                  startNewRound(cfg);
                }}
                className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] shadow-lg hover:brightness-105 transition cursor-pointer"
              >
                {lang === 'sl' ? 'Začni rundo' : 'Tee Off'}
              </button>
              {hud.players.length > 0 && (
                <button
                  onClick={() => setShowSetup(false)}
                  className="rounded-xl border border-[#e8b95b]/30 px-4 py-3 text-xs font-bold text-[#d8c4a8] hover:border-[#e8b95b] cursor-pointer"
                >
                  {t.close}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Scorecard Modal */}
      {cardMode !== 'hidden' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/84 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-[#e8b95b]/45 bg-[#1b130e] p-6 shadow-2xl">
            <div className="text-center">
              {cardMode === 'done' && <Trophy className="w-9 h-9 text-[#e8b95b] mx-auto mb-1" />}
              <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-[#e8b95b]">
                {cardMode === 'done'
                  ? lang === 'sl'
                    ? 'RUNDA ZAKLJUČENA'
                    : 'ROUND COMPLETE'
                  : lang === 'sl'
                  ? `PO LUKNJI ${hud.holeIdx + 1}`
                  : `AFTER HOLE ${hud.holeIdx + 1}`}
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#faf3e6]">
                {lang === 'sl' ? 'Rezultati igrišča' : 'Scorecard'}
              </h2>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-center text-xs font-mono-num border-collapse">
                <thead>
                  <tr className="border-b border-[#e8b95b]/20 text-[#bfa98d]">
                    <th className="py-2 text-left font-sans">{lang === 'sl' ? 'Igralec' : 'Player'}</th>
                    {Array.from({ length: cfg.holes }, (_, i) => (
                      <th key={i} className="py-2 px-1">
                        {i + 1}
                        <div className="text-[9px] opacity-65">P{HOLES[i].par}</div>
                      </th>
                    ))}
                    <th className="py-2 px-1.5 text-[#e8b95b]">TOT</th>
                    <th className="py-2 px-1.5 text-[#e8b95b]">±</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.players.map((p, idx) => {
                    let tot = 0;
                    let parSum = 0;
                    for (let i = 0; i < cfg.holes; i++) {
                      if (p.done[i]) {
                        tot += p.strokes[i];
                        parSum += HOLES[i].par;
                      }
                    }
                    const rel = tot - parSum;
                    return (
                      <tr key={idx} className="border-b border-[#e8b95b]/10">
                        <td className="py-2 text-left font-sans font-bold" style={{ color: p.col }}>
                          {p.name}
                        </td>
                        {Array.from({ length: cfg.holes }, (_, i) => {
                          const played = p.done[i];
                          const s = p.strokes[i];
                          const d = played ? s - HOLES[i].par : 0;
                          const colClass = !played
                            ? 'text-[#6e5e4d]'
                            : d < 0
                            ? 'text-[#4ff2b1] font-bold'
                            : d > 0
                            ? 'text-[#ff8a7a]'
                            : 'text-[#faf3e6]';
                          return (
                            <td key={i} className={`py-2 px-1 ${colClass}`}>
                              {played ? s : '–'}
                            </td>
                          );
                        })}
                        <td className="py-2 px-1.5 font-bold text-[#faf3e6]">{tot}</td>
                        <td className="py-2 px-1.5 font-bold text-[#fbe19e]">
                          {rel === 0 ? 'E' : rel > 0 ? `+${rel}` : rel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex gap-2.5">
              {cardMode === 'next' && (
                <button
                  onClick={() => {
                    Snd.init();
                    Snd.click();
                    setCardMode('hidden');
                    startHole(hud.holeIdx + 1);
                  }}
                  className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] cursor-pointer"
                >
                  {lang === 'sl' ? 'Naslednja luknja' : 'Next Hole'}
                </button>
              )}
              {cardMode === 'done' && (
                <button
                  onClick={() => startNewRound(cfg)}
                  className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] cursor-pointer"
                >
                  {t.playAgain}
                </button>
              )}
              {cardMode === 'view' && (
                <button
                  onClick={() => setCardMode('hidden')}
                  className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] cursor-pointer"
                >
                  {lang === 'sl' ? 'Nadaljuj' : 'Continue'}
                </button>
              )}
              {cardMode === 'done' && (
                <button
                  onClick={() => {
                    setCardMode('hidden');
                    setShowSetup(true);
                  }}
                  className="rounded-xl border border-[#e8b95b]/35 px-4 py-3 text-xs font-bold text-[#e8b95b] cursor-pointer"
                >
                  {t.changeSetup}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
