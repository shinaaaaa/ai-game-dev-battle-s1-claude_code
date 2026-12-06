import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AudioAPI, StageAPI } from '../../src/core/contracts';
import { bus } from '../../src/core/events';
import { SAVE_KEY, defaultSave, store } from '../../src/core/store';
import { Game } from '../../src/game/Game';
import { JACKPOT_SPIN_MS, SLOT_REACH_MS } from '../../src/game/slot';

/** セーブまわり：第1イテレーションの旧セーブ移行・リロードをまたいだスロット/ジャックポット */

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

function mockStage(): StageAPI {
  return {
    async init() {}, dropCoin() {}, dropItem() {}, setPusher() {}, setSideGuard() {}, setChucker() {}, payout() {},
    setFever() {}, setQuality() {}, getCoinCount: () => 100, screenToDropX: () => 0,
    getSnapshot: () => ({ coins: [], items: [] }), restoreSnapshot() {}, fillInitialBoard() {}, setPaused() {}, pickBackdrop: () => null,
  };
}
function mockAudio(): AudioAPI {
  return { async unlock() {}, playSe() {}, playBgm() {}, stopBgm() {}, playVoice() {}, applySettings() {} };
}

/** 第1イテレーションの SaveData（sugar / slotStock / jackpotPool / missions / outfits / outfit が無い） */
function iter1Save() {
  const now = Date.now();
  return {
    version: 1,
    coins: 3.2e12,
    totalEarned: 8.5e13,
    totalDropped: 42000,
    upgrades: { honey: 35, spoon: 6, orgel: 12, gear: 8, syrup: 10, cards: 7, m_bless: 3, m_purse: 2 },
    feverGauge: 0.55,
    feverCount: 87,
    affection: 140.5,
    moonShards: 42,
    rebirths: 2,
    collection: { unknown_item: { count: 3, firstAt: now - 1e8 } },
    diaryUnlocked: ['d01'],
    profileUnlocked: [],
    flags: { tutorialDone: true },
    stats: { rouletteSpins: 520, collected: 30000, pendingShards: 2, runEarned: 1e12 },
    settings: { masterVolume: 0.5, bgmVolume: 0.6, seVolume: 0.8, voiceVolume: 0.9, voiceEnabled: true, bgmEnabled: true, seEnabled: true, quality: 'low', vibration: true, debugEnabled: false },
    lastSavedAt: now - 2 * 3600 * 1000,
    createdAt: now - 5 * 86400 * 1000,
  };
}

/** オブジェクト中の有限でない数値のパス */
function nonFinite(o: unknown, path = ''): string[] {
  if (typeof o === 'number') return Number.isFinite(o) ? [] : [`${path}=${o}`];
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => nonFinite(v, `${path}.${k}`));
  return [];
}

let game: Game;
const offs: Array<() => void> = [];
const g = globalThis as { localStorage?: unknown };
const hadStorage = 'localStorage' in g;
const prevStorage = g.localStorage;

beforeEach(() => {
  g.localStorage = memoryStorage();
  store.data = defaultSave();
  store.loadedLastSavedAt = null;
});
afterEach(() => {
  game?.dispose();
  offs.splice(0).forEach((o) => o());
  if (hadStorage) g.localStorage = prevStorage;
  else delete g.localStorage;
});

function boot(waitForUiStart = false): Game {
  store.load();
  game = new Game(mockStage(), mockAudio(), { autoLoop: false, rng: () => 0.5, waitForUiStart });
  game.start();
  return game;
}

