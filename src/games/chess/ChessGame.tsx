import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { COPY, Lang } from '../../engine/i18n';
import { Progress } from '../../engine/progression';
import { Snd } from '../../engine/sound';
import {
  aiChooseMove,
  applyMove,
  ChessMove,
  ChessState,
  GLYPH,
  inCheck,
  initialChess,
  insufficientMaterial,
  isW,
  legalMoves,
  posKey,
} from './chessEngine';
import { ChessCamPreset, ChessScene3D } from './ChessScene3D';

interface Props {
  lang: Lang;
  onHome: () => void;
}

interface ChessConfig {
  mode: 'ai' | 'pvp';
  lvl: 1 | 2 | 3;
  side: 'w' | 'b';
}

interface HistEntry {
  state: ChessState;
  lastMove: ChessMove | null;
  capsW: number;
  capsB: number;
}

export const ChessGame: React.FC<Props> = ({ lang, onHome }) => {
  const t = COPY[lang];
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ChessScene3D | null>(null);

  const [cfg, setCfg] = useState<ChessConfig>(() => {
    try {
      return { mode: 'ai', lvl: 2, side: 'w', ...JSON.parse(localStorage.getItem('raka-chess-v2') || '{}') };
    } catch {
      return { mode: 'ai', lvl: 2, side: 'w' };
    }
  });
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  const stateRef = useRef<ChessState>(initialChess());
  const histRef = useRef<HistEntry[]>([]);
  const repsRef = useRef<Record<string, number>>({});
  const selRef = useRef<number>(-1);
  const selMovesRef = useRef<ChessMove[]>([]);
  const lastMoveRef = useRef<ChessMove | null>(null);
  const capsWRef = useRef<string[]>([]);
  const capsBRef = useRef<string[]>([]);
  const busyRef = useRef<boolean>(false);
  const overRef = useRef<boolean>(false);
  const aiTimerRef = useRef<number>(0);

  const [showSetup, setShowSetup] = useState(true);
  const [promoChoices, setPromoChoices] = useState<ChessMove[] | null>(null);
  const [endModal, setEndModal] = useState<{ title: string; sub: string; desc: string } | null>(null);
  const [statusText, setStatusText] = useState('');
  const [capsW, setCapsW] = useState<string[]>([]);
  const [capsB, setCapsB] = useState<string[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [checkBanner, setCheckBanner] = useState(false);
  const [camPreset, setCamPreset] = useState<ChessCamPreset>('classic');
  const [dockOpen, setDockOpen] = useState(true);
  const [soundOn, setSoundOn] = useState(Snd.isEnabled());

  const updateHud = (thinking = false) => {
    const s = stateRef.current;
    const c = cfgRef.current;
    const who = s.t === 'w' ? (lang === 'sl' ? 'Beli' : 'White') : lang === 'sl' ? 'Črni' : 'Black';
    let txt = '';
    if (overRef.current) {
      txt = lang === 'sl' ? 'Konec partije' : 'Game over';
    } else if (thinking) {
      txt = lang === 'sl' ? 'Mojster AI razmišlja…' : 'Wizard AI thinking…';
    } else if (c.mode === 'ai') {
      txt =
        s.t === c.side
          ? `${lang === 'sl' ? 'Na potezi si' : 'Your move'} · ${who}`
          : `${lang === 'sl' ? 'AI na potezi' : 'AI to move'} · ${who}`;
    } else {
      txt = `${who} ${lang === 'sl' ? 'na potezi' : 'to move'}`;
    }
    if (!overRef.current && inCheck(s)) txt += lang === 'sl' ? ' · ŠAH' : ' · CHECK';
    setStatusText(txt);
    setCapsW([...capsWRef.current]);
    setCapsB([...capsBRef.current]);
    setCanUndo(histRef.current.length > 0 && !busyRef.current);
  };

  const syncVisuals = () => {
    const flip = cfgRef.current.mode === 'ai' && cfgRef.current.side === 'b';
    sceneRef.current?.syncBoard(stateRef.current, selRef.current, selMovesRef.current, lastMoveRef.current, flip);
  };

  const triggerAi = () => {
    const c = cfgRef.current;
    if (overRef.current || c.mode !== 'ai' || stateRef.current.t === c.side) return;
    busyRef.current = true;
    updateHud(true);
    clearTimeout(aiTimerRef.current);
    aiTimerRef.current = window.setTimeout(() => {
      const m = aiChooseMove(stateRef.current, c.lvl);
      if (m && !overRef.current) {
        executeMove(m);
      } else {
        busyRef.current = false;
        updateHud(false);
      }
    }, 320);
  };

  const executeMove = (move: ChessMove) => {
    busyRef.current = true;
    histRef.current.push({
      state: stateRef.current,
      lastMove: lastMoveRef.current,
      capsW: capsWRef.current.length,
      capsB: capsBRef.current.length,
    });
    selRef.current = -1;
    selMovesRef.current = [];
    sceneRef.current?.updateMarkers(stateRef.current, -1, [], lastMoveRef.current);

    sceneRef.current?.animateMove(stateRef.current, move, (m) => {
      if (m.cap) {
        if (isW(m.p)) capsWRef.current.push(m.cap);
        else capsBRef.current.push(m.cap);
      }
      stateRef.current = applyMove(stateRef.current, m);
      lastMoveRef.current = m;
      const k = posKey(stateRef.current);
      repsRef.current[k] = (repsRef.current[k] || 0) + 1;
      busyRef.current = false;
      syncVisuals();
      afterMove();
    });
  };

  const afterMove = () => {
    const s = stateRef.current;
    const c = cfgRef.current;
    const lm = legalMoves(s);
    const chk = inCheck(s);

    if (!lm.length) {
      overRef.current = true;
      if (chk) {
        Snd.gong();
        const winnerWhite = s.t !== 'w';
        const winLabel = winnerWhite ? (lang === 'sl' ? 'BELI ZMAGA' : 'WHITE WINS') : lang === 'sl' ? 'ČRNI ZMAGA' : 'BLACK WINS';
        const playerWon = c.mode === 'pvp' || (winnerWhite ? c.side === 'w' : c.side === 'b');
        Progress.recordResult('chess', playerWon);
        setTimeout(() => {
          setEndModal({
            title: lang === 'sl' ? 'ŠAH-MAT' : 'CHECKMATE',
            sub: winLabel,
            desc:
              c.mode === 'ai'
                ? playerWon
                  ? lang === 'sl'
                    ? 'Veličastna zmaga nad mojstrom AI.'
                    : 'Magnificent victory over the Wizard AI.'
                  : lang === 'sl'
                  ? 'Kamniti kralj je padel. Poskusi znova!'
                  : 'The stone king falls. Rematch awaits!'
                : lang === 'sl'
                ? 'Vrhunski dvoboj za šahovnico.'
                : 'A glorious tabletop duel.',
          });
        }, 700);
      } else {
        Progress.recordResult('chess', false);
        setTimeout(() => {
          setEndModal({
            title: lang === 'sl' ? 'PAT' : 'STALEMATE',
            sub: lang === 'sl' ? 'REMI' : 'DRAW',
            desc: lang === 'sl' ? 'Ni več dovoljenih potez.' : 'No legal moves remain.',
          });
        }, 600);
      }
    } else if (s.hm >= 100 || insufficientMaterial(s.b) || (repsRef.current[posKey(s)] || 0) >= 3) {
      overRef.current = true;
      setTimeout(() => {
        setEndModal({
          title: lang === 'sl' ? 'REMI' : 'DRAW',
          sub: lang === 'sl' ? 'NEODLOČENO' : 'DRAWN POSITION',
          desc:
            s.hm >= 100
              ? lang === 'sl'
                ? 'Pravilo 50 potez.'
                : '50-move rule reached.'
              : insufficientMaterial(s.b)
              ? lang === 'sl'
                ? 'Premalo figur za mat.'
                : 'Insufficient material to checkmate.'
              : lang === 'sl'
              ? 'Trikratna ponovitev položaja.'
              : 'Threefold repetition.',
        });
      }, 600);
    } else if (chk) {
      Snd.chessCheck();
      setCheckBanner(true);
      setTimeout(() => setCheckBanner(false), 1200);
    }

    updateHud(false);
    if (!overRef.current && c.mode === 'ai' && s.t !== c.side) {
      triggerAi();
    }
  };

  const handleSquareClick = (sq: number) => {
    Snd.init();
    if (showSetup || overRef.current || busyRef.current || promoChoices) return;
    const c = cfgRef.current;
    const s = stateRef.current;
    if (c.mode === 'ai' && s.t !== c.side) return;

    if (selRef.current >= 0) {
      const cands = selMovesRef.current.filter((m) => m.t === sq);
      if (cands.length) {
        if (cands[0].promo) {
          setPromoChoices(cands);
          return;
        }
        executeMove(cands[0]);
        return;
      }
    }

    const p = s.b[sq];
    if (p !== '.' && isW(p) === (s.t === 'w')) {
      selRef.current = sq;
      selMovesRef.current = legalMoves(s).filter((m) => m.f === sq);
      Snd.select();
    } else {
      selRef.current = -1;
      selMovesRef.current = [];
    }
    sceneRef.current?.updateMarkers(s, selRef.current, selMovesRef.current, lastMoveRef.current);
  };

  const handleClickRef = useRef(handleSquareClick);
  handleClickRef.current = handleSquareClick;

  useEffect(() => {
    if (!mountRef.current) return;
    const sc = new ChessScene3D(mountRef.current, (sq) => handleClickRef.current(sq));
    sceneRef.current = sc;
    sc.syncBoard(stateRef.current, -1, [], null, false);
    updateHud(false);

    return () => {
      clearTimeout(aiTimerRef.current);
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    updateHud(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const startNewGame = (nextCfg = cfg) => {
    Snd.init();
    Snd.warmChord();
    clearTimeout(aiTimerRef.current);
    try {
      localStorage.setItem('raka-chess-v2', JSON.stringify(nextCfg));
    } catch {
      // ignore
    }
    cfgRef.current = nextCfg;
    stateRef.current = initialChess();
    histRef.current = [];
    repsRef.current = { [posKey(stateRef.current)]: 1 };
    selRef.current = -1;
    selMovesRef.current = [];
    lastMoveRef.current = null;
    capsWRef.current = [];
    capsBRef.current = [];
    busyRef.current = false;
    overRef.current = false;
    setPromoChoices(null);
    setEndModal(null);
    setShowSetup(false);
    syncVisuals();
    updateHud(false);
    if (nextCfg.mode === 'ai' && nextCfg.side === 'b') {
      triggerAi();
    }
  };

  const handleUndo = () => {
    if (busyRef.current || !histRef.current.length) return;
    Snd.click();
    let steps = cfgRef.current.mode === 'ai' ? (stateRef.current.t === cfgRef.current.side ? 2 : 1) : 1;
    while (steps-- > 0 && histRef.current.length) {
      const h = histRef.current.pop()!;
      const k = posKey(stateRef.current);
      if (repsRef.current[k]) repsRef.current[k]--;
      stateRef.current = h.state;
      lastMoveRef.current = h.lastMove;
      capsWRef.current.length = h.capsW;
      capsBRef.current.length = h.capsB;
    }
    overRef.current = false;
    selRef.current = -1;
    selMovesRef.current = [];
    setEndModal(null);
    syncVisuals();
    updateHud(false);
  };

  const switchCam = (preset: ChessCamPreset) => {
    Snd.click();
    setCamPreset(preset);
    sceneRef.current?.applyCameraPreset(preset, true);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#15100c]">
      {/* Isolated 3D WebGL Viewport */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Perimeter HUD (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 z-10 flex items-center justify-between gap-4 px-4 pt-3 pb-6 bg-gradient-to-b from-[#140f0b]/90 to-transparent">
        <div className="pointer-events-auto flex items-center gap-3 shrink-0">
          <button
            onClick={() => {
              Snd.click();
              onHome();
            }}
            className="px-3.5 py-2 rounded-lg bg-[#221912]/90 border border-[#e8b95b]/35 text-[#f7e5c2] text-xs font-semibold tracking-wider hover:border-[#e8b95b] transition-colors whitespace-nowrap"
          >
            ← {t.backToHub}
          </button>
          <span className="hidden sm:inline font-display text-lg font-bold text-[#faf3e6] whitespace-nowrap">
            Magic Chess 3D
          </span>
        </div>

        <div className="text-center min-w-0">
          <div className="text-xs sm:text-sm font-semibold text-[#f5d388] tracking-wide truncate">{statusText}</div>
          <div className="text-[11px] text-[#baa994] font-mono-num hidden sm:block">
            {capsW.length > 0 && <span>W: {capsW.map((p) => GLYPH[p.toLowerCase()]).join('')}</span>}
            {capsW.length > 0 && capsB.length > 0 && <span className="mx-2">·</span>}
            {capsB.length > 0 && <span>B: {capsB.map((p) => GLYPH[p.toLowerCase()]).join('')}</span>}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <button
            onClick={() => setSoundOn(Snd.toggle())}
            aria-label="Sound"
            className="p-2 rounded-lg bg-[#221912]/90 border border-[#e8b95b]/30 text-[#f7e5c2] hover:border-[#e8b95b] transition-colors"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#9a8874]" />}
          </button>
          <button
            onClick={() => {
              Snd.click();
              setShowSetup(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#221912]/90 border border-[#e8b95b]/35 text-[#f7e5c2] text-xs font-semibold hover:border-[#e8b95b] transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
            {t.menu}
          </button>
        </div>
      </div>

      {/* Transient Check Banner */}
      {checkBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-1/3 z-20 flex justify-center">
          <div className="font-display text-5xl sm:text-6xl font-extrabold text-[#ff707d] tracking-wider drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
            {lang === 'sl' ? 'ŠAH!' : 'CHECK!'}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="pointer-events-none fixed bottom-4 inset-x-0 z-10 flex flex-col items-center px-3">
        <button
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-t-lg bg-[#1d1510]/92 border border-b-0 border-[#e8b95b]/30 text-[11px] font-medium text-[#d8c4a6] hover:text-[#faf3e6] flex items-center gap-1"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? t.hideDock : t.showDock}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#1d1510]/94 border border-[#e8b95b]/35 shadow-2xl max-w-[94vw]">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              className="px-3 py-1.5 rounded-lg bg-[#2b2017] text-[#faf3e6] text-xs font-semibold disabled:opacity-35 hover:bg-[#38291d] transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.undo}
            </button>

            <div className="h-5 w-px bg-[#e8b95b]/20 hidden sm:block" />

            <div className="flex items-center gap-1 bg-[#140e0a] p-1 rounded-lg border border-[#e8b95b]/20">
              {(
                [
                  ['classic', lang === 'sl' ? '3D Salon' : '3D Classic'],
                  ['overhead', lang === 'sl' ? 'Od zgoraj' : 'Overhead'],
                  ['dramatic', lang === 'sl' ? 'Stranski' : 'Angled'],
                ] as [ChessCamPreset, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => switchCam(id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    camPreset === id ? 'bg-[#e8b95b] text-[#1a120a]' : 'text-[#bcae9a] hover:text-[#faf3e6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#120d09]/82">
          <div className="w-full max-w-md rounded-2xl bg-[#1f1711] border border-[#e8b95b]/45 p-6 shadow-2xl">
            <div className="text-xs font-semibold tracking-widest text-[#e8b95b] mb-1">RAKAGAME · 3D</div>
            <h2 className="font-display text-3xl font-bold text-[#faf3e6]">Magic Chess 3D</h2>
            <p className="text-sm text-[#c2b29d] mt-2 leading-relaxed">
              {lang === 'sl'
                ? 'Poveljuj izklesani kamniti vojski iz alabastra in obsidiana. Vsako jemanje je epski 3D spopad. Povleci miško za vrtenje kamere.'
                : 'Command sculpted alabaster and obsidian stone armies. Every capture triggers a 3D shatter duel. Drag to orbit the board.'}
            </p>

            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#b8a690]">{lang === 'sl' ? 'Način' : 'Mode'}</span>
                <div className="flex gap-1 p-1 rounded-lg bg-[#140e0a] border border-[#e8b95b]/25">
                  {(
                    [
                      ['ai', lang === 'sl' ? 'Proti AI' : 'Vs AI'],
                      ['pvp', lang === 'sl' ? '2 igralca' : '2 Players'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      onClick={() => {
                        Snd.click();
                        setCfg((c) => ({ ...c, mode: val }));
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                        cfg.mode === val ? 'bg-[#e8b95b] text-[#1a120a]' : 'text-[#bcae9a] hover:text-[#faf3e6]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {cfg.mode === 'ai' && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#b8a690]">
                      {lang === 'sl' ? 'Težavnost' : 'Difficulty'}
                    </span>
                    <div className="flex gap-1 p-1 rounded-lg bg-[#140e0a] border border-[#e8b95b]/25">
                      {(
                        [
                          [1, lang === 'sl' ? 'Vajenec' : 'Apprentice'],
                          [2, lang === 'sl' ? 'Mojster' : 'Wizard'],
                          [3, lang === 'sl' ? 'Velemojster' : 'Archmage'],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => {
                            Snd.click();
                            setCfg((c) => ({ ...c, lvl: val }));
                          }}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            cfg.lvl === val ? 'bg-[#e8b95b] text-[#1a120a]' : 'text-[#bcae9a] hover:text-[#faf3e6]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#b8a690]">
                      {lang === 'sl' ? 'Tvoje figure' : 'Your side'}
                    </span>
                    <div className="flex gap-1 p-1 rounded-lg bg-[#140e0a] border border-[#e8b95b]/25">
                      {(
                        [
                          ['w', lang === 'sl' ? 'Beli' : 'White'],
                          ['b', lang === 'sl' ? 'Črni' : 'Black'],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => {
                            Snd.click();
                            setCfg((c) => ({ ...c, side: val }));
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            cfg.side === val ? 'bg-[#e8b95b] text-[#1a120a]' : 'text-[#bcae9a] hover:text-[#faf3e6]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => startNewGame(cfg)}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#f0c86d] to-[#d99d3b] text-[#1a120a] font-bold text-sm tracking-wide hover:brightness-105 transition-all"
              >
                {t.startMatch}
              </button>
              <button
                onClick={() => {
                  Snd.click();
                  onHome();
                }}
                className="w-full py-2.5 rounded-xl bg-[#2a1f17] border border-[#e8b95b]/25 text-[#e8d9c0] font-semibold text-xs hover:border-[#e8b95b]/60 transition-colors"
              >
                ← {t.backToHub}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pawn Promotion Modal */}
      {promoChoices && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#120d09]/82">
          <div className="w-full max-w-sm rounded-2xl bg-[#1f1711] border border-[#e8b95b]/50 p-6 text-center shadow-2xl">
            <h3 className="font-display text-2xl font-bold text-[#faf3e6]">
              {lang === 'sl' ? 'Promocija kmeta' : 'Pawn Promotion'}
            </h3>
            <p className="text-xs text-[#c2b29d] mt-1 mb-5">
              {lang === 'sl' ? 'Izberi novo figuro:' : 'Choose your promoted piece:'}
            </p>
            <div className="grid grid-cols-4 gap-2.5">
              {(['q', 'r', 'b', 'n'] as const).map((pt) => {
                const move = promoChoices.find((m) => m.promo?.toLowerCase() === pt);
                if (!move) return null;
                return (
                  <button
                    key={pt}
                    onClick={() => {
                      setPromoChoices(null);
                      executeMove(move);
                    }}
                    className="h-16 rounded-xl bg-[#2a2018] border border-[#e8b95b]/40 text-4xl text-[#faf3e6] hover:bg-[#e8b95b] hover:text-[#1a120a] transition-colors"
                  >
                    {GLYPH[pt]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* End Game Modal */}
      {endModal && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#120d09]/82">
          <div className="w-full max-w-md rounded-2xl bg-[#1f1711] border border-[#e8b95b]/50 p-6 text-center shadow-2xl">
            <div className="text-xs font-bold tracking-widest text-[#e8b95b]">{endModal.sub}</div>
            <h2 className="font-display text-4xl font-bold text-[#faf3e6] mt-1">{endModal.title}</h2>
            <p className="text-sm text-[#c7b6a0] mt-2">{endModal.desc}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => startNewGame(cfg)}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#f0c86d] to-[#d99d3b] text-[#1a120a] font-bold text-sm hover:brightness-105 transition-all"
              >
                {t.playAgain}
              </button>
              <button
                onClick={() => {
                  setEndModal(null);
                  setShowSetup(true);
                }}
                className="w-full py-2.5 rounded-xl bg-[#2a1f17] border border-[#e8b95b]/25 text-[#e8d9c0] font-semibold text-xs hover:border-[#e8b95b]/60 transition-colors"
              >
                {t.changeSetup}
              </button>
              <button
                onClick={onHome}
                className="w-full py-2 text-xs font-semibold text-[#a8957e] hover:text-[#faf3e6]"
              >
                ← {t.backToHub}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
