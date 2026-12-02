import { ACHIEVEMENTS, STORAGE_KEY } from './config.js';

const DEFAULT_STATE = {
  version: 1,
  bestScore: 0,
  totalCloseCalls: 0,
  totalRuns: 0,
  achievements: Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, false])),
  settings: {
    muted: false,
    musicEnabled: true,
    reducedMotion: false,
  },
};

function cloneDefaultState() {
  return {
    version: DEFAULT_STATE.version,
    bestScore: 0,
    totalCloseCalls: 0,
    totalRuns: 0,
    achievements: { ...DEFAULT_STATE.achievements },
    settings: { ...DEFAULT_STATE.settings },
  };
}

/**
 * Validates untrusted persisted data and returns a clean normalized save state.
 */
export function sanitizeSaveData(raw) {
  const clean = cloneDefaultState();
  if (!raw || typeof raw !== 'object') {
    return clean;
  }

  if (typeof raw.bestScore === 'number' && Number.isFinite(raw.bestScore) && raw.bestScore >= 0) {
    clean.bestScore = Math.floor(raw.bestScore);
  }

  if (
    typeof raw.totalCloseCalls === 'number' &&
    Number.isFinite(raw.totalCloseCalls) &&
    raw.totalCloseCalls >= 0
  ) {
    clean.totalCloseCalls = Math.floor(raw.totalCloseCalls);
  }

  if (typeof raw.totalRuns === 'number' && Number.isFinite(raw.totalRuns) && raw.totalRuns >= 0) {
    clean.totalRuns = Math.floor(raw.totalRuns);
  }

  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const def of ACHIEVEMENTS) {
      clean.achievements[def.id] = Boolean(raw.achievements[def.id]);
    }
  }

  if (raw.settings && typeof raw.settings === 'object') {
    if (typeof raw.settings.muted === 'boolean') {
      clean.settings.muted = raw.settings.muted;
    }
    if (typeof raw.settings.musicEnabled === 'boolean') {
      clean.settings.musicEnabled = raw.settings.musicEnabled;
    }
    if (typeof raw.settings.reducedMotion === 'boolean') {
      clean.settings.reducedMotion = raw.settings.reducedMotion;
    }
  }

  return clean;
}

/**
 * Persistence manager wrapping browser localStorage safely.
 * Falls back to in-memory storage if localStorage is blocked or unavailable.
 */
export class PersistenceManager {
  constructor(storage = null) {
    this.storage = storage ?? PersistenceManager.resolveDefaultStorage();
    this.data = this.load();
  }

  static resolveDefaultStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  }

  load() {
    if (!this.storage) {
      return cloneDefaultState();
    }
    try {
      const text = this.storage.getItem(STORAGE_KEY);
      if (!text) return cloneDefaultState();
      const parsed = JSON.parse(text);
      return sanitizeSaveData(parsed);
    } catch {
      return cloneDefaultState();
    }
  }

  save() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  getBestScore() {
    return this.data.bestScore;
  }

  updateBestScore(score) {
    const normalized = Number.isFinite(score) && score >= 0 ? Math.floor(score) : 0;
    if (normalized > this.data.bestScore) {
      this.data.bestScore = normalized;
      this.save();
      return true;
    }
    return false;
  }

  recordRunComplete() {
    this.data.totalRuns += 1;
    this.save();
  }

  incrementCloseCalls(count = 1) {
    if (count > 0) {
      this.data.totalCloseCalls += count;
      this.save();
    }
    return this.data.totalCloseCalls;
  }

  unlockAchievement(id) {
    if (!(id in this.data.achievements)) return false;
    if (this.data.achievements[id]) return false;
    this.data.achievements[id] = true;
    this.save();
    return true;
  }

  isAchievementUnlocked(id) {
    return Boolean(this.data.achievements[id]);
  }

  getAchievementsMap() {
    return { ...this.data.achievements };
  }

  getSettings() {
    return { ...this.data.settings };
  }

  updateSettings(partial) {
    Object.assign(this.data.settings, partial);
    this.data = sanitizeSaveData(this.data);
    this.save();
    return this.getSettings();
  }
}
