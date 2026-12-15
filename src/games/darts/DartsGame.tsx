import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
  Wind,
  ArrowLeft,
  Trophy,
} from 'lucide-react';
import { COPY, Lang } from '../../engine/i18n';
import { Progress } from '../../engine/progression';
import { Snd } from '../../engine/sound';
import {
  AI_LEVELS,
  AiLevelId,
  DartHit,
  evalLocal3D,
  findCheckout,
  hasZero,
  InOutMode,
  inOK,
  outOK,
  PCOLORS,
  pickAiTarget3D,
  ThrowStyle,
  VenueId,
  VENUES,
  WheelId,
  WHEELS,
} from './dartsLogic';
import { DartsScene3D } from './DartsScene3D';

interface DartsPlayer {
  id: number;
  name: string;
  isAi: boolean;
  score: number;
  turnStart: number;
  opened: boolean;
  turnStartOpened: boolean;
  totalDarts: number;
  highest: number;
  turns: number[];
}

interface DartsConfig {
  venue: VenueId;
  wheel: WheelId;
  start: 301 | 501 | 901;
  inMode: InOutMode;
  outMode: InOutMode;
  throwStyle: ThrowStyle;
  mode: 'local' | 'ai';
  playerCount: number;
  aiLevel: AiLevelId;
  spin: boolean;
  speed: number;
  zeroBonus: boolean;
}

interface Props {
  lang: Lang;
  onExit: () => void;
}

const DEFAULT_CFG: DartsConfig = {
  venue: 'lounge',
  wheel: 'roulette',
  start: 301,
  inMode: 'straight',
  outMode: 'straight',
  throwStyle: 'sling',
  mode: 'ai',
  playerCount: 1,
  aiLevel: 'club',
  spin: true,
  speed: 3,
  zeroBonus: false,
};

function makePlayers(cfg: DartsConfig, lang: Lang): DartsPlayer[] {
  const opened = cfg.inMode === 'straight';
  if (cfg.mode === 'ai') {
    const aiLabel = lang === 'sl' ? `AI ${AI_LEVELS[cfg.aiLevel].labelSl}` : `AI ${AI_LEVELS[cfg.aiLevel].labelEn}`;
    return [
      {
        id: 0,
        name: lang === 'sl' ? 'Ti' : 'You',
        isAi: false,
        score: cfg.start,
        turnStart: cfg.start,
        opened,
        turnStartOpened: opened,
        totalDarts: 0,
        highest: 0,
        turns: [],
      },
      {
        id: 1,
        name: aiLabel,
        isAi: true,
        score: cfg.start,
        turnStart: cfg.start,
        opened,
        turnStartOpened: opened,
        totalDarts: 0,
        highest: 0,
        turns: [],
      },
    ];
  }
  return Array.from({ length: cfg.playerCount }, (_, i) => ({
    id: i,
    name: lang === 'sl' ? `Igralec ${i + 1}` : `Player ${i + 1}`,
    isAi: false,
    score: cfg.start,
    turnStart: cfg.start,
    opened,
    turnStartOpened: opened,
    totalDarts: 0,
    highest: 0,
    turns: [],
  }));
}

