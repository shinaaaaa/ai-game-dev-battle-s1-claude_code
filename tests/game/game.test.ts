import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AudioAPI, StageAPI } from '../../src/core/contracts';
import { bus, type GameEvents } from '../../src/core/events';
import { defaultSave, store } from '../../src/core/store';
import type { CoinKind } from '../../src/core/types';
import type { CollectibleDef, DiaryEntry, ProfileEntry, VoiceLine } from '../../src/data/schema';
import { BALANCE, rebirthRequirement } from '../../src/game/balance';
import { Game } from '../../src/game/Game';
import { ROULETTE_SPIN_MS } from '../../src/game/roulette';

function mockStage() {
  const s = {
    drops: [] as Array<{ x: number; kind: CoinKind }>,
    items: [] as string[],
    fever: false,
    filled: 0,
    coinCount: 100,
    dropCoin(x: number, kind: CoinKind) { s.drops.push({ x, kind }); },
    dropItem(id: string) { s.items.push(id); },
    setPusher() {}, setSideGuard() {},
    setFever(on: boolean) { s.fever = on; },
    setQuality() {}, setPaused() {},
    getCoinCount() { return s.coinCount; },
    screenToDropX() { return 0; },
    getSnapshot() { return { coins: [], items: [] }; },
    restoreSnapshot() {},
    fillInitialBoard() { s.filled++; },
    async init() {},
  };
  return s as typeof s & StageAPI;
}

function mockAudio() {
  const a = { se: [] as string[], bgm: [] as string[], voice: [] as string[],
    async unlock() {}, playSe(id: string) { a.se.push(id); }, playBgm(id: string) { a.bgm.push(id); },
    stopBgm() {}, playVoice(id: string) { a.voice.push(id); }, applySettings() {} };
  return a as typeof a & AudioAPI;
}

/** 決定的な疑似乱数 */
function seeded(seed = 1) {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
}

const collectibles: CollectibleDef[] = [
  { id: 'it_a', name: 'A', category: 'sweets', rarity: 1, icon: '', shape: 'macaron', color: '#fff', flavor: '', appearCondition: { type: 'always' } },
];
const diary: DiaryEntry[] = [
  { id: 'd_first', dateLabel: '', title: '', body: '', hint: '', unlock: { type: 'item', itemId: 'it_a' } },
  { id: 'd_aff', dateLabel: '', title: '', body: '', hint: '', unlock: { type: 'affection', value: 5 } },
];
const profile: ProfileEntry[] = [{ id: 'p_a', label: '', value: '', unlock: { type: 'always' } }];
const voiceLines: VoiceLine[] = [
  { id: 'v_tap_01', trigger: 'tap', text: 'tap!', expression: 'smile' },
  { id: 'v_collectBig_01', trigger: 'collectBig', text: 'big', expression: 'joy' },
];

function record<K extends keyof GameEvents>(type: K) {
  const list: GameEvents[K][] = [];
  const off = bus.on(type, (p) => list.push(p));
  offs.push(off);
  return list;
}
let offs: Array<() => void> = [];
let game: Game;
let stage: ReturnType<typeof mockStage>;
let audio: ReturnType<typeof mockAudio>;

beforeEach(() => {
  store.data = defaultSave();
  store.loadedLastSavedAt = null;
  stage = mockStage();
  audio = mockAudio();
  game = new Game(stage, audio, { autoLoop: false, rng: seeded(7), data: { collectibles, diary, profile, voiceLines } });
});
afterEach(() => {
  game.dispose();
  offs.forEach((o) => o());
  offs = [];
});

const collect = (kind: CoinKind) => bus.emit('coin:collected', { kind, screenX: 10, screenY: 20 });

