import { Zn } from './components/Zn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, ChevronRight, Cloud, Flame, Globe, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { COPY, Lang } from './engine/i18n';
import { ClubProfile, Progress, RewardEvent } from './engine/progression';
import { initRxShop, openRxShop, rxMatch, rxReady } from './engine/rxShop';
import { initRxCloudBridge, RxState, subscribeRxCloud } from './engine/rxCloud';
import { Snd } from './engine/sound';
import { RakaLogo } from './components/RakaLogo';
import { HubGameId, HubScene } from './scenes/HubScene';
import { ChessGame } from './games/chess/ChessGame';
import { DartsGame } from './games/darts/DartsGame';
import { PoolGame } from './games/pool/PoolGame';
import { PoolStyle } from './games/pool/poolLogic';
import { GolfGame } from './games/golf/GolfGame';
import { GolfStyle } from './games/golf/golfLogic';

type ActiveRoute =
  | null
  | { id: 'darts' }
  | { id: 'chess' }
  | { id: 'pool'; style: PoolStyle }
  | { id: 'golf'; style: GolfStyle };

const GAMES_LIST: { id: HubGameId; accent: string; index: string }[] = [
  { id: 'darts', accent: '#f59e42', index: '01' },
  { id: 'chess', accent: '#e8b95b', index: '02' },
  { id: 'pool', accent: '#2dd496', index: '03' },
  { id: 'golf', accent: '#88d66c', index: '04' },
];

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('rakagame-lang');
      return saved === 'en' ? 'en' : 'sl';
    } catch {
      return 'sl';
    }
  });
  const [screen, setScreen] = useState<'title' | 'menu'>('title');
  const [focusedGame, setFocusedGame] = useState<HubGameId>('darts');
  const [activeGame, setActiveGame] = useState<ActiveRoute>(null);
  const [modePicker, setModePicker] = useState<'pool' | 'golf' | null>(null);
  const [soundOn, setSoundOn] = useState(() => Snd.isEnabled());
  const [profile, setProfile] = useState<ClubProfile>(() => Progress.getProfile());
  const [toast, setToast] = useState<RewardEvent | null>(null);
  const [rxState, setRxState] = useState<RxState>({
    ready: false,
    user: null,
    status: { state: 'idle', at: 0 },
  });

  const hubMountRef = useRef<HTMLDivElement>(null);
  const hubSceneRef = useRef<HubScene | null>(null);
  const toastTimerRef = useRef<number>(0);

  const t = COPY[lang];

  // Boot RAXDEV Cloud (same Google account + cloud sync + My Apps hub as raxdev-apps.github.io)
  const [shopOn, setShopOn] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    initRxShop(
      () => (document.documentElement.lang === 'en' ? 'en' : 'sl'),
      (m) => {
        setNote(m);
        window.setTimeout(() => setNote(''), 3400);
      }
    );
    Progress.onResult = rxMatch;
    setShopOn(rxReady());
    initRxCloudBridge();
    return subscribeRxCloud(setRxState);
  }, []);

  // Keep <html lang> synced so RXCloud automatically adapts button & popup language
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Subscribe to persistent Club Passport XP & Rank updates
  useEffect(() => {
    return Progress.subscribe((nextProfile, reward) => {
      setProfile(nextProfile);
      if (reward) {
        setToast(reward);
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
      }
    });
  }, []);

  // Mount / unmount the 3D Golden Hour Lounge ONLY when no game is active (single WebGL context)
  useEffect(() => {
    if (activeGame !== null || !hubMountRef.current) return;
    const hub = new HubScene(hubMountRef.current);
    hub.setMode(screen);
    hub.focusGame(focusedGame);
    hubSceneRef.current = hub;

    return () => {
      hub.dispose();
      hubSceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGame]);

  // Keep 3D Lounge mode & focused sculpture synced smoothly
  useEffect(() => {
    if (!hubSceneRef.current) return;
    hubSceneRef.current.setMode(screen);
    hubSceneRef.current.focusGame(focusedGame);
  }, [screen, focusedGame]);

  const enterLounge = useCallback(() => {
    Snd.init();
    Snd.warmChord();
    setScreen('menu');
  }, []);

  // Global keyboard shortcuts (Enter/Space on Title, M for Mute, Escape for Mode Picker)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyM') {
        setSoundOn(Snd.toggle());
        return;
      }
      if (activeGame !== null) return;
      if (modePicker && e.code === 'Escape') {
        setModePicker(null);
        return;
      }
      if (screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        enterLounge();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGame, enterLounge, modePicker, screen]);

  const toggleLang = () => {
    Snd.init();
    Snd.click();
    const next: Lang = lang === 'sl' ? 'en' : 'sl';
    setLang(next);
    try {
      localStorage.setItem('rakagame-lang', next);
    } catch {
      // ignore
    }
  };

  const handleCardSelect = (id: HubGameId) => {
    Snd.init();
    Snd.select();
    setFocusedGame(id);
    if (id === 'pool' || id === 'golf') {
      setModePicker(id);
    } else {
      setActiveGame({ id });
    }
  };

  const rankIdx = Progress.getRankIndex(profile.xp);
  const rankName = t.ranks[rankIdx] || t.ranks[0];
  const rankProg = Progress.getRankProgress(profile.xp);

  const returnToLounge = useCallback(() => {
    setActiveGame(null);
    setScreen('menu');
  }, []);

  const userName =
    rxState.user?.user_metadata?.full_name ||
    rxState.user?.user_metadata?.name ||
    rxState.user?.email?.split('@')[0] ||
    null;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#16100c] text-[#faf3e6] select-none">
      {/* Active 3D Game (full-screen; HubScene WebGL context is disposed while active) */}
      {activeGame && (
        <div className="absolute inset-0 z-30">
          {activeGame.id === 'chess' && <ChessGame lang={lang} onHome={returnToLounge} />}
          {activeGame.id === 'darts' && <DartsGame lang={lang} onExit={returnToLounge} />}
          {activeGame.id === 'pool' && (
            <PoolGame lang={lang} initialStyle={activeGame.style} onExit={returnToLounge} />
          )}
          {activeGame.id === 'golf' && (
            <GolfGame lang={lang} initialStyle={activeGame.style} onExit={returnToLounge} />
          )}
        </div>
      )}

      {/* Full-Bleed Live 3D Golden Hour Lounge Canvas (mounted only in lounge) */}
      {!activeGame && <div ref={hubMountRef} className="absolute inset-0 w-full h-full" />}

      {/* Subtle Warm Vignette Framing for Readability Without Dimming 3D Center */}
      {!activeGame && (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(14,9,6,0.74)_100%)]" />
      )}

      {/* Top Perimeter Navigation Bar (kept mounted so [data-rx-slot] persists across games) */}
      <header
        className={
          activeGame
            ? 'hidden'
            : 'pointer-events-none absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-2 px-4 sm:px-8 pt-4 pb-8 bg-gradient-to-b from-[#120c08]/90 via-[#120c08]/45 to-transparent'
        }
      >
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            onClick={() => {
              Snd.init();
              Snd.click();
              setScreen('title');
            }}
            className="text-left group cursor-pointer"
          >
            <RakaLogo variant="compact" />
          </button>
        </div>

        {/* Center / Right Club Passport Readout (Menu Screen) */}
        {screen === 'menu' && (
          <div className="hidden lg:flex items-center gap-3.5 text-xs text-[#dfd0ba]">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#e8b95b]" />
              <span className="font-bold text-[#fbe19e]">{userName ? `${userName} · ${rankName}` : rankName}</span>
            </div>
            <span className="text-[#6e5a46]">·</span>
            <div className="flex items-center gap-2">
              <div className="w-24 h-1.5 rounded-full bg-[#2e2219] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#e8b95b] to-[#f7dc96]"
                  style={{ width: `${Math.round(rankProg.pct * 100)}%` }}
                />
              </div>
              <span className="font-mono-num text-[11px] font-bold text-[#e8b95b]">{profile.xp} XP</span>
            </div>
            {profile.streak > 0 && (
              <>
                <span className="text-[#6e5a46]">·</span>
                <span className="flex items-center gap-1 font-mono-num font-bold text-[#f59e42]">
                  <Flame className="w-3.5 h-3.5" />
                  {profile.streak}
                </span>
              </>
            )}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          {/* Official RAXDEV Cloud Google Sign-In / My Apps Slot (identical to raxdev-apps.github.io) */}
          <div data-rx-slot="" className="flex items-center min-h-[38px]" />

          {shopOn && (
            <button
              onClick={() => {
                Snd.click();
                openRxShop();
              }}
              className="rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/90 px-2.5 py-1.5 text-sm hover:border-[#e8b95b] transition cursor-pointer"
              aria-label={lang === 'sl' ? 'Trgovina in menjalnica' : 'Shop and exchange'}
              title="mRX · RX · 💎"
            >
              <Zn t="💎" />
            </button>
          )}

          <button
            onClick={toggleLang}
            className="flex items-center gap-1.5 rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/90 px-2.5 py-2 text-xs font-bold tracking-wider text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
            title="Switch Language"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang.toUpperCase()}
          </button>
          <button
            onClick={() => setSoundOn(Snd.toggle())}
            className="rounded-lg border border-[#e8b95b]/30 bg-[#1d1510]/90 p-2 text-[#f3d48c] hover:border-[#e8b95b] transition cursor-pointer"
            aria-label="Toggle Sound"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 opacity-60" />}
          </button>
        </div>
      </header>

      {/* SCREEN 1: TITLE SHOWCASE */}
      {!activeGame && screen === 'title' && (
        <main className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-6 sm:px-10 pt-24 pb-9">
          <div className="max-w-2xl">
            <div className="text-xs font-bold tracking-[0.28em] uppercase text-[#e8b95b] drop-shadow mb-3">
              {t.subtitle}
            </div>
            <RakaLogo variant="hero" />
            <p className="mt-4 max-w-md text-sm sm:text-base text-[#e3d3bc] drop-shadow-[0_2px_10px_rgba(12,7,3,0.9)]">
              {lang === 'sl'
                ? 'Pikado na ruleti, klesani šah, biljard na mahagoniju in sončni golf — prenovljeni v bogato 3D doživetje.'
                : 'Roulette darts, carved stone chess, mahogany 8-ball pool, and sunlit links golf — reimagined in warm 3D.'}
            </p>
          </div>

          <div className="pointer-events-auto flex flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[#d9c5aa] drop-shadow">
              <span>
                {t.rank}: <span className="text-[#fbe19e] font-bold">{rankName}</span>
              </span>
              <span className="text-[#7c664f]">·</span>
              <span className="font-mono-num">{profile.xp} XP</span>
              <span className="text-[#7c664f]">·</span>
              <span>
                {t.wins}: <span className="font-mono-num">{profile.gamesWon}</span>
              </span>
              {userName && (
                <>
                  <span className="text-[#7c664f]">·</span>
                  <span className="inline-flex items-center gap-1 text-[#5eeaa8]">
                    <Cloud className="w-3.5 h-3.5" />
                    {userName}
                  </span>
                </>
              )}
            </div>

            <button
              onClick={enterLounge}
              className="group flex items-center gap-3 rounded-2xl bg-gradient-to-b from-[#fae29f] via-[#e6b655] to-[#c98f2c] px-8 py-4 text-sm sm:text-base font-extrabold tracking-wide text-[#1a1007] shadow-[0_14px_40px_rgba(232,185,91,0.35)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
            >
              <span>{t.enterClub}</span>
              <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </button>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#bda78b] drop-shadow">
              <span>{t.controlsHint}</span>
              <span className="text-[#6e5a46]">·</span>
              <a
                href="https://raxdev-apps.github.io/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#e8b95b]/90 hover:text-[#fbe19e] transition underline-offset-2 hover:underline"
              >
                raxdev-apps.github.io
              </a>
            </div>
          </div>
        </main>
      )}

      {/* SCREEN 2: 3D LOUNGE GAME CAROUSEL */}
      {!activeGame && screen === 'menu' && (
        <main className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-4 sm:px-8 pt-20 pb-5">
          {/* Upper-Left Focused Game Headline (leaves central 3D sculpture wide open!) */}
          <div className="max-w-md">
            <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-[#e8b95b]">
              {t.chooseGame}
            </div>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#fff5e2] drop-shadow-[0_6px_22px_rgba(12,7,3,0.9)]">
              {t.games[focusedGame].title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#dfd0ba] drop-shadow-[0_2px_10px_rgba(12,7,3,0.9)]">
              {t.games[focusedGame].tagline}
            </p>
            <div className="mt-1.5 text-[11px] font-semibold text-[#c9b294] drop-shadow">
              {t.games[focusedGame].meta}
            </div>
          </div>

          {/* Bottom 4-Game Showcase Dock */}
          <div className="pointer-events-auto w-full max-w-6xl mx-auto">
            <div className="mb-2 hidden sm:block text-[11px] font-medium text-[#c7b398]/90 drop-shadow">
              {t.chooseSubtitle}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {GAMES_LIST.map(({ id, accent, index }) => {
                const info = t.games[id];
                const isFocused = focusedGame === id;
                return (
                  <button
                    key={id}
                    onMouseEnter={() => {
                      if (focusedGame !== id) {
                        setFocusedGame(id);
                      }
                    }}
                    onFocus={() => setFocusedGame(id)}
                    onClick={() => handleCardSelect(id)}
                    className={`group relative overflow-hidden rounded-2xl border p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer ${
                      isFocused
                        ? 'border-[#e8b95b] bg-[#241911]/95 -translate-y-1 shadow-[0_14px_34px_rgba(0,0,0,0.65)]'
                        : 'border-[#e8b95b]/22 bg-[#1a120d]/90 hover:border-[#e8b95b]/60'
                    }`}
                  >
                    {/* Top thin warm accent bar */}
                    <div
                      className="absolute top-0 inset-x-0 h-[3px] transition-opacity"
                      style={{
                        backgroundColor: accent,
                        opacity: isFocused ? 1 : 0.35,
                      }}
                    />
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-[11px] font-bold text-[#c7b295]">{index}</span>
                      <ChevronRight
                        className={`w-4 h-4 transition-transform ${
                          isFocused ? 'text-[#e8b95b] translate-x-0.5' : 'text-[#87735e]'
                        }`}
                      />
                    </div>
                    <div className="mt-1.5 font-display text-base sm:text-lg font-bold text-[#faf3e6] leading-tight">
                      {info.title}
                    </div>
                    <p className="mt-1 text-[11px] sm:text-xs text-[#bfa98d] line-clamp-2 leading-snug">
                      {info.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      )}

      {/* Style Picker Modal for Pool & Golf */}
      {!activeGame && modePicker && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0805]/82 p-4"
          onClick={() => setModePicker(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#e8b95b]/45 bg-[#1b130e] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[11px] font-bold tracking-[0.24em] uppercase text-[#e8b95b]">
                  {t.games[modePicker].modePrompt}
                </div>
                <h3 className="mt-1 font-display text-2xl font-bold text-[#faf3e6]">
                  {t.games[modePicker].title}
                </h3>
              </div>
              <button
                onClick={() => setModePicker(null)}
                className="rounded-lg border border-[#e8b95b]/25 p-1.5 text-[#bfa98d] hover:text-[#faf3e6] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 grid gap-3">
              {t.games[modePicker].modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    Snd.init();
                    Snd.select();
                    const picked = modePicker;
                    setModePicker(null);
                    if (picked === 'pool') {
                      setActiveGame({ id: 'pool', style: m.id as PoolStyle });
                    } else {
                      setActiveGame({ id: 'golf', style: m.id as GolfStyle });
                    }
                  }}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-[#e8b95b]/30 bg-[#130d09] p-4 text-left hover:border-[#e8b95b] hover:bg-[#22170f] transition cursor-pointer"
                >
                  <div>
                    <div className="font-display text-lg font-bold text-[#fbe19e]">{m.title}</div>
                    <p className="mt-0.5 text-xs text-[#cbb89e] leading-relaxed">{m.desc}</p>
                  </div>
                  <ChevronRight className="w-5 h-5 shrink-0 text-[#e8b95b] group-hover:translate-x-1 transition-transform" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {note && (
        <div role="status" className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-[#e8b95b]/60 bg-[#21170f] px-4 py-3 text-sm font-bold">
          {note}
        </div>
      )}

      {/* Global XP / Rank-Up Celebration Toast */}
      {toast && <RewardToast toast={toast} lang={lang} rankName={rankName} />}
    </div>
  );
}

const RewardToast: React.FC<{ toast: RewardEvent; lang: Lang; rankName: string }> = ({
  toast,
  lang,
  rankName,
}) => (
  <div className="pointer-events-none fixed bottom-6 right-5 z-50 flex items-center gap-3 rounded-2xl border border-[#e8b95b]/60 bg-[#21170f] px-4 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8b95b]/20 text-[#fbe19e]">
      <Sparkles className="w-5 h-5" />
    </div>
    <div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-extrabold text-[#faf3e6]">
          {lang === 'sl' ? toast.labelSl : toast.labelEn}
        </span>
        <span className="font-mono-num text-xs font-extrabold text-[#e8b95b]">+{toast.xp} XP</span>
      </div>
      {toast.levelUp && (
        <div className="mt-0.5 text-[11px] font-bold text-[#4ff2b1]">
          {lang === 'sl' ? `Nova stopnja: ${rankName}` : `New Rank: ${rankName}`}
        </div>
      )}
    </div>
  </div>
);


