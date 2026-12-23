import { Snd } from './sound';

export interface ClubProfile {
  xp: number;
  gamesPlayed: number;
  gamesWon: number;
  streak: number;
  bestStreak: number;
  chessWins: number;
  dartsCheckouts: number;
  dartsBestAvg: number;
  poolWins: number;
  golfRounds: number;
  golfBestRel: number | null;
  /** niz, ki ga je prekinil zadnji poraz (za nakup »Reši niz zmag«) */
  lostStreak?: number;
}

export interface RewardEvent {
  id: number;
  xp: number;
  labelSl: string;
  labelEn: string;
  levelUp?: boolean;
}

const KEY = 'rakagame-club-profile-v2';

const DEFAULT_PROFILE: ClubProfile = {
  xp: 0,
  gamesPlayed: 0,
  gamesWon: 0,
  streak: 0,
  bestStreak: 0,
  chessWins: 0,
  dartsCheckouts: 0,
  dartsBestAvg: 0,
  poolWins: 0,
  golfRounds: 0,
  golfBestRel: null,
};

type Listener = (profile: ClubProfile, reward?: RewardEvent) => void;

class ClubProgress {
  private profile: ClubProfile = { ...DEFAULT_PROFILE };
  private listeners = new Set<Listener>();
  private eventSeq = 1;

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.profile = { ...DEFAULT_PROFILE, ...parsed };
      } else {
        this.profile = { ...DEFAULT_PROFILE };
      }
    } catch {
      this.profile = { ...DEFAULT_PROFILE };
    }
  }

  public reloadFromStorage(): void {
    this.loadFromStorage();
    const snap = this.getProfile();
    this.listeners.forEach((fn) => fn(snap));
  }

  public getProfile(): ClubProfile {
    return { ...this.profile };
  }

  public getRankIndex(xp = this.profile.xp): number {
    const thresholds = [0, 200, 550, 1100, 2000, 3500];
    let idx = 0;
    for (let i = 0; i < thresholds.length; i++) {
      if (xp >= thresholds[i]) idx = i;
    }
    return idx;
  }

  public getRankProgress(xp = this.profile.xp): { current: number; next: number; pct: number } {
    const thresholds = [0, 200, 550, 1100, 2000, 3500, 6000];
    const idx = this.getRankIndex(xp);
    const lo = thresholds[idx];
    const hi = thresholds[Math.min(idx + 1, thresholds.length - 1)];
    return {
      current: xp - lo,
      next: Math.max(1, hi - lo),
      pct: Math.min(1, (xp - lo) / Math.max(1, hi - lo)),
    };
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private save(reward?: RewardEvent): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.profile));
    } catch {
      // ignore
    }
    const snap = this.getProfile();
    this.listeners.forEach((fn) => fn(snap, reward));
  }

  public award(xp: number, labelSl: string, labelEn: string): void {
    const prevRank = this.getRankIndex();
    this.profile.xp += xp;
    const nextRank = this.getRankIndex();
    const reward: RewardEvent = {
      id: this.eventSeq++,
      xp,
      labelSl,
      labelEn,
      levelUp: nextRank > prevRank,
    };
    Snd.xpToast();
    this.save(reward);
  }

  public recordResult(
    game: 'chess' | 'darts' | 'pool' | 'golf',
    won: boolean,
    extra?: { dartsAvg?: number; golfRel?: number }
  ): void {
    this.profile.gamesPlayed++;
    if (won) {
      this.profile.gamesWon++;
      this.profile.streak++;
      if (this.profile.streak > this.profile.bestStreak) {
        this.profile.bestStreak = this.profile.streak;
      }
      this.profile.lostStreak = 0;
    } else {
      if (this.profile.streak >= 2) this.profile.lostStreak = this.profile.streak;
      else this.profile.lostStreak = 0;
      this.profile.streak = 0;
    }

    if (game === 'chess' && won) this.profile.chessWins++;
    if (game === 'darts' && won) {
      this.profile.dartsCheckouts++;
      if (extra?.dartsAvg && extra.dartsAvg > this.profile.dartsBestAvg) {
        this.profile.dartsBestAvg = Math.round(extra.dartsAvg * 10) / 10;
      }
    }
    if (game === 'pool' && won) this.profile.poolWins++;
    if (game === 'golf') {
      this.profile.golfRounds++;
      if (extra?.golfRel != null && (this.profile.golfBestRel === null || extra.golfRel < this.profile.golfBestRel)) {
        this.profile.golfBestRel = extra.golfRel;
      }
    }

    const streakBonus = won && this.profile.streak >= 2 ? this.profile.streak * 20 : 0;
    const baseXp = won ? 120 : 40;
    const totalXp = baseXp + streakBonus;
    const sl = won
      ? streakBonus
        ? `Zmaga · Niz ×${this.profile.streak}`
        : 'Odlična zmaga'
      : 'Odigrana partija';
    const en = won
      ? streakBonus
        ? `Victory · Streak ×${this.profile.streak}`
        : 'Match Victory'
      : 'Match Completed';
    this.award(totalXp, sl, en);
    this.onResult?.(won, this.getRankIndex() >= 5);
  }

  /** Trgovina se priklopi od zunaj, da napredek ne pozna denarnice. */
  public onResult?: (won: boolean, topRank: boolean) => void;

  public lostStreak(): number {
    return this.profile.streak === 0 ? this.profile.lostStreak || 0 : 0;
  }

  public restoreStreak(): void {
    if (!this.lostStreak()) return;
    this.profile.streak = this.profile.lostStreak || 0;
    this.profile.lostStreak = 0;
    this.save();
  }
}

export const Progress = new ClubProgress();