describe('Game', () => {
  it('start fills board, plays bgm and unlocks always-profile', () => {
    const prof = record('profile:unlocked');
    game.start();
    expect(stage.filled).toBe(1);
    expect(audio.bgm).toContain('main');
    expect(prof.map((p) => p.entryId)).toEqual(['p_a']);
  });

  it('requestDrop spends coins and drops; omake refills at zero', () => {
    game.start();
    game.requestDrop(0);
    expect(store.data.coins).toBe(BALANCE.startCoins - 1);
    expect(stage.drops.length).toBe(1);
    store.data.coins = 0;
    const empty = record('coins:empty');
    game.requestDrop(0.5);
    expect(empty.length).toBe(1);
    expect(stage.drops.length).toBe(2);
    expect(store.data.coins).toBeGreaterThan(0);
  });

  it('multi drop scatters coins', () => {
    store.data.upgrades.spoon = 2;
    game = new Game(stage, audio, { autoLoop: false, rng: seeded(3) });
    game.start();
    game.requestDrop(0);
    const xs = stage.drops.map((d) => d.x);
    expect(xs.length).toBe(3);
    expect(new Set(xs).size).toBe(3);
  });

  it('collect adds value and emits reward', () => {
    game.start();
    const rewards = record('reward:coins');
    const before = store.data.coins;
    collect('dream');
    expect(rewards[0].amount).toBe(BALANCE.baseCoinValue);
    expect(store.data.coins).toBe(before + BALANCE.baseCoinValue);
    collect('unicorn');
    expect(rewards[1].amount).toBe(BALANCE.baseCoinValue * BALANCE.kindValue.unicorn);
  });

  it('star coin runs roulette start → result', () => {
    game.start();
    const starts = record('roulette:start');
    const results = record('roulette:result');
    collect('star');
    collect('star');
    expect(starts.length).toBe(1);
    game.tick(ROULETTE_SPIN_MS + 10);
    expect(results.length).toBe(1);
    game.tick(500);
    expect(starts.length).toBe(2);
    game.tick(ROULETTE_SPIN_MS + 10);
    expect(results.length).toBe(2);
  });

  it('moon fills gauge; fever start/end with free drops and bgm switch', () => {
    game.start();
    const fs = record('fever:start');
    const fe = record('fever:end');
    for (let i = 0; i < 20; i++) collect('moon');
    expect(game.getDerived().feverReady).toBe(true);
    expect(game.triggerFever()).toBe(true);
    expect(game.triggerFever()).toBe(false);
    expect(stage.fever).toBe(true);
    expect(audio.bgm.at(-1)).toBe('fever');
    expect(fs.length).toBe(1);
    const before = stage.drops.length;
    game.tick(1000);
    expect(stage.drops.length).toBeGreaterThan(before);
    // フィーバー中は獲得倍率UP
    const rewards = record('reward:coins');
    collect('dream');
    expect(rewards[0].amount).toBe(BALANCE.baseCoinValue * 3);
    for (let i = 0; i < 80; i++) game.tick(1000);
    expect(fe.length).toBe(1);
    expect(stage.fever).toBe(false);
    expect(audio.bgm.at(-1)).toBe('main');
  });

  it('auto drop respects board coin cap', () => {
    store.data.upgrades.orgel = 5;
    game = new Game(stage, audio, { autoLoop: false, rng: seeded(5) });
    game.start();
    game.tick(1000);
    const n = stage.drops.length;
    expect(n).toBeGreaterThan(0);
    stage.coinCount = 10_000;
    game.tick(5000);
    expect(stage.drops.length).toBe(n);
  });

  it('upgrades: buy, lock, insufficient funds', () => {
    game.start();
    const ups = game.getUpgrades();
    expect(ups.filter((u) => u.currency === 'coins').length).toBeGreaterThanOrEqual(10);
    expect(ups.find((u) => u.id === 'syrup')!.locked).toBe(true);
    expect(ups.find((u) => u.id === 'm_bless')!.locked).toBe(true);
    const honey = ups.find((u) => u.id === 'honey')!;
    expect(honey.affordable).toBe(true);
    expect(game.buyUpgrade('honey')).toBe(true);
    expect(store.data.upgrades.honey).toBe(1);
    expect(game.getDerived().coinValue).toBeGreaterThan(BALANCE.baseCoinValue);
    store.data.coins = 0;
    expect(game.buyUpgrade('honey')).toBe(false);
    expect(game.buyUpgrade('syrup')).toBe(false);
    expect(game.buyUpgrade('nope')).toBe(false);
  });

  it('items: drop uses fixtures, collection:new on first, diary unlock', () => {
    game.start();
    const news = record('collection:new');
    const diaries = record('diary:unlocked');
    bus.emit('item:collected', { itemId: 'it_a', screenX: 0, screenY: 0 });
    bus.emit('item:collected', { itemId: 'it_a', screenX: 0, screenY: 0 });
    expect(news.length).toBe(1);
    expect(store.data.collection.it_a.count).toBe(2);
    game.tick(1100);
    expect(diaries.map((d) => d.entryId)).toContain('d_first');
  });

  it('hearts raise affection level and unlock affection diary', () => {
    game.start();
    const aff = record('affection:changed');
    const diaries = record('diary:unlocked');
    for (let i = 0; i < 5; i++) collect('heart');
    expect(aff.at(-1)!.level).toBe(1);
    game.tick(1100);
    expect(diaries.map((d) => d.entryId)).toContain('d_aff');
  });

  it('rainbow gives pending shards confirmed by rebirth; rebirth resets coins/upgrades', () => {
    game.start();
    const shards = record('reward:shards');
    collect('rainbow');
    expect(shards.length).toBe(1);
    expect(game.getRebirthPreview().available).toBe(false);
    game.buyUpgrade('honey');
    game.debug.addCoins(rebirthRequirement(0));
    const p = game.getRebirthPreview();
    expect(p.available).toBe(true);
    expect(p.shards).toBe(BALANCE.rebirthBaseShards + 1);
    const ev = record('rebirth');
    const filled = stage.filled;
    expect(game.rebirth()).toBe(true);
    expect(ev[0].count).toBe(1);
    expect(store.data.moonShards).toBe(p.shards);
    expect(store.data.upgrades.honey).toBeUndefined();
    expect(store.data.coins).toBe(100);
    expect(stage.filled).toBe(filled + 1);
    expect(game.getRebirthPreview().available).toBe(false);
    // 永続強化が買える
    expect(game.buyUpgrade('m_bless')).toBe(true);
    expect(store.data.upgrades.m_bless).toBe(1);
  });

  it('can rebirth at least 7 times', () => {
    game.start();
    for (let i = 0; i < 8; i++) {
      game.debug.addCoins(rebirthRequirement(store.data.rebirths));
      expect(game.rebirth()).toBe(true);
    }
    expect(store.data.rebirths).toBe(8);
  });

  it('offline reward on start and via time skip', () => {
    store.loadedLastSavedAt = Date.now() - 2 * 3600 * 1000;
    const off = record('offline:reward');
    game.start();
    expect(off.length).toBe(1);
    expect(off[0].seconds).toBeGreaterThanOrEqual(7199);
    game.debug.setTimeSkip(100 * 3600);
    expect(off[1].seconds).toBe(8 * 3600);
  });

  it('chara:say: tap immediate with voice; cooldown for normal triggers', () => {
    game.start();
    const says = record('chara:say');
    game.talkToChara();
    game.talkToChara();
    expect(says.filter((s) => s.lineId === 'v_tap_01').length).toBe(2);
    expect(audio.voice).toContain('v_tap_01');
    game.tick(8000);
    expect(game.say('collectBig')).toBe(true);
    expect(game.say('collectBig')).toBe(false);
    game.tick(8000);
    expect(game.say('collectBig')).toBe(true);
  });

  it('idle line after 30s without input (fallback when no data)', () => {
    game.start();
    const says = record('chara:say');
    game.tick(31_000);
    // フィクスチャに idle 行がないので何も喋らない（落ちない）
    expect(says.length).toBe(0);
  });

  it('state:changed is throttled', () => {
    game.start();
    const st = record('state:changed');
    for (let i = 0; i < 50; i++) collect('dream');
    expect(st.length).toBe(0);
    game.tick(150);
    expect(st.length).toBe(1);
    game.tick(16);
    expect(st.length).toBe(1);
  });

  it('debug helpers', () => {
    game.start();
    game.debug.forceFever();
    expect(game.getDerived().inFever).toBe(true);
    game.debug.unlockAll();
    expect(store.data.diaryUnlocked).toEqual(expect.arrayContaining(['d_first', 'd_aff']));
    expect(game.getUpgrades().every((u) => !u.locked)).toBe(true);
    game.debug.maxAffection();
    expect(store.data.affection).toBeGreaterThanOrEqual(250);
    game.debug.dropSpecial('rainbow');
    expect(stage.drops.at(-1)!.kind).toBe('rainbow');
    game.resetAll();
    expect(store.data.coins).toBe(BALANCE.startCoins);
    expect(game.getDerived().inFever).toBe(false);
  });
  it('fever survives save → reload (resumes with remaining time)', () => {
    game.start();
    game.debug.forceFever();
    game.tick(3000);
    game.save();
    const remain = store.data.stats.feverRemainMs ?? 0;
    expect(remain).toBeGreaterThan(5000);
    game.dispose();
    // リロード相当：同じセーブで新しい Game を起動
    const stage2 = mockStage();
    const audio2 = mockAudio();
    const fs = record('fever:start');
    game = new Game(stage2, audio2, { autoLoop: false, rng: seeded(3), data: { collectibles, diary, profile, voiceLines } });
    game.start();
    expect(game.getDerived().inFever).toBe(true);
    expect(stage2.fever).toBe(true);
    expect(fs[0].durationMs).toBe(remain);
    const count = store.data.feverCount;
    game.tick(remain + 100);
    expect(game.getDerived().inFever).toBe(false);
    expect(store.data.feverCount).toBe(count);
    game.save();
    expect(store.data.stats.feverRemainMs).toBe(0);
  });
});