export const DartsGame: React.FC<Props> = ({ lang, onExit }) => {
  const t = COPY[lang];
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DartsScene3D | null>(null);

  const [cfg, setCfg] = useState<DartsConfig>(DEFAULT_CFG);
  const [players, setPlayers] = useState<DartsPlayer[]>(() => makePlayers(DEFAULT_CFG, lang));
  const [cur, setCur] = useState(0);
  const [dartsLeft, setDartsLeft] = useState(3);
  const [turnThrows, setTurnThrows] = useState<{ label: string; pts: number; kind: string }[]>([]);
  const [wind, setWind] = useState(0);
  const [banner, setBanner] = useState<{ title: string; sub?: string; tone?: 'gold' | 'green' | 'red' } | null>(null);
  const [winner, setWinner] = useState<DartsPlayer | null>(null);
  const [showSetup, setShowSetup] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [soundOn, setSoundOn] = useState(() => Snd.isEnabled());
  const [focusCooling, setFocusCooling] = useState(false);

  const stateRef = useRef({ cfg, players, cur, dartsLeft, turnThrows, wind, winner, showSetup });
  stateRef.current = { cfg, players, cur, dartsLeft, turnThrows, wind, winner, showSetup };

  const aiTimerRef = useRef<number>(0);
  const turnTimerRef = useRef<number>(0);
  const bannerTimerRef = useRef<number>(0);

  const flashBanner = useCallback((title: string, sub?: string, tone: 'gold' | 'green' | 'red' = 'gold') => {
    setBanner({ title, sub, tone });
    clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), 1500);
  }, []);

  const rollWind = useCallback((venue: VenueId) => {
    if (!VENUES[venue].hasWind) return 0;
    return (Math.random() - 0.5) * 1.8;
  }, []);

  const scheduleAiIfNeeded = useCallback(
    (nextPlayers: DartsPlayer[], nextCur: number, nextDartsLeft: number, nextCfg: DartsConfig, nextWind: number) => {
      clearTimeout(aiTimerRef.current);
      const p = nextPlayers[nextCur];
      if (!p || !p.isAi) return;
      aiTimerRef.current = window.setTimeout(() => {
        const st = stateRef.current;
        if (st.winner || st.showSetup) return;
        const lvl = AI_LEVELS[nextCfg.aiLevel];
        const target = pickAiTarget3D(
          nextCfg.wheel,
          p.score,
          nextDartsLeft,
          p.opened,
          nextCfg.inMode,
          nextCfg.outMode,
          nextCfg.zeroBonus,
          nextCfg.aiLevel
        );
        Snd.whoosh();
        sceneRef.current?.throwAiDart(target.nx, target.ny, lvl.sigma, lvl.timing, lvl.windComp);
      }, 680);
    },
    []
  );

  const startNewMatch = useCallback(
    (nextCfg: DartsConfig) => {
      clearTimeout(aiTimerRef.current);
      clearTimeout(turnTimerRef.current);
      const fresh = makePlayers(nextCfg, lang);
      const w = rollWind(nextCfg.venue);
      setCfg(nextCfg);
      setPlayers(fresh);
      setCur(0);
      setDartsLeft(3);
      setTurnThrows([]);
      setWind(w);
      setWinner(null);
      setShowSetup(false);
      sceneRef.current?.clearDarts();
      sceneRef.current?.setWheel(nextCfg.wheel);
      sceneRef.current?.setVenue(nextCfg.venue);
      sceneRef.current?.setConfig({
        spinning: nextCfg.spin,
        spinSpeed: nextCfg.speed,
        wind: w,
        throwStyle: nextCfg.throwStyle,
        activePlayerIdx: 0,
        locked: false,
      });
      Snd.warmChord();
    },
    [lang, rollWind]
  );

  const handleDartImpact = useCallback(
    (nx: number, ny: number) => {
      const st = stateRef.current;
      if (st.winner || st.showSetup) return;

      const hit: DartHit = evalLocal3D(st.cfg.wheel, nx, ny, st.cfg.zeroBonus);
      Snd.dartThud(!!hit.miss);
      if (hit.kind === 'triple' || hit.kind === 'double' || hit.kind === 'zero' || hit.kind === 'x5' || hit.kind === 'bull') {
        Snd.dartChime(hit.kind);
      }

      const nextPlayers = st.players.map((p) => ({ ...p, turns: [...p.turns] }));
      const p = nextPlayers[st.cur];
      p.totalDarts++;

      let scoredPts = 0;
      let busted = false;
      let won = false;
      let label = hit.label;

      if (!hit.miss) {
        if (!p.opened) {
          if (inOK(hit.mult, st.cfg.inMode)) {
            p.opened = true;
            scoredPts = hit.pts;
          } else {
            label = `${hit.label} (LOCK)`;
          }
        } else {
          scoredPts = hit.pts;
        }
      }

      const after = p.score - scoredPts;
      const strictOut = st.cfg.outMode !== 'straight';

      if (after === 0) {
        if (outOK(hit.mult, st.cfg.outMode)) {
          p.score = 0;
          won = true;
        } else {
          busted = true;
        }
      } else if (after < 0 || (strictOut && after === 1)) {
        busted = true;
      } else {
        p.score = after;
      }

      const nextThrows = [...st.turnThrows, { label, pts: busted ? 0 : scoredPts, kind: hit.kind }];
      const nextDartsLeft = st.dartsLeft - 1;

      if (busted) {
        p.score = p.turnStart;
        p.opened = p.turnStartOpened;
        Snd.bust();
        flashBanner('BUST!', lang === 'sl' ? 'Točke se povrnejo' : 'Score reverted', 'red');
      } else if (won) {
        const turnTotal = p.turnStart;
        p.turns.push(turnTotal);
        if (turnTotal > p.highest) p.highest = turnTotal;
        Snd.fanfare();
        setPlayers(nextPlayers);
        setTurnThrows(nextThrows);
        setDartsLeft(0);
        setWinner(p);
        sceneRef.current?.setConfig({ locked: true });

        const avg = p.totalDarts > 0 ? ((st.cfg.start - p.score) / p.totalDarts) * 3 : 0;
        const humanWon = !p.isAi;
        Progress.recordResult('darts', humanWon, { dartsAvg: humanWon ? avg : undefined });
        return;
      } else if (scoredPts >= 45 || hit.kind === 'bull' || hit.kind === 'x5') {
        flashBanner(hit.label, `−${scoredPts}`, hit.kind === 'bull' || hit.kind === 'x5' ? 'green' : 'gold');
      }

      setPlayers(nextPlayers);
      setTurnThrows(nextThrows);
      setDartsLeft(busted ? 0 : nextDartsLeft);

      if (busted || nextDartsLeft <= 0) {
        // End of turn
        const turnSum = busted ? 0 : p.turnStart - p.score;
        p.turns.push(turnSum);
        if (turnSum > p.highest) p.highest = turnSum;
        sceneRef.current?.setConfig({ locked: true });

        turnTimerRef.current = window.setTimeout(() => {
          const nextCur = (st.cur + 1) % nextPlayers.length;
          const updated = nextPlayers.map((pl, idx) =>
            idx === nextCur ? { ...pl, turnStart: pl.score, turnStartOpened: pl.opened } : pl
          );
          const nextWind = rollWind(st.cfg.venue);
          setPlayers(updated);
          setCur(nextCur);
          setDartsLeft(3);
          setTurnThrows([]);
          setWind(nextWind);
          sceneRef.current?.clearDarts();
          sceneRef.current?.setConfig({
            activePlayerIdx: nextCur,
            wind: nextWind,
            locked: updated[nextCur].isAi,
          });
          if (updated[nextCur].isAi) {
            scheduleAiIfNeeded(updated, nextCur, 3, st.cfg, nextWind);
          }
        }, 1150);
      } else if (p.isAi) {
        scheduleAiIfNeeded(nextPlayers, st.cur, nextDartsLeft, st.cfg, st.wind);
      }
    },
    [flashBanner, lang, rollWind, scheduleAiIfNeeded]
  );

  // Mount Three.js Scene once
  useEffect(() => {
    if (!mountRef.current) return;
    const sc = new DartsScene3D(mountRef.current, {
      onDartImpact: (nx, ny) => handleDartImpact(nx, ny),
    });
    sceneRef.current = sc;
    sc.setWheel(cfg.wheel);
    sc.setVenue(cfg.venue);
    sc.setConfig({
      spinning: cfg.spin,
      spinSpeed: cfg.speed,
      wind,
      throwStyle: cfg.throwStyle,
      activePlayerIdx: 0,
      locked: true,
    });

    return () => {
      clearTimeout(aiTimerRef.current);
      clearTimeout(turnTimerRef.current);
      clearTimeout(bannerTimerRef.current);
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync live config changes (spin, wheel, throwStyle) to 3D scene
  useEffect(() => {
    if (!sceneRef.current) return;
    sceneRef.current.setWheel(cfg.wheel);
    sceneRef.current.setVenue(cfg.venue);
    sceneRef.current.setConfig({
      spinning: cfg.spin,
      spinSpeed: cfg.speed,
      throwStyle: cfg.throwStyle,
      locked: showSetup || !!winner || players[cur]?.isAi,
    });
  }, [cfg.wheel, cfg.venue, cfg.spin, cfg.speed, cfg.throwStyle, showSetup, winner, players, cur]);

  const handleFocus = useCallback(() => {
    if (focusCooling || showSetup || winner || players[cur]?.isAi) return;
    Snd.init();
    if (sceneRef.current?.triggerFocus()) {
      Snd.focusIn();
      setFocusCooling(true);
      window.setTimeout(() => {
        Snd.focusOut();
        setFocusCooling(false);
      }, 2600);
    }
  }, [focusCooling, showSetup, winner, players, cur]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyF' || e.code === 'Space') {
        if (!showSetup && !winner) {
          e.preventDefault();
          handleFocus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleFocus, showSetup, winner]);

  const activePlayer = players[cur] || players[0];
  const threeDartAvg =
    activePlayer.totalDarts > 0
      ? (((cfg.start - activePlayer.score) / activePlayer.totalDarts) * 3).toFixed(1)
      : '0.0';
  const checkoutRoute =
    activePlayer.opened && activePlayer.score <= WHEELS[cfg.wheel].coMax
      ? findCheckout(cfg.wheel, activePlayer.score, Math.max(1, dartsLeft), cfg.outMode, cfg.zeroBonus)
      : null;
  const turnTotal = turnThrows.reduce((s, x) => s + x.pts, 0);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#16100b] text-[#faf3e6] select-none">
      {/* Isolated 3D Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Perimeter Bar */}
      <header className="pointer-events-none absolute top-0 inset-x-0 z-10 flex items-center justify-between px-4 pt-3 pb-6 bg-gradient-to-b from-[#120c08]/90 via-[#120c08]/45 to-transparent">
        <div className="pointer-events-auto flex items-center gap-2.5">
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
          <div className="hidden sm:block pl-1">
            <div className="font-display text-base font-bold tracking-tight text-[#faf3e6]">Darts Wheel 3D</div>
            <div className="text-[11px] text-[#cbb89e]">
              {cfg.start} · {WHEELS[cfg.wheel].name} · {lang === 'sl' ? VENUES[cfg.venue].nameSl : VENUES[cfg.venue].nameEn}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => {
              const next = Snd.toggle();
              setSoundOn(next);
            }}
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
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/35 bg-[#1d1510]/92 px-3 py-2 text-xs font-bold tracking-wider text-[#faf3e6] hover:border-[#e8b95b] transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#e8b95b]" />
            {t.menu}
          </button>
        </div>
      </header>

      {/* Left Compact Scoreboard */}
      {!showSetup && (
        <aside className="pointer-events-none absolute left-4 top-20 z-10 w-44 sm:w-52 space-y-2">
          <div className="rounded-xl border border-[#e8b95b]/30 bg-[#1c140f]/92 px-3.5 py-3 shadow-xl">
            <div className="flex items-center justify-between text-[11px] font-bold tracking-wider uppercase text-[#c7b398]">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: PCOLORS[activePlayer.id % PCOLORS.length] }}
                />
                {activePlayer.name}
              </span>
              <span className="font-mono-num text-[#e8b95b]">
                {lang === 'sl' ? 'Krog' : 'Rnd'} {activePlayer.turns.length + 1}
              </span>
            </div>
            <div className="mt-1 font-mono-num text-4xl sm:text-5xl font-extrabold tracking-tight text-[#fbe19e]">
              {activePlayer.score}
            </div>
            {/* 3 Darts Remaining Bar */}
            <div className="mt-2 flex items-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    i < dartsLeft ? 'bg-[#e8b95b]' : 'bg-[#3a2c22]'
                  }`}
                />
              ))}
            </div>
            <div className="mt-2.5 flex justify-between text-[11px] text-[#baa58a] font-mono-num">
              <span>AVG {threeDartAvg}</span>
              <span>MAX {activePlayer.highest}</span>
            </div>
          </div>

          {players.length > 1 && (
            <div className="rounded-xl border border-[#e8b95b]/20 bg-[#1a120d]/88 px-3 py-2 space-y-1">
              {players.map((p, idx) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between text-xs py-0.5 ${
                    idx === cur ? 'text-[#fbe19e] font-bold' : 'text-[#a8947b]'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: PCOLORS[p.id % PCOLORS.length] }}
                    />
                    {p.name}
                  </span>
                  <span className="font-mono-num">{p.score}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* Right Compact Turn & Checkout Panel */}
      {!showSetup && (
        <aside className="pointer-events-none absolute right-4 top-20 z-10 w-44 sm:w-52 space-y-2">
          <div className="rounded-xl border border-[#e8b95b]/25 bg-[#1c140f]/92 px-3.5 py-2.5 shadow-xl">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-[#b8a388]">
              <span>{lang === 'sl' ? 'Ta krog' : 'This turn'}</span>
              <span className="font-mono-num text-sm text-[#e8b95b]">−{turnTotal}</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {[0, 1, 2].map((i) => {
                const th = turnThrows[i];
                return (
                  <div
                    key={i}
                    className="rounded-lg border border-[#e8b95b]/15 bg-[#120d09]/90 py-1.5 text-center font-mono-num text-xs font-bold text-[#faf3e6]"
                  >
                    {th ? th.label : '—'}
                  </div>
                );
              })}
            </div>
          </div>

          {checkoutRoute && (
            <div className="rounded-xl border border-[#2dd496]/45 bg-[#10241b]/92 px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#63ebb7]">
                {lang === 'sl' ? 'Zaključek' : 'Checkout'}
              </div>
              <div className="mt-0.5 font-mono-num text-sm font-bold text-[#e6fff4]">
                {checkoutRoute.map((x) => x.l).join(' · ')}
              </div>
            </div>
          )}

          {VENUES[cfg.venue].hasWind && (
            <div className="rounded-xl border border-[#62b6ff]/35 bg-[#141d24]/92 px-3 py-2 flex items-center justify-between text-xs text-[#bde0ff]">
              <span className="flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5" />
                {lang === 'sl' ? 'Veter' : 'Wind'}
              </span>
              <span className="font-mono-num font-bold">
                {wind >= 0 ? '→' : '←'} {Math.abs(wind * 3.5).toFixed(1)} m/s
              </span>
            </div>
          )}
        </aside>
      )}

      {/* Impact Callout Banner */}
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex flex-col items-center text-center">
          <div
            className={`font-display text-4xl sm:text-5xl font-black tracking-tight drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)] ${
              banner.tone === 'red'
                ? 'text-[#ff6b7a]'
                : banner.tone === 'green'
                ? 'text-[#4ff2b1]'
                : 'text-[#ffe19c]'
            }`}
          >
            {banner.title}
          </div>
          {banner.sub && (
            <div className="mt-1 text-xs font-bold tracking-[0.22em] uppercase text-[#faf3e6] drop-shadow">
              {banner.sub}
            </div>
          )}
        </div>
      )}

      {/* Bottom Collapsible Control Dock */}
      {!showSetup && !winner && (
        <div className="pointer-events-none absolute bottom-3 inset-x-0 z-10 flex flex-col items-center px-3">
          {dockOpen ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#e8b95b]/30 bg-[#1b130e]/94 px-3 py-2 shadow-2xl">
              {/* Wheel quick switcher */}
              <div className="flex rounded-lg bg-[#120c08] p-0.5 border border-[#e8b95b]/20">
                {(['roulette', 'dart', 'mini'] as WheelId[]).map((wId) => (
                  <button
                    key={wId}
                    onClick={() => {
                      Snd.init();
                      Snd.click();
                      setCfg((c) => ({ ...c, wheel: wId }));
                    }}
                    className={`px-2.5 py-1.5 text-[11px] font-bold rounded-md transition cursor-pointer ${
                      cfg.wheel === wId ? 'bg-[#e8b95b] text-[#1a1109]' : 'text-[#bfa98d] hover:text-[#faf3e6]'
                    }`}
                  >
                    {WHEELS[wId].name}
                  </button>
                ))}
              </div>

              {/* Spin Toggle */}
              <button
                onClick={() => {
                  Snd.init();
                  Snd.wheelSpin();
                  setCfg((c) => ({ ...c, spin: !c.spin }));
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  cfg.spin
                    ? 'border-[#e8b95b] bg-[#e8b95b]/20 text-[#fbe19e]'
                    : 'border-[#e8b95b]/25 bg-[#120c08] text-[#b8a287]'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                {cfg.spin ? (lang === 'sl' ? 'Vrtenje: VKL' : 'Spin: On') : lang === 'sl' ? 'Vrtenje: IZK' : 'Spin: Off'}
              </button>

              {/* Focus Slow-Mo Button */}
              <button
                onClick={handleFocus}
                disabled={focusCooling || activePlayer.isAi}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold tracking-wider uppercase transition cursor-pointer ${
                  focusCooling
                    ? 'bg-[#2a2018] text-[#806e5a] cursor-not-allowed'
                    : 'bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] text-[#1a1108] shadow-md hover:brightness-110'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                FOCUS
              </button>

              {/* Hide Dock */}
              <button
                onClick={() => setDockOpen(false)}
                className="rounded-lg border border-[#e8b95b]/20 p-1.5 text-[#baa488] hover:text-[#faf3e6] cursor-pointer"
                title={t.hideDock}
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                onClick={handleFocus}
                disabled={focusCooling || activePlayer.isAi}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] px-4 py-2 text-xs font-extrabold tracking-wider text-[#1a1108] shadow-lg cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                FOCUS
              </button>
              <button
                onClick={() => setDockOpen(true)}
                className="flex items-center gap-1 rounded-xl border border-[#e8b95b]/30 bg-[#1b130e]/92 px-3 py-2 text-xs font-bold text-[#e8b95b] cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                {t.showDock}
              </button>
            </div>
          )}
          <div className="mt-1.5 text-[11px] text-[#c7b398]/80">
            {cfg.throwStyle === 'sling'
              ? lang === 'sl'
                ? 'Pritisni na tarčo, povleci nazaj in spusti · F ali Preslednica za FOKUS'
                : 'Press on target, pull back & release · Press F or Space for FOCUS'
              : lang === 'sl'
              ? 'Podrsni navzgor proti tarči · F ali Preslednica za FOKUS'
              : 'Swipe upward toward target · Press F or Space for FOCUS'}
          </div>
        </div>
      )}

      {/* Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/82 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-[#e8b95b]/40 bg-[#1b130e] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-[#e8b95b]">RAKAGAME 3D</div>
              <h2 className="mt-1 font-display text-3xl font-bold text-[#faf3e6]">Darts Wheel 3D</h2>
              <p className="mt-1 text-xs text-[#bfa98d]">{t.games.darts.tagline}</p>
            </div>

            {/* Venue */}
            <div className="mt-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-2">
                {lang === 'sl' ? 'Prizorišče' : 'Venue'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(VENUES) as VenueId[]).map((vId) => {
                  const v = VENUES[vId];
                  const on = cfg.venue === vId;
                  return (
                    <button
                      key={vId}
                      onClick={() => {
                        Snd.init();
                        Snd.click();
                        setCfg((c) => ({ ...c, venue: vId }));
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                        on
                          ? 'border-[#e8b95b] bg-[#e8b95b]/15 text-[#faf3e6]'
                          : 'border-[#e8b95b]/20 bg-[#130d09] text-[#b8a388] hover:border-[#e8b95b]/45'
                      }`}
                    >
                      <div className="text-xs font-bold">{lang === 'sl' ? v.nameSl : v.nameEn}</div>
                      <div className="text-[10px] opacity-75">{lang === 'sl' ? v.tagSl : v.tagEn}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode & AI / Players */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Način' : 'Mode'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  <button
                    onClick={() => setCfg((c) => ({ ...c, mode: 'ai' }))}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                      cfg.mode === 'ai' ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                    }`}
                  >
                    {lang === 'sl' ? 'Proti AI' : 'vs AI'}
                  </button>
                  <button
                    onClick={() => setCfg((c) => ({ ...c, mode: 'local' }))}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                      cfg.mode === 'local' ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                    }`}
                  >
                    {lang === 'sl' ? 'Lokalno' : 'Local'}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {cfg.mode === 'ai'
                    ? lang === 'sl'
                      ? 'Težavnost AI'
                      : 'AI Level'
                    : lang === 'sl'
                    ? 'Igralci'
                    : 'Players'}
                </div>
                {cfg.mode === 'ai' ? (
                  <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                    {(['rookie', 'club', 'pro', 'champion'] as AiLevelId[]).map((lv) => (
                      <button
                        key={lv}
                        onClick={() => setCfg((c) => ({ ...c, aiLevel: lv }))}
                        className={`py-1.5 text-[10px] font-bold rounded-lg cursor-pointer ${
                          cfg.aiLevel === lv ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                        }`}
                      >
                        {AI_LEVELS[lv].stars}★
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                    {[1, 2, 3, 4].map((cnt) => (
                      <button
                        key={cnt}
                        onClick={() => setCfg((c) => ({ ...c, playerCount: cnt }))}
                        className={`py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                          cfg.playerCount === cnt ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Format Row */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Začetne točke' : 'Start Score'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  {([301, 501, 901] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setCfg((c) => ({ ...c, start: s }))}
                      className={`flex-1 py-1.5 font-mono-num text-xs font-bold rounded-lg cursor-pointer ${
                        cfg.start === s ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Izhod (Out)' : 'Checkout'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  {(['straight', 'double', 'master'] as InOutMode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => setCfg((c) => ({ ...c, outMode: m }))}
                      className={`flex-1 py-1.5 text-[10px] font-bold uppercase rounded-lg cursor-pointer ${
                        cfg.outMode === m ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                      }`}
                    >
                      {m === 'straight' ? 'Str' : m === 'double' ? 'Dbl' : 'Mst'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Wheel + Throw Style */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Kolo' : 'Wheel'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  {(['roulette', 'dart', 'mini'] as WheelId[]).map((wId) => (
                    <button
                      key={wId}
                      onClick={() => setCfg((c) => ({ ...c, wheel: wId }))}
                      className={`flex-1 py-1.5 text-[10px] font-bold rounded-lg cursor-pointer ${
                        cfg.wheel === wId ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                      }`}
                    >
                      {wId === 'roulette' ? 'Roul' : wId === 'dart' ? 'Dart' : '1–11'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#bfa98d] mb-1.5">
                  {lang === 'sl' ? 'Slog meta' : 'Throw Style'}
                </div>
                <div className="flex rounded-xl bg-[#120c08] p-1 border border-[#e8b95b]/20">
                  {(['sling', 'flick'] as ThrowStyle[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => setCfg((c) => ({ ...c, throwStyle: st }))}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                        cfg.throwStyle === st ? 'bg-[#e8b95b] text-[#1a1108]' : 'text-[#bfa98d]'
                      }`}
                    >
                      {st === 'sling' ? 'Slingshot' : 'Flick ↑'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {hasZero(cfg.wheel) && (
              <label className="mt-3 flex items-center justify-between rounded-xl border border-[#e8b95b]/20 bg-[#120c08] px-3.5 py-2 text-xs text-[#d6c2a8] cursor-pointer">
                <span>{lang === 'sl' ? 'Zadetek 0 odšteje 25 točk' : 'Zero hit deducts −25 points'}</span>
                <input
                  type="checkbox"
                  checked={cfg.zeroBonus}
                  onChange={(e) => setCfg((c) => ({ ...c, zeroBonus: e.target.checked }))}
                  className="accent-[#e8b95b] w-4 h-4"
                />
              </label>
            )}

            <div className="mt-5 flex gap-2.5">
              <button
                onClick={() => {
                  Snd.init();
                  startNewMatch(cfg);
                }}
                className="flex-1 rounded-xl bg-gradient-to-b from-[#f7dc96] to-[#d49e3d] py-3 text-sm font-extrabold tracking-wide text-[#1a1108] shadow-lg hover:brightness-105 transition cursor-pointer"
              >
                {t.startMatch}
              </button>
              <button
                onClick={() => setShowSetup(false)}
                className="rounded-xl border border-[#e8b95b]/30 px-4 py-3 text-xs font-bold text-[#d8c4a8] hover:border-[#e8b95b] transition cursor-pointer"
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
          <div className="w-full max-w-md rounded-2xl border border-[#e8b95b]/50 bg-[#1b130e] p-6 text-center shadow-2xl">
            <Trophy className="w-10 h-10 text-[#e8b95b] mx-auto" />
            <div className="mt-2 text-[11px] font-bold tracking-[0.26em] uppercase text-[#4ff2b1]">
              {lang === 'sl' ? 'ZAKLJUČEK NA NIČ' : 'GAME SHOT · CHECKED OUT'}
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold text-[#fbe19e]">{winner.name}</h2>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#130d09] border border-[#e8b95b]/20 p-3">
                <div className="text-[10px] uppercase text-[#a8947b]">{lang === 'sl' ? 'Puščice' : 'Darts'}</div>
                <div className="font-mono-num text-xl font-bold text-[#faf3e6]">{winner.totalDarts}</div>
              </div>
              <div className="rounded-xl bg-[#130d09] border border-[#e8b95b]/20 p-3">
                <div className="text-[10px] uppercase text-[#a8947b]">3-Dart Avg</div>
                <div className="font-mono-num text-xl font-bold text-[#e8b95b]">
                  {winner.totalDarts > 0 ? ((cfg.start / winner.totalDarts) * 3).toFixed(1) : '0.0'}
                </div>
              </div>
              <div className="rounded-xl bg-[#130d09] border border-[#e8b95b]/20 p-3">
                <div className="text-[10px] uppercase text-[#a8947b]">{lang === 'sl' ? 'Naj krog' : 'Best'}</div>
                <div className="font-mono-num text-xl font-bold text-[#faf3e6]">{winner.highest}</div>
              </div>
            </div>
            <div className="mt-5 flex gap-2.5">
              <button
                onClick={() => startNewMatch(cfg)}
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