describe('old save migration (iteration 1 → 2)', () => {
  it('loads an iteration-1 save without exceptions and without NaN anywhere the HUD reads', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(iter1Save()));
    expect(() => boot()).not.toThrow();
    const d = store.data;
    expect(d.flags.econV2).toBe(true);
    expect(d.coins).toBe(1000);
    expect(d.sugar).toBeGreaterThan(0);
    expect(d.slotStock).toBe(0);
    expect(d.jackpotPool).toBe(0);
    expect(d.missions).toBeTypeOf('object');
    expect(d.outfits).toContain('default');
    expect(d.outfit).toBe('default');
    // 通常強化はリセット、永続強化は残る
    expect(d.upgrades).toEqual({ m_bless: 3, m_purse: 2 });
    game.tick(1500);
    const views = {
      economy: game.getEconomy(),
      derived: game.getDerived(),
      extra: game.getExtra(),
      affection: game.getAffection(),
      rebirth: game.getRebirthPreview(),
      upgrades: game.getUpgrades(),
      missions: game.getMissions(),
      outfits: game.getOutfits(),
      save: store.data,
    };
    expect(nonFinite(views)).toEqual([]);
    expect(JSON.stringify(views.missions.map((m) => m.rewardText))).not.toMatch(/NaN|undefined|Infinity/);
    // 遊べる：投入できる
    const before = d.coins;
    game.requestDrop(0);
    expect(d.coins).toBeLessThan(before);
  });

  it('tolerates null / broken numbers in an old save (Infinity was saved as null)', () => {
    const s = iter1Save() as Record<string, unknown>;
    s.coins = null;
    s.feverGauge = null;
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    boot();
    game.tick(1500);
    expect(nonFinite({ e: game.getEconomy(), d: game.getDerived(), x: game.getExtra() })).toEqual([]);
    expect(store.data.coins).toBeGreaterThanOrEqual(100);
  });
});

describe('reload during slot spin / jackpot', () => {
  it('re-spins the same role after reloading mid-spin (no loss, no re-roll)', () => {
    boot();
    game.tick(2000);
    game.debug.forceSlot('sugarM');
    expect(game.getEconomy().slotBusy).toBe(true);
    const spins = store.data.stats.slotSpins;
    game.save();
    game.dispose();

    const results: string[] = [];
    offs.push(bus.on('slot:result', (p) => results.push(p.resultId)));
    boot();
    expect(store.data.flags.pendingSlot).toBeUndefined();
    game.tick(1300);
    game.tick(SLOT_REACH_MS + 100);
    expect(results).toEqual(['sugarM']);
    expect(store.data.stats.slotSpins).toBe(spins + 1);
  });

  it('re-runs the jackpot draw after reloading mid-jackpot without counting it twice', () => {
    boot();
    game.tick(2000);
    game.debug.forceJackpot(true);
    expect(store.data.stats.jackpotStarts).toBe(1);
    game.save();
    game.dispose();

    const results: boolean[] = [];
    offs.push(bus.on('jackpot:result', (p) => results.push(p.win)));
    boot();
    expect(game.getEconomy().slotBusy).toBe(true);
    game.tick(1300);
    game.tick(JACKPOT_SPIN_MS + 100);
    expect(results.length).toBe(1);
    expect(store.data.stats.jackpotStarts).toBe(1);
    expect(game.getEconomy().slotBusy).toBe(false);
  });

  it('waits for uiStarted() before resuming a pending spin / jackpot (not behind the title)', () => {
    boot();
    game.tick(2000);
    game.debug.forceSlot('sugarS');
    game.save();
    game.dispose();

    const starts: string[] = [];
    offs.push(bus.on('slot:start', (p) => starts.push(p.resultId)));
    boot(true);
    for (let i = 0; i < 5; i++) game.tick(1000);
    expect(starts).toEqual([]);
    expect(store.data.slotStock).toBe(1);
    game.uiStarted();
    game.tick(1300);
    expect(starts).toEqual(['sugarS']);
  });

  it('waits for uiStarted() before re-running a restored jackpot', () => {
    boot();
    game.tick(2000);
    game.debug.forceJackpot(true);
    game.save();
    game.dispose();

    const js: number[] = [];
    offs.push(bus.on('jackpot:start', (p) => js.push(p.pool)));
    boot(true);
    for (let i = 0; i < 5; i++) game.tick(1000);
    expect(js.length).toBe(0);
    expect(game.getEconomy().slotBusy).toBe(true);
    game.uiStarted();
    game.tick(1300);
    expect(js.length).toBe(1);
    expect(store.data.stats.jackpotStarts).toBe(1);
  });
});
