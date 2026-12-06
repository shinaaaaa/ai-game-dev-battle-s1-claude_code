import type { SaveData, Settings } from './types';
import { bus } from './events';

/**
 * セーブデータの単一ストア。localStorage に保存する。
 * フィールド追加時は defaultSave() に既定値を追加すれば、旧セーブにも自動マージされる。
 */
export const SAVE_KEY = 'hoshikuzu-parade/save/v1';
export const SAVE_VERSION = 1;

export const defaultSettings = (): Settings => ({
  masterVolume: 0.8,
  bgmVolume: 0.6,
  seVolume: 0.8,
  voiceVolume: 0.9,
  voiceEnabled: true,
  bgmEnabled: true,
  seEnabled: true,
  quality: 'auto',
  vibration: true,
  debugEnabled: false,
});

export const defaultSave = (): SaveData => {
  const now = Date.now();
  return {
    version: SAVE_VERSION,
    coins: 100,
    sugar: 0,
    slotStock: 0,
    jackpotPool: 0,
    missions: {},
    outfits: ['default'],
    outfit: 'default',
    totalEarned: 0,
    totalDropped: 0,
    upgrades: {},
    feverGauge: 0,
    feverCount: 0,
    affection: 0,
    moonShards: 0,
    rebirths: 0,
    collection: {},
    diaryUnlocked: [],
    profileUnlocked: [],
    flags: {},
    stats: {},
    settings: defaultSettings(),
    lastSavedAt: now,
    createdAt: now,
  };
};

function merge<T>(base: T, loaded: unknown): T {
  if (typeof base !== 'object' || base === null || Array.isArray(base)) {
    return (loaded ?? base) as T;
  }
  if (typeof loaded !== 'object' || loaded === null) return base;
  const out: any = { ...base };
  for (const [k, v] of Object.entries(loaded as object)) {
    const b = (base as any)[k];
    out[k] = b !== undefined && typeof b === 'object' && b !== null && !Array.isArray(b) && Object.keys(b).length > 0
      ? merge(b, v)
      : v;
  }
  return out;
}

class Store {
  data: SaveData = defaultSave();
  /** 起動時に読み込んだ時点の lastSavedAt（オフライン報酬計算用） */
  loadedLastSavedAt: number | null = null;

  load(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.data = merge(defaultSave(), parsed);
        this.loadedLastSavedAt = this.data.lastSavedAt;
      }
    } catch (e) {
      console.warn('[store] load failed, starting fresh', e);
      this.data = defaultSave();
    }
  }

  save(): void {
    try {
      this.data.lastSavedAt = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('[store] save failed', e);
    }
  }

  reset(): void {
    localStorage.removeItem(SAVE_KEY);
    this.data = defaultSave();
    this.loadedLastSavedAt = null;
    bus.emit('state:changed', {});
  }

  get settings(): Settings {
    return this.data.settings;
  }
}

export const store = new Store();
