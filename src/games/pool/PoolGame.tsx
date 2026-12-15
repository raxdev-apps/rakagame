import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, ChevronLeft, ChevronRight, Settings, Trophy, Volume2, VolumeX } from 'lucide-react';
import { COPY, Lang } from '../../engine/i18n';
import { Progress } from '../../engine/progression';
import { Snd } from '../../engine/sound';
import {
  aimAtNearestTarget,
  createRack,
  findBestAiShot,
  getPoolParams,
  isAnyMoving,
  PoolBall,
  PoolPlayer,
  PoolStyle,
  remainingInGroup,
  settlePoolShot,
  ShotInfo,
  stepPoolPhysics,
  TABLE_L,
  TABLE_W,
} from './poolLogic';
import { PoolCamMode, PoolScene3D } from './PoolScene3D';

interface PoolConfig {
  style: PoolStyle;
  mode: 'ai' | 'pvp';
  lvl: 1 | 2 | 3;
}

interface Props {
  lang: Lang;
  initialStyle?: PoolStyle;
  onExit: () => void;
}

export const PoolGame: React.FC<Props> = ({ lang, initialStyle = 'cue', onExit }) => {
  const t = COPY[lang];
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PoolScene3D | null>(null);
  const powerTrackRef = useRef<HTMLDivElement>(null);

  const [cfg, setCfg] = useState<PoolConfig>({ style: initialStyle, mode: 'ai', lvl: 2 });
  const [camMode, setCamMode] = useState<PoolCamMode>('salon');
  const [soundOn, setSoundOn] = useState(() => Snd.isEnabled());
  const [showSetup, setShowSetup] = useState(true);
  const [power, setPower] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [winner, setWinner] = useState<{ name: string; reason: string } | null>(null);

  // HUD snapshot state synced cleanly on turns/pockets
  const [hud, setHud] = useState<{
    players: PoolPlayer[];
    turn: number;
    phase: 'aim' | 'roll' | 'done';
    ballInHand: boolean;
    remSolid: number;
    remStripe: number;
  }>({
    players: [
      { name: lang === 'sl' ? 'Ti' : 'You', ai: false, group: null },
      { name: 'AI', ai: true, group: null },
    ],
    turn: 0,
    phase: 'aim',
    ballInHand: false,
    remSolid: 7,
    remStripe: 7,
  });

  // High-frequency physics state in refs for smooth 60fps loop
  const gameRef = useRef<{
    cfg: PoolConfig;
    balls: PoolBall[];
    players: PoolPlayer[];
    turn: number;
    phase: 'aim' | 'roll' | 'done';
    aim: number;
    power: number;
    isBreak: boolean;
    ballInHand: boolean;
    shotInfo: ShotInfo | null;
    aiAnim: { from: number; to: number; pw: number; t0: number } | null;
  }>({
    cfg: { style: initialStyle, mode: 'ai', lvl: 2 },
    balls: createRack(initialStyle),
    players: [
      { name: lang === 'sl' ? 'Ti' : 'You', ai: false, group: null },
      { name: 'AI', ai: true, group: null },
    ],
    turn: 0,
    phase: 'aim',
    aim: 0,
    power: 0,
    isBreak: true,
    ballInHand: false,
    shotInfo: null,
    aiAnim: null,
  });

  const bannerTimerRef = useRef<number>(0);
  const aiDelayRef = useRef<number>(0);
  const pullActiveRef = useRef(false);

  const flashMsg = useCallback((text: string) => {
    setBanner(text);
    clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), 2400);
  }, []);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    setHud({
      players: g.players.map((p) => ({ ...p })),
      turn: g.turn,
      phase: g.phase,
      ballInHand: g.ballInHand,
      remSolid: remainingInGroup(g.balls, 'solid'),
      remStripe: remainingInGroup(g.balls, 'stripe'),
    });
  }, []);

  const syncScene = useCallback(() => {
    const g = gameRef.current;
    sceneRef.current?.syncState({
      balls: g.balls,
      aim: g.aim,
      power: g.power,
      phase: g.phase,
      ballInHand: g.ballInHand,
      activeGroup: g.players[g.turn]?.group ?? null,
      isAiTurn: !!g.players[g.turn]?.ai,
    });
  }, []);

  const fireShot = useCallback(
    (pw: number) => {
      const g = gameRef.current;
      if (g.phase !== 'aim') return;
      const params = getPoolParams(g.cfg.style);
      const cb = g.balls[0];
      const v = Math.max(0.08, pw) * params.maxV;
      cb.vx = Math.cos(g.aim) * v;
      cb.vy = Math.sin(g.aim) * v;
      g.power = 0;
      setPower(0);
      g.shotInfo = { first: null, potted: [], power: pw };
      g.phase = 'roll';
      g.ballInHand = false;
      sceneRef.current?.triggerStrikeAnim();
      Snd.poolShot(pw, g.cfg.style === 'foot');
      syncHud();
      syncScene();
    },
    [syncHud, syncScene]
  );

  const scheduleAi = useCallback(() => {
    clearTimeout(aiDelayRef.current);
    aiDelayRef.current = window.setTimeout(() => {
      const g = gameRef.current;
      if (g.phase !== 'aim' || !g.players[g.turn]?.ai) return;
      const params = getPoolParams(g.cfg.style);
      const cb = g.balls[0];

      if (g.ballInHand) {
        let bestPos: [number, number] = [cb.x, cb.y];
        let bs = -1e9;
        for (let k = 0; k < 55; k++) {
          const x = params.br + Math.random() * (TABLE_L - 2 * params.br);
          const y = params.br + Math.random() * (TABLE_W - 2 * params.br);
          if (g.balls.some((o) => !o.in && o.n !== 0 && Math.hypot(o.x - x, o.y - y) < params.br * 2.2)) continue;
          const s = findBestAiShot(g.balls, g.players[g.turn].group, params, x, y);
          if (s.score > bs) {
            bs = s.score;
            bestPos = [x, y];
          }
        }
        cb.x = bestPos[0];
        cb.y = bestPos[1];
      }

      const shot = findBestAiShot(g.balls, g.players[g.turn].group, params, cb.x, cb.y);
      const err = [0, 0.032, 0.013, 0.004][g.cfg.lvl];
      const targetAngle = shot.angle + (Math.random() - 0.5) * 2 * err * (1 + Math.random());
      const targetPw = Math.max(0.18, Math.min(0.95, shot.pw * (1 + (Math.random() - 0.5) * 0.14 * (4 - g.cfg.lvl))));
      g.aiAnim = { from: g.aim, to: targetAngle, pw: targetPw, t0: performance.now() };
    }, 520);
  }, []);

  const startNewGame = useCallback(
    (nextCfg: PoolConfig) => {
      clearTimeout(aiDelayRef.current);
      const g = gameRef.current;
      g.cfg = nextCfg;
      g.balls = createRack(nextCfg.style);
      g.players =
        nextCfg.mode === 'ai'
          ? [
              { name: lang === 'sl' ? 'Ti' : 'You', ai: false, group: null },
              {
                name:
                  nextCfg.lvl === 1
                    ? lang === 'sl'
                      ? 'AI Lahko'
                      : 'AI Easy'
                    : nextCfg.lvl === 2
                    ? lang === 'sl'
                      ? 'AI Srednje'
                      : 'AI Medium'
                    : lang === 'sl'
                    ? 'AI Mojster'
                    : 'AI Pro',
                ai: true,
                group: null,
              },
            ]
          : [
              { name: lang === 'sl' ? 'Igralec 1' : 'Player 1', ai: false, group: null },
              { name: lang === 'sl' ? 'Igralec 2' : 'Player 2', ai: false, group: null },
            ];
      g.turn = 0;
      g.phase = 'aim';
      g.aim = 0;
      g.power = 0;
      g.isBreak = true;
      g.ballInHand = false;
      g.shotInfo = null;
      g.aiAnim = null;

      setCfg(nextCfg);
      setPower(0);
      setWinner(null);
      setShowSetup(false);
      sceneRef.current?.setStyle(nextCfg.style);
      syncHud();
      syncScene();
      Snd.warmChord();
      flashMsg(lang === 'sl' ? 'ZAČETNI UDAREC' : 'BREAK SHOT');
    },
    [flashMsg, lang, syncHud, syncScene]
  );

  // Mount Three.js Scene
  useEffect(() => {
    if (!mountRef.current) return;
    const sc = new PoolScene3D(mountRef.current, initialStyle, {
      onAimChange: (angle) => {
        gameRef.current.aim = angle;
        syncScene();
      },
      onCueBallMoved: (x, y) => {
        gameRef.current.balls[0].x = x;
        gameRef.current.balls[0].y = y;
        syncScene();
      },
    });
    sceneRef.current = sc;
    syncScene();

    return () => {
      clearTimeout(aiDelayRef.current);
      clearTimeout(bannerTimerRef.current);
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main Physics + AI animation loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      const foot = g.cfg.style === 'foot';

      if (g.aiAnim && g.phase === 'aim') {
        const u = (now - g.aiAnim.t0) / 1050;
        let diff = g.aiAnim.to - g.aiAnim.from;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (u < 0.6) {
          g.aim = g.aiAnim.from + diff * (1 - Math.pow(1 - u / 0.6, 3));
        } else {
          g.aim = g.aiAnim.from + diff;
          g.power = Math.min(g.aiAnim.pw, ((u - 0.6) / 0.4) * g.aiAnim.pw);
          setPower(g.power);
        }
        syncScene();
        if (u >= 1) {
          const pw = g.aiAnim.pw;
          g.aiAnim = null;
          fireShot(pw);
        }
      } else if (g.phase === 'roll') {
        const params = getPoolParams(g.cfg.style);
        const sub = 6;
        for (let k = 0; k < sub; k++) {
          const ev = stepPoolPhysics(g.balls, params, dt / sub, g.shotInfo);
          for (const rv of ev.clacks) Snd.poolClack(rv, foot);
          for (const cs of ev.cushions) Snd.poolCushion(cs, foot);
          for (let i = 0; i < ev.potted.length; i++) Snd.poolPocket(foot);
        }
        syncScene();

        if (!isAnyMoving(g.balls)) {
          const sInfo = g.shotInfo || { first: null, potted: [], power: 0 };
          g.shotInfo = null;
          const res = settlePoolShot(g.balls, g.players, g.turn, g.isBreak, sInfo, params.br);
          g.isBreak = false;

          if (res.winner !== undefined) {
            g.phase = 'done';
            const winPlayer = g.players[res.winner];
            Snd.fanfare();
            setWinner({
              name: winPlayer.name,
              reason: (lang === 'sl' ? res.winReasonSl : res.winReasonEn) || '',
            });
            Progress.recordResult('pool', !winPlayer.ai);
          } else {
            if (res.foul) Snd.foul();
            if (res.messageSl || res.messageEn) {
              flashMsg((lang === 'sl' ? res.messageSl : res.messageEn) || '');
            }
            g.turn = res.nextTurn;
            g.ballInHand = res.ballInHand;
            g.phase = 'aim';
            if (!res.foul) {
              g.aim = aimAtNearestTarget(g.balls, g.players[g.turn].group);
            }
            if (g.players[g.turn].ai) {
              scheduleAi();
            }
          }
          syncHud();
          syncScene();
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [fireShot, flashMsg, lang, scheduleAi, syncHud, syncScene]);

  // Keyboard fine aim & space shot
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (showSetup || g.phase !== 'aim' || g.players[g.turn]?.ai) return;
      if (e.code === 'ArrowLeft') {
        g.aim -= 0.025;
        syncScene();
      } else if (e.code === 'ArrowRight') {
        g.aim += 0.025;
        syncScene();
      } else if (e.code === 'Space') {
        e.preventDefault();
        Snd.init();
        fireShot(0.68);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fireShot, showSetup, syncScene]);

  // Vertical Power Pull handlers
  const updatePowerFromClientY = (clientY: number) => {
    const el = powerTrackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    gameRef.current.power = p;
    setPower(p);
    syncScene();
  };

  const onPowerDown = (e: React.PointerEvent) => {
    const g = gameRef.current;
    if (g.phase !== 'aim' || g.players[g.turn]?.ai) return;
    Snd.init();
    pullActiveRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updatePowerFromClientY(e.clientY);
  };

  const onPowerMove = (e: React.PointerEvent) => {
    if (!pullActiveRef.current) return;
    updatePowerFromClientY(e.clientY);
  };

  const onPowerUp = () => {
    if (!pullActiveRef.current) return;
    pullActiveRef.current = false;
    const p = gameRef.current.power;
    if (p > 0.06) {
      fireShot(p);
    } else {
      gameRef.current.power = 0;
      setPower(0);
      syncScene();
    }
  };

  const nudgeAim = (delta: number) => {
    const g = gameRef.current;
    if (g.phase !== 'aim' || g.players[g.turn]?.ai) return;
    g.aim += delta;
    syncScene();
  };

  const toggleCam = () => {
    Snd.init();
    Snd.click();
    const next: PoolCamMode = camMode === 'salon' ? 'overhead' : 'salon';
    setCamMode(next);
    sceneRef.current?.setCameraMode(next);
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#140e0a] text-[#faf3e6] select-none">
      {/* Isolated 3D Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Perimeter HUD */}
      <header className="pointer-events-none absolute top-0 inset-x-0 z-10 flex items-center justify-between gap-2 px-4 pt-3 pb-6 bg-gradient-to-b from-[#120c08]/92 via-[#120c08]/45 to-transparent">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => {
              Snd.init();
              Snd.click();
              onExit();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 px-3 py-2 text-xs font-bold tracking-wider text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backToHub}
          </button>
        </div>

        {/* Center Compact Dual Player Scoreboard */}
        {!showSetup && (
          <div className="flex items-center gap-2 sm:gap-3">
            {hud.players.map((pl, idx) => {
              const active = idx === hud.turn;
              const rem = pl.group === 'solid' ? hud.remSolid : pl.group === 'stripe' ? hud.remStripe : 7;
              const groupLabel =
                pl.group === 'solid'
                  ? lang === 'sl'
                    ? 'Polne'
                    : 'Solids'
                  : pl.group === 'stripe'
                  ? lang === 'sl'
                    ? 'Črtate'
                    : 'Stripes'
                  : lang === 'sl'
                  ? 'Odprto'
                  : 'Open';
              return (
                <div
                  key={idx}
                  className={`rounded-xl border px-3 py-1.5 transition ${
                    active
                      ? 'border-[#e8b95b] bg-[#241911]/95 shadow-lg'
                      : 'border-[#e8b95b]/20 bg-[#18110c]/85 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#faf3e6]">{pl.name}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#e8b95b]">
                      {groupLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    {Array.from({ length: 7 }, (_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-2 h-2 rounded-full ${
                          i < rem
                            ? pl.group === 'stripe'
                              ? 'border border-[#e8b95b] bg-[#1a1108]'
                              : 'bg-[#e8b95b]'
                            : 'bg-[#36281e]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={toggleCam}
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/92 px-2.5 py-2 text-xs font-bold text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{camMode === 'salon' ? '3D' : '2D'}</span>
          </button>
          <button
            onClick={() => setSoundOn(Snd.toggle())}
            className="rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/92 p-2 text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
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
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 px-3 py-2 text-xs font-bold text-[#faf3e6] hover:border-[#e8b95b] transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#e8b95b]" />
            <span className="hidden sm:inline">{t.menu}</span>
          </button>
        </div>
      </header>

      {/* Right Edge Vertical Power Pull Bar */}
      {!showSetup && !winner && (
        <div className="absolute right-4 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-2">
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#e8b95b]">
            {cfg.style === 'foot' ? (lang === 'sl' ? 'BRC' : 'KICK') : lang === 'sl' ? 'MOČ' : 'PULL'}
          </div>
          <div
            ref={powerTrackRef}
            onPointerDown={onPowerDown}
            onPointerMove={onPowerMove}
            onPointerUp={onPowerUp}
            onPointerCancel={onPowerUp}
            className="relative h-56 w-11 rounded-2xl border border-[#e8b95b]/45 bg-[#1a120d]/92 p-1.5 shadow-2xl cursor-ns-resize touch-none"
          >
            <div className="relative w-full h-full rounded-xl bg-[#0e0906] overflow-hidden">
              <div
                className="absolute top-0 inset-x-0 rounded-xl transition-[height] duration-75"
                style={{
                  height: `${Math.round(power * 100)}%`,
                  background: 'linear-gradient(180deg, #3ce39e 0%, #e8b95b 58%, #e84b5c 100%)',
                }}
              />
            </div>
            <div
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-8 h-3.5 rounded-md border border-[#fff2cf] bg-[#e8b95b] shadow-md"
              style={{ top: `calc(${Math.round(power * 86)}% + 6px)` }}
            />
          </div>
          <div className="font-mono-num text-[11px] font-bold text-[#f3d48c]">{Math.round(power * 100)}%</div>
        </div>
      )}

      {/* Bottom Compact Fine-Aim Bar */}
      {!showSetup && !winner && (
        <div className="pointer-events-none absolute bottom-3 inset-x-0 z-10 flex flex-col items-center gap-1.5 px-4">
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-[#e8b95b]/30 bg-[#1b130e]/92 px-3 py-1.5 shadow-xl">
            <button
              onClick={() => nudgeAim(-0.025)}
              className="rounded-lg border border-[#e8b95b]/25 bg-[#120c08] p-1.5 text-[#f3d48c] hover:border-[#e8b95b] cursor-pointer"
              aria-label="Aim Left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-[11px] font-semibold text-[#d6c2a8]">
              {hud.ballInHand
                ? lang === 'sl'
                  ? 'Krogla v roki: povleci belo kroglo · Povleci desni drsnik za udarec'
                  : 'Ball in hand: drag cue ball · Pull right bar to shoot'
                : lang === 'sl'
                ? 'Povleci po mizi za merjenje · Povleci desni drsnik za udarec'
                : 'Drag table to aim · Pull right power bar & release to shoot'}
            </span>
            <button
              onClick={() => nudgeAim(0.025)}
              className="rounded-lg border border-[#e8b95b]/25 bg-[#120c08] p-1.5 text-[#f3d48c] hover:border-[#e8b95b] cursor-pointer"
              aria-label="Aim Right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Flash Message Banner */}
      {banner && (
        <div className="pointer-events-none absolute top-24 inset-x-0 z-20 flex justify-center px-4">
          <div className="rounded-xl border border-[#e8b95b]/50 bg-[#1e150f]/95 px-5 py-2 text-xs font-extrabold tracking-[0.2em] uppercase text-[#fbe19e] shadow-2xl">
            {banner}
          </div>
        </div>
      )}

      {/* Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/82 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#e8b95b]/40 bg-[#1b130e] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-[#e8b95b]">RAKAGAME 3D</div>
              <h2 className="mt-1 font-display text-3xl font-bold text-[#faf3e6]">
                {cfg.style === 'foot' ? 'Foot Pool 3D' : 'Grand Pool 3D'}
              </h2>
              <p className="mt-1 text-xs text-[#bfa98d]">{t.games.pool.tagline}</p>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Slog mize' : 'Table Style'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['cue', 'foot'] as PoolStyle[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => {
                        Snd.init();
                        Snd.click();
                        setCfg((c) => ({ ...c, style: st }));
                      }}
                      className={`rounded-xl border py-2.5 px-3 text-xs font-bold transition cursor-pointer ${
                        cfg.style === st
                          ? 'border-[#e8b95b] bg-[#e8b95b]/18 text-[#fbe19e]'
                          : 'border-[#e8b95b]/20 bg-[#120c08] text-[#bfa98d]'
                      }`}
                    >
                      {st === 'cue'
                        ? lang === 'sl'
                          ? 'Biljard s palico'
                          : 'Cue Pool'
                        : 'Foot Pool'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Nasprotnik' : 'Opponent'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  <button
                    onClick={() => setCfg((c) => ({ ...c, mode: 'ai' }))}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                      cfg.mode === 'ai' ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                    }`}
                  >
                    {lang === 'sl' ? 'Proti računalniku' : 'vs Computer'}
                  </button>
                  <button
                    onClick={() => setCfg((c) => ({ ...c, mode: 'pvp' }))}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                      cfg.mode === 'pvp' ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                    }`}
                  >
                    {lang === 'sl' ? '2 igralca' : '2 Players'}
                  </button>
                </div>
              </div>

              {cfg.mode === 'ai' && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                    {lang === 'sl' ? 'Težavnost AI' : 'AI Difficulty'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                    {([1, 2, 3] as const).map((lv) => (
                      <button
                        key={lv}
                        onClick={() => setCfg((c) => ({ ...c, lvl: lv }))}
                        className={`py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                          cfg.lvl === lv ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                        }`}
                      >
                        {lv === 1
                          ? lang === 'sl'
                            ? 'Lahko'
                            : 'Easy'
                          : lv === 2
                          ? lang === 'sl'
                            ? 'Srednje'
                            : 'Medium'
                          : lang === 'sl'
                          ? 'Mojster'
                          : 'Pro'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-2.5">
              <button
                onClick={() => {
                  Snd.init();
                  startNewGame(cfg);
                }}
                className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] shadow-lg hover:brightness-105 transition cursor-pointer"
              >
                {t.startMatch}
              </button>
              <button
                onClick={() => setShowSetup(false)}
                className="rounded-xl border border-[#e8b95b]/30 px-4 py-3 text-xs font-bold text-[#d8c4a8] hover:border-[#e8b95b] cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Win Modal */}
      {winner && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/84 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#e8b95b]/50 bg-[#1b130e] p-6 text-center shadow-2xl">
            <Trophy className="w-10 h-10 text-[#e8b95b] mx-auto" />
            <div className="mt-2 text-[11px] font-bold tracking-[0.26em] uppercase text-[#4ff2b1]">
              {lang === 'sl' ? 'ZMAGA V PARTIJI' : 'RACK CLEARED'}
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold text-[#fbe19e]">{winner.name}</h2>
            <p className="mt-2 text-xs text-[#cbb89e]">{winner.reason}</p>
            <div className="mt-5 flex gap-2.5">
              <button
                onClick={() => startNewGame(cfg)}
                className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold text-[#1a1108] cursor-pointer"
              >
                {t.playAgain}
              </button>
              <button
                onClick={() => {
                  setWinner(null);
                  setShowSetup(true);
                }}
                className="rounded-xl border border-[#e8b95b]/35 px-4 py-3 text-xs font-bold text-[#e8b95b] cursor-pointer"
              >
                {t.changeSetup}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
