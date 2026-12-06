import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AudioAPI, StageAPI } from '../../src/core/contracts';
import { bus, type GameEvents } from '../../src/core/events';
import { defaultSave, store } from '../../src/core/store';
import type { CoinKind } from '../../src/core/types';
import type { CollectibleDef, DiaryEntry, ProfileEntry, VoiceLine } from '../../src/data/schema';
import { BALANCE, rebirthRequirement } from '../../src/game/balance';
import { Game } from '../../src/game/Game';
import { MISSIONS } from '../../src/game/missions';
import { JACKPOT_SPIN_MS, SLOT_GAP_MS, SLOT_REACH_MS, SLOT_STOCK_MAX } from '../../src/game/slot';
import { BET_TABLE } from '../../src/game/upgrades';

function mockStage() {
  const s = {
    drops: [] as Array<{ x: number; kind: CoinKind }>,
    items: [] as string[],
    fever: false,
    filled: 0,
    coinCount: 100,
    dropCoin(x: number, kind: CoinKind) { s.drops.push({ x, kind }); },
    dropItem(id: string) { s.items.push(id); },
    chucker: null as null | { speed: number; width: number },
    payouts: [] as number[],
    setPusher() {}, setSideGuard() {},
    setChucker(p: { speed: number; width: number }) { s.chucker = p; },
    payout(n: number) { s.payouts.push(n); },
    pickBackdrop() { return null; },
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

  it('collect returns medals (x bet) and special coins give sugar', () => {
    game.start();
    const rewards = record('reward:coins');
    const sugars = record('reward:sugar');
    const before = store.data.coins;
    collect('dream');
    expect(rewards[0].amount).toBe(1);
    expect(store.data.coins).toBe(before + 1);
    expect(sugars.length).toBe(0);
    collect('unicorn');
    expect(rewards[1].amount).toBe(BALANCE.kindMedals.unicorn);
    expect(sugars[0].amount).toBe(BALANCE.kindSugar.unicorn);
    expect(store.data.sugar).toBe(BALANCE.kindSugar.unicorn);
    expect(store.data.totalEarned).toBe(1 + BALANCE.kindMedals.unicorn);
  });

  it('bet: drop costs bet coins and collected coins return bet medals; bet can be lowered', () => {
    store.data.upgrades.bet = 3;
    store.data.coins = 1000;
    game.start();
    expect(game.getEconomy().bet).toBe(BET_TABLE[3]);
    game.requestDrop(0);
    expect(store.data.coins).toBe(1000 - BET_TABLE[3]);
    const rewards = record('reward:coins');
    collect('dream');
    expect(rewards[0].amount).toBe(BET_TABLE[3]);
    expect(game.setBet(1)).toBe(true);
    expect(game.getEconomy().bet).toBe(BET_TABLE[1]);
    expect(game.setBet(4)).toBe(false);
    expect(game.getEconomy().betOptions).toEqual(BET_TABLE.slice(0, 4));
  });

  it('chucker:in → slot stock → slot:start → slot:result, stock capped at 4', () => {
    game.start();
    const stocks = record('slot:stock');
    const starts = record('slot:start');
    const results = record('slot:result');
    for (let i = 0; i < 7; i++) bus.emit('chucker:in', { kind: 'dream', screenX: 1, screenY: 2 });
    expect(starts.length).toBe(1);
    // 1つめは即消化、残り4つが保留（溢れた分は消える）
    expect(store.data.slotStock).toBe(SLOT_STOCK_MAX);
    expect(stocks.at(-1)!.count).toBe(SLOT_STOCK_MAX);
    expect(store.data.stats.chuckerIn).toBe(7);
    expect(starts[0].reels).toHaveLength(3);
    game.tick(SLOT_REACH_MS + 10);
    expect(results.length).toBe(1);
    expect(results[0].resultId).toBe(starts[0].resultId);
    game.tick(SLOT_GAP_MS + 10);
    expect(starts.length).toBe(2);
    expect(store.data.slotStock).toBe(SLOT_STOCK_MAX - 1);
  });

  it('star coin also adds a slot stock', () => {
    game.start();
    const starts = record('slot:start');
    collect('star');
    expect(starts.length).toBe(1);
  });

  it('forced slot roles apply their rewards', () => {
    game.start();
    const results = record('slot:result');
    game.debug.forceSlot('sugarM');
    game.tick(SLOT_REACH_MS + 10);
    expect(results[0].resultId).toBe('sugarM');
    expect(store.data.sugar).toBeGreaterThanOrEqual(12);
    expect(store.data.stats.slotWins).toBe(1);
    game.tick(SLOT_GAP_MS + 10);
    game.debug.forceSlot('coins');
    game.tick(SLOT_REACH_MS + 10);
    expect(stage.payouts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(12);
    game.tick(SLOT_GAP_MS + 10);
    const fs = record('fever:start');
    game.debug.forceSlot('fever');
    game.tick(SLOT_REACH_MS + 10);
    expect(fs.length).toBe(1);
    expect(game.getDerived().inFever).toBe(true);
    // フィーバー中はゲートが大きくなる
    expect(stage.chucker!.width).toBeGreaterThan(1);
  });

  it('jackpot: pool grows with drops; win pays the pool, lose gives sugar', () => {
    store.data.coins = 1000;
    game.start();
    const pools = record('jackpot:pool');
    for (let i = 0; i < 40; i++) game.requestDrop(0);
    game.tick(150);
    expect(store.data.jackpotPool).toBeCloseTo(40 * BALANCE.jackpotPoolPerDrop);
    expect(pools.length).toBeGreaterThan(0);
    const js = record('jackpot:start');
    const jr = record('jackpot:result');
    game.debug.forceSlot('jackpot');
    game.tick(SLOT_REACH_MS + 10);
    expect(js.length).toBe(1);
    expect(js[0].pool).toBe(BALANCE.jackpotSeed); // 種銭で底上げ
    const coinsBefore = store.data.coins;
    game.debug.forceJackpot(true); // 抽選中は無視される
    // 当否を固定するため、抽選中の forcedJackpot はセットしない → 乱数。ここでは結果の整合だけ確認
    game.tick(JACKPOT_SPIN_MS + 10);
    expect(jr.length).toBe(1);
    if (jr[0].win) {
      expect(store.data.stats.jackpotWins).toBe(1);
      expect(stage.payouts.at(-1)).toBeGreaterThan(0);
      expect(store.data.coins + stage.payouts.at(-1)! ).toBeGreaterThanOrEqual(coinsBefore + jr[0].amount);
    } else expect(store.data.sugar).toBeGreaterThan(0);
    game.tick(2000);
    game.debug.forceJackpot(true);
    game.tick(JACKPOT_SPIN_MS + 10);
    expect(jr[1]).toMatchObject({ win: true });
    expect(store.data.jackpotPool).toBe(BALANCE.jackpotSeed);
    game.tick(2000);
    const sugarBefore = store.data.sugar;
    game.debug.forceJackpot(false);
    game.tick(JACKPOT_SPIN_MS + 10);
    expect(jr[2]).toMatchObject({ win: false });
    expect(store.data.sugar).toBe(sugarBefore + BALANCE.jackpotConsolation);
    expect(store.data.stats.jackpotStarts).toBe(3);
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
    const coins = store.data.coins;
    game.tick(1000);
    expect(stage.drops.length).toBeGreaterThan(before);
    expect(store.data.coins).toBe(coins); // フィーバーのコインは無料
    const rewards = record('reward:coins');
    collect('dream');
    expect(rewards[0].amount).toBe(Math.round(1 * 1.5));
    for (let i = 0; i < 80; i++) game.tick(1000);
    expect(fe.length).toBe(1);
    expect(stage.fever).toBe(false);
    expect(audio.bgm.at(-1)).toBe('main');
  });

  it('fever cannot be extended forever by moon coins or slot roles', () => {
    game.start();
    const fe = record('fever:end');
    for (let i = 0; i < 20; i++) collect('moon');
    expect(game.triggerFever()).toBe(true);
    const base = game.getDerived().feverRemainMs;
    // フィーバー中に毎秒つきコインを大量回収し、スロットのフィーバー役も引き続ける
    let elapsed = 0;
    while (fe.length === 0 && elapsed < 600_000) {
      for (let i = 0; i < 10; i++) collect('moon');
      game.debug.forceSlot('fever');
      game.tick(1000);
      elapsed += 1000;
    }
    expect(fe.length).toBe(1);
    // 延長は基本時間の 50% まで（スロット演出時間ぶんの余裕を見る）
    expect(elapsed).toBeLessThanOrEqual(base * 1.5 + 10_000);
  });

  it('debug.forceFever during fever respects the 1.5x cap', () => {
    game.start();
    game.debug.forceFever();
    const base = game.getDerived().feverRemainMs;
    for (let i = 0; i < 5; i++) game.debug.forceFever();
    expect(game.getDerived().feverRemainMs).toBeLessThanOrEqual(base * 1.5 + 1);
    expect(game.getDerived().feverRemainMs).toBeGreaterThan(base);
  });

  it('auto drop spends coins, stops at the reserve and respects board cap', () => {
    store.data.upgrades.orgel = 5;
    store.data.coins = 30;
    game = new Game(stage, audio, { autoLoop: false, rng: seeded(5) });
    game.start();
    game.tick(1000);
    const n = stage.drops.length;
    expect(n).toBeGreaterThan(0);
    expect(store.data.coins).toBe(30 - n);
    for (let i = 0; i < 30; i++) game.tick(1000);
    expect(store.data.coins).toBeGreaterThanOrEqual(BALANCE.autoReserveDrops - 1);
    store.data.coins = 1000;
    const m = stage.drops.length;
    stage.coinCount = 10_000;
    game.tick(5000);
    expect(stage.drops.length).toBe(m);
  });

  it('omake: refills only when the board is settled', () => {
    game.start();
    store.data.coins = 0;
    collect('dream'); // 直前に獲得 → 盤面が動いている
    store.data.coins = 0;
    const empty = record('coins:empty');
    const drops = stage.drops.length;
    game.requestDrop(0);
    expect(empty.length).toBe(0);
    expect(stage.drops.length).toBe(drops);
    game.tick(BALANCE.omakeSettleMs + 10);
    game.requestDrop(0);
    expect(empty.length).toBe(1);
    expect(store.data.coins).toBe(BALANCE.omakeDrops - 1);
    // スロット抽選中もおまけなし
    store.data.coins = 0;
    game.tick(BALANCE.omakeSettleMs + 10);
    game.debug.forceChucker();
    game.requestDrop(0);
    expect(empty.length).toBe(1);
  });

  it('exchange: coins → sugar, keeps a reserve, fails when too few', () => {
    store.data.coins = 1000;
    game.start();
    const eco = game.getEconomy();
    expect(eco.exchangeReserve).toBe(BALANCE.exchangeReserveDrops);
    expect(eco.exchangeMax).toBe(1000 - BALANCE.exchangeReserveDrops);
    const got = game.exchange(500);
    expect(got).toBe(Math.floor(500 / eco.exchangeRate));
    expect(store.data.sugar).toBe(got);
    expect(store.data.coins).toBe(1000 - got * eco.exchangeRate);
    expect(store.data.stats.exchanged).toBe(got * eco.exchangeRate);
    expect(game.exchange(10)).toBe(0);
    game.exchange(1e9);
    expect(store.data.coins).toBeGreaterThanOrEqual(BALANCE.exchangeReserveDrops);
  });

  it('upgrades: bought with sugar, locks, insufficient funds', () => {
    game.start();
    const ups = game.getUpgrades();
    expect(ups.filter((u) => u.currency === 'sugar').length).toBeGreaterThanOrEqual(15);
    expect(ups.find((u) => u.id === 'syrup')!.locked).toBe(true);
    expect(ups.find((u) => u.id === 'm_bless')!.locked).toBe(true);
    expect(ups.find((u) => u.id === 'honey')!.affordable).toBe(false);
    store.data.sugar = 1000;
    const coins = store.data.coins;
    expect(game.getUpgrades().find((u) => u.id === 'honey')!.affordable).toBe(true);
    expect(game.buyUpgrade('honey')).toBe(true);
    expect(store.data.upgrades.honey).toBe(1);
    expect(store.data.coins).toBe(coins); // ゆめコインは減らない
    expect(store.data.sugar).toBeLessThan(1000);
    expect(game.buyUpgrade('bet')).toBe(true);
    expect(game.getEconomy().bet).toBe(BET_TABLE[1]);
    expect(game.buyUpgrade('gate_wide')).toBe(true);
    expect(stage.chucker!.width).toBeGreaterThan(1);
    store.data.sugar = 0;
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
    for (let i = 0; i < 20; i++) collect('heart');
    expect(aff.at(-1)!.level).toBe(1);
    game.tick(1100);
    expect(diaries.map((d) => d.entryId)).toContain('d_aff');
  });

  it('rainbow gives pending shards confirmed by rebirth; rebirth resets coins/sugar/upgrades', () => {
    game.start();
    const shards = record('reward:shards');
    collect('rainbow');
    expect(shards.length).toBe(1);
    expect(game.getRebirthPreview().available).toBe(false);
    store.data.sugar = 100;
    game.buyUpgrade('honey');
    game.debug.addSugar(rebirthRequirement(0));
    const p = game.getRebirthPreview();
    expect(p.available).toBe(true);
    expect(p.shards).toBeGreaterThanOrEqual(BALANCE.rebirthBaseShards + 1);
    const ev = record('rebirth');
    const filled = stage.filled;
    expect(game.rebirth()).toBe(true);
    expect(ev[0].count).toBe(1);
    expect(store.data.moonShards).toBe(p.shards);
    expect(store.data.upgrades.honey).toBeUndefined();
    expect(store.data.coins).toBe(100);
    expect(store.data.sugar).toBe(0);
    expect(store.data.jackpotPool).toBe(0);
    expect(stage.filled).toBe(filled + 1);
    expect(game.getRebirthPreview().available).toBe(false);
    // 永続強化が買える
    expect(game.buyUpgrade('m_bless')).toBe(true);
    expect(store.data.upgrades.m_bless).toBe(1);
  });

  it('can rebirth at least 7 times', () => {
    game.start();
    for (let i = 0; i < 8; i++) {
      game.debug.addSugar(rebirthRequirement(store.data.rebirths));
      expect(game.rebirth()).toBe(true);
    }
    expect(store.data.rebirths).toBe(8);
  });

  it('offline reward (sugar) on start and via time skip', () => {
    store.loadedLastSavedAt = Date.now() - 2 * 3600 * 1000;
    const off = record('offline:reward');
    game.start();
    expect(off.length).toBe(1);
    expect(off[0].seconds).toBeGreaterThanOrEqual(7199);
    expect(store.data.sugar).toBe(off[0].amount);
    game.debug.setTimeSkip(100 * 3600);
    expect(off[1].seconds).toBe(8 * 3600);
  });

  it('missions: complete → claim gives reward once', () => {
    game.start();
    const done = record('mission:complete');
    for (let i = 0; i < 100; i++) game.requestDrop(0), game.tick(10);
    store.data.coins = 100;
    game.tick(1100);
    expect(done.map((d) => d.missionId)).toContain('ms_drop_100');
    const m = game.getMissions().find((x) => x.id === 'ms_drop_100')!;
    expect(m.done).toBe(true);
    expect(m.name).toBeTruthy();
    expect(m.reward.sugar).toBeGreaterThan(0);
    const before = store.data.sugar;
    expect(game.claimMission('ms_drop_100')).toBe(true);
    expect(store.data.sugar).toBe(before + m.reward.sugar);
    expect(game.claimMission('ms_drop_100')).toBe(false);
    expect(game.claimMission('ms_rebirth_7')).toBe(false);
    expect(game.getMissions().length).toBe(MISSIONS.length);
    const g = game.getMissions().find((x) => x.id === 'ms_gate_100')!;
    expect(g.target).toBe(100);
  });

  it('outfits: mission reward unlocks pajama; condition unlocks magical; setOutfit', () => {
    game.start();
    const unl = record('outfit:unlocked');
    const chg = record('outfit:changed');
    expect(game.getOutfits().filter((o) => o.unlocked).map((o) => o.id)).toEqual(['default']);
    expect(game.setOutfit('pajama')).toBe(false);
    store.data.feverCount = 20;
    game.debug.addCoins(1);
    game.tick(1100);
    expect(game.claimMission('ms_fever_20')).toBe(true);
    expect(unl.map((u) => u.outfitId)).toContain('pajama');
    expect(game.setOutfit('pajama')).toBe(true);
    expect(chg[0].outfitId).toBe('pajama');
    expect(store.data.outfit).toBe('pajama');
    store.data.rebirths = 2;
    game.debug.addCoins(1);
    game.tick(1100);
    expect(store.data.outfits).toContain('magical');
    game.debug.unlockAllOutfits();
    expect(game.getOutfits().every((o) => o.unlocked)).toBe(true);
  });

  it('migrates an old save (no sugar): resets normal upgrades, grants sugar, clamps coins', () => {
    const d = defaultSave();
    d.coins = 5e12;
    d.totalDropped = 5000;
    d.totalEarned = 1e10;
    d.rebirths = 1;
    d.upgrades = { honey: 40, spoon: 3, m_bless: 2 };
    delete (d as Partial<typeof d>).flags;
    (d as { flags: Record<string, unknown> }).flags = {};
    store.data = d;
    game.dispose();
    game = new Game(stage, audio, { autoLoop: false, rng: seeded(2), data: { collectibles, diary, profile, voiceLines } });
    game.start();
    expect(store.data.flags.econV2).toBe(true);
    expect(store.data.upgrades).toEqual({ m_bless: 2 });
    expect(store.data.sugar).toBeGreaterThan(1000);
    expect(store.data.coins).toBe(1000);
    // 2回目の起動では何もしない
    const sugar = store.data.sugar;
    game.dispose();
    game = new Game(stage, audio, { autoLoop: false, rng: seeded(2), data: { collectibles, diary, profile, voiceLines } });
    game.start();
    expect(store.data.sugar).toBe(sugar);
  });

  it('new voice triggers stay silent without data', () => {
    game.start();
    const says = record('chara:say');
    game.tick(8000);
    expect(game.say('slotWin' as never)).toBe(false);
    game.debug.forceSlot('sugarS');
    game.tick(SLOT_REACH_MS + 10);
    expect(says.length).toBe(0);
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
