import { COPY, Lang } from './i18n';
import { Progress } from './progression';
import { RX_KEY, rxShopLib } from './rxShop';

export interface RxCloudUser {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
    avatar_url?: string;
    picture?: string;
  };
}

export interface RxCloudStatus {
  state: 'idle' | 'saving' | 'saved' | 'offline';
  at: number;
}

interface RxCloudAPI {
  init: (opts: {
    app: string;
    keys: string[] | RegExp;
    slot?: string;
    mount?: string | Element;
    compact?: boolean;
    size?: number;
    theme?: 'dark' | 'light' | 'auto' | 'bg' | (() => string);
    lang?: string | (() => string);
    every?: number;
    describe?: (snap: Record<string, string>) => string;
    onRestore?: (snap: Record<string, string>) => void;
    unpack?: (cloud: Record<string, string>, local: Record<string, string>) => Record<string, string>;
    isEmpty?: (snap: Record<string, string>) => boolean;
  }) => Promise<RxCloudUser | null>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  sync: () => Promise<void>;
  user: () => RxCloudUser | null;
  status: () => RxCloudStatus;
  onChange: (fn: (ev: { user: RxCloudUser | null; status: RxCloudStatus }) => void) => void;
}

declare global {
  interface Window {
    RXCloud?: RxCloudAPI;
  }
}

export interface RxState {
  ready: boolean;
  user: RxCloudUser | null;
  status: RxCloudStatus;
}

const SYNC_KEYS = ['rakagame-club-profile-v2', 'rakagame-lang', 'rakagame-sound-v2', 'raka-chess-v2', RX_KEY];

let initialized = false;
let currentState: RxState = {
  ready: false,
  user: null,
  status: { state: 'idle', at: 0 },
};

const listeners = new Set<(state: RxState) => void>();

function emit(): void {
  const snap = { ...currentState };
  listeners.forEach((fn) => fn(snap));
}

function getLang(): Lang {
  return document.documentElement.lang === 'en' ? 'en' : 'sl';
}

function describeSnapshot(snap: Record<string, string>): string {
  try {
    const raw = snap['rakagame-club-profile-v2'];
    if (!raw) return '';
    const p = JSON.parse(raw);
    const xp = Number(p.xp || 0);
    const wins = Number(p.gamesWon || 0);
    const lang = getLang();
    const rankIdx = Progress.getRankIndex(xp);
    const rank = COPY[lang].ranks[rankIdx] || COPY[lang].ranks[0];
    return lang === 'sl' ? `${rank} · ${xp} XP · ${wins} zmag` : `${rank} · ${xp} XP · ${wins} wins`;
  } catch {
    return '';
  }
}

function bootRxCloud(rx: RxCloudAPI): void {
  if (initialized) return;
  initialized = true;

  rx.onChange(({ user, status }) => {
    currentState = { ready: true, user: user || null, status: status || { state: 'idle', at: 0 } };
    emit();
  });

  rx.init({
    app: 'rakagame',
    keys: SYNC_KEYS,
    slot: '[data-rx-slot]',
    compact: true,
    size: 38,
    theme: 'dark',
    every: 30,
    lang: () => getLang(),
    describe: describeSnapshot,
    // kupljeno z diamanti in dnevi igranja se med napravami združijo
    unpack: (cloud, local) => rxShopLib()?.cloudJoin(RX_KEY, cloud, local) ?? cloud,
    isEmpty: (snap) => {
      rxShopLib()?.cloudSeen(RX_KEY, snap);
      return !Object.keys(snap).some((k) => k !== RX_KEY);
    },
    onRestore: () => {
      Progress.reloadFromStorage();
      rxShopLib()?.reread?.(RX_KEY);
    },
  }).catch(() => {
    // Offline or blocked — localStorage still works seamlessly
  });

  currentState = {
    ready: true,
    user: rx.user() || null,
    status: rx.status() || { state: 'idle', at: 0 },
  };
  emit();
}

export function initRxCloudBridge(): void {
  if (initialized) return;
  if (window.RXCloud) {
    bootRxCloud(window.RXCloud);
    return;
  }

  // Wait briefly for fallback script from raxdev-apps.github.io to load
  let attempts = 0;
  const timer = window.setInterval(() => {
    attempts++;
    if (window.RXCloud) {
      clearInterval(timer);
      bootRxCloud(window.RXCloud);
    } else if (attempts > 40) {
      clearInterval(timer);
    }
  }, 150);
}

export function subscribeRxCloud(fn: (state: RxState) => void): () => void {
  listeners.add(fn);
  fn({ ...currentState });
  return () => listeners.delete(fn);
}

export function triggerRxSignIn(): void {
  if (window.RXCloud) {
    window.RXCloud.signIn();
  }
}

export function triggerRxSync(): void {
  if (window.RXCloud) {
    window.RXCloud.sync();
  }
}
