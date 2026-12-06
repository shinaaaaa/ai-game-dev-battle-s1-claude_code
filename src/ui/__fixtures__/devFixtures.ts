/**
 * 開発時のみ（?uifixture）。UIの見た目確認用ダミーデータ。本番ビルドには含まれない。
 * 本物の game / data が揃ったら不要。
 */
import type { GameAPI, UpgradeView } from '../../core/contracts';
import { bus } from '../../core/events';
import { store } from '../../core/store';
import { COLLECTIBLES, DIARY, MISSION_TEXTS, PROFILE } from '../../data';

export function installUiFixtures(game: GameAPI, refresh: () => void): void {
  if (!COLLECTIBLES.length) {
    const cats = ['sweets', 'star', 'memento', 'unicorn', 'moon'] as const;
    const icons = ['🍰', '🧁', '🍬', '⭐', '🌟', '🎀', '✉️', '🔑', '🦄', '🌙', '🍮', '🍭', '💌', '🐚', '🌈', '🍩'];
    const names = ['いちごマカロン', 'ゆめみカップケーキ', 'ほしあめ', 'こぐま座のかけら', 'まいごの一番星', '片方だけのリボン', '書きかけの手紙', 'ちいさな銀の鍵', 'ユニコーンのたてがみ', '三日月クッキー', 'まどろみプリン', 'にじいろキャンディ', 'だれかへの手紙', '夜明けいろの貝殻', 'にじの橋のかけら', 'ほしふるドーナツ'];
    icons.forEach((ic, i) => {
      COLLECTIBLES.push({
        id: `fx_item_${i}`,
        name: names[i],
        category: cats[i % cats.length],
        rarity: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
        icon: ic,
        shape: 'macaron',
        color: ['#ffb7d5', '#c9b6ff', '#b5f0e0', '#b8dcff', '#fff3a8'][i % 5],
        flavor: 'ふわふわの夢でできている。ひとくち食べると、ずっと昔にきいた子守唄を思い出す…気がする。',
        appearCondition: { type: 'always' },
      });
    });
    for (let i = 0; i < 9; i++) store.data.collection[`fx_item_${i}`] = { count: (i * 7) % 13 + 1, firstAt: Date.now() - i * 86400000 };
  }
  if (!DIARY.length) {
    for (let i = 0; i < 6; i++) {
      DIARY.push({
        id: `fx_d${i}`,
        dateLabel: `？月${i + 3}日 くもり`,
        title: ['はじめてのおきゃくさま', 'しろいリボン', '月がかけている理由', 'ゆめのしずく', 'なまえを呼ぶ声', '夜明けのまえに'][i],
        body: 'きょうも おみせに だれかが きてくれた。\nコインを おとす音って、なんだか あったかい。\n\nでも、ふとしたときに 思うの。ミルティは いつから ここに いるんだっけ？',
        unlock: { type: 'always' },
        hint: `ゆめコインを ${(i + 1) * 1000} まい あつめる`,
      });
    }
    store.data.diaryUnlocked = ['fx_d0', 'fx_d1', 'fx_d2'];
  }
  if (!PROFILE.length) {
    const rows: Array<[string, string]> = [
      ['たんじょうび', '？月？日（おぼえていない）'],
      ['すきなもの', 'ほしあめ・ふわふわのもの・おきゃくさまの笑顔'],
      ['にがてなもの', '夜明けの鐘の音'],
      ['とくぎ', 'まほうのメレンゲを100回あわだてる'],
      ['たからもの', '白いリボン'],
      ['ひみつ', '？？？'],
    ];
    rows.forEach(([l, v], i) => PROFILE.push({ id: `fx_p${i}`, label: l, value: v, unlock: { type: 'always' } }));
    store.data.profileUnlocked = ['fx_p0', 'fx_p1', 'fx_p2'];
  }

  // 実データがある場合：一部を入手済み・解放済みにする
  if (!Object.keys(store.data.collection).length) {
    COLLECTIBLES.forEach((c, i) => {
      if (i % 3 !== 2) store.data.collection[c.id] = { count: (i * 7) % 13 + 1, firstAt: Date.now() - i * 86400000 };
    });
  }
  if (!store.data.diaryUnlocked.length) store.data.diaryUnlocked = DIARY.slice(0, 5).map((d) => d.id);
  if (!store.data.profileUnlocked.length) store.data.profileUnlocked = PROFILE.slice(0, 6).map((p) => p.id);
  if (!store.data.affection) store.data.affection = 35;
  if (!store.data.moonShards) store.data.moonShards = 12;

  installIter2Fixtures(game);

  // 本物の Game が動いているなら、ロジックは差し替えない（データ解放と所持数だけ）
  if (game.getUpgrades().length > 0) {
    store.data.coins = Math.max(store.data.coins, 123456);
    store.data.affection = Math.max(store.data.affection, 35);
    (window as any).__ui = { ...(window as any).__ui, bus, store };
    bus.emit('state:changed', {});
    refresh();
    return;
  }

  // 疑似アップグレード（Game がスタブのときだけ）
  const defs = [
    { id: 'value', name: 'ゆめの重さ', description: 'コイン1まいの価値があがる', icon: '🪙', currency: 'sugar' as const, base: 50, max: 50 },
    { id: 'multi', name: 'ふたごの流れ星', description: '一度にでるコインがふえる', icon: '🌠', currency: 'sugar' as const, base: 300, max: 10 },
    { id: 'auto', name: 'おてつだいユニコーン', description: '自動でコインを投入してくれる', icon: '🦄', currency: 'sugar' as const, base: 1000, max: 30 },
    { id: 'guard', name: 'わたあめガード', description: '横から落ちにくくなる', icon: '☁️', currency: 'sugar' as const, base: 5000, max: 5 },
    { id: 'secret', name: 'ひみつのレシピ', description: '？？？', icon: '📜', currency: 'sugar' as const, base: 1e6, max: 1, locked: true },
    { id: 'moonvalue', name: '満月のめぐみ', description: 'すべての獲得量が永続アップ', icon: '🌕', currency: 'shards' as const, base: 1, max: 20 },
  ];
  const g = game as any;
  let inFever = false;
  let feverEnd = 0;
  const cost = (d: (typeof defs)[number]) => Math.floor(d.base * Math.pow(1.6, store.data.upgrades[d.id] ?? 0));
  g.getUpgrades = (): UpgradeView[] =>
    defs.map((d) => {
      const lv = store.data.upgrades[d.id] ?? 0;
      const c = cost(d);
      const wallet = d.currency === 'sugar' ? store.data.coins : store.data.moonShards;
      return {
        id: d.id, name: d.name, description: d.description, icon: d.icon, level: lv, maxLevel: d.max, cost: c,
        currency: d.currency, affordable: wallet >= c, effectText: `x${(1 + lv * 0.5).toFixed(1)} → x${(1.5 + lv * 0.5).toFixed(1)}`,
        locked: !!d.locked, unlockHint: d.locked ? '日記を3ページよむ' : undefined,
      };
    });
  g.buyUpgrade = (id: string) => {
    const d = defs.find((x) => x.id === id)!;
    const c = cost(d);
    const key = d.currency === 'sugar' ? 'coins' : 'moonShards';
    if (store.data[key] < c) return false;
    store.data[key] -= c;
    store.data.upgrades[id] = (store.data.upgrades[id] ?? 0) + 1;
    bus.emit('upgrade:bought', { id, level: store.data.upgrades[id] });
    bus.emit('state:changed', {});
    return true;
  };
  g.getRebirthPreview = () => ({ available: store.data.coins > 1e5, shards: Math.floor(Math.sqrt(store.data.coins / 1000)), requirement: '累計 10万ゆめコインで 月が満ちるよ' });
  g.rebirth = () => {
    store.data.rebirths++;
    store.data.moonShards += 5;
    store.data.coins = 100;
    bus.emit('rebirth', { count: store.data.rebirths });
    bus.emit('state:changed', {});
    return true;
  };
  g.getDerived = () => ({
    coinValue: 10, autoDropPerSec: 2, specialRate: 0.05,
    feverReady: store.data.feverGauge >= 1 && !inFever, inFever, feverRemainMs: Math.max(0, feverEnd - performance.now()),
  });
  g.triggerFever = () => {
    if (store.data.feverGauge < 1 || inFever) return false;
    inFever = true;
    feverEnd = performance.now() + 8000;
    store.data.feverGauge = 0;
    bus.emit('fever:start', { durationMs: 8000 });
    setTimeout(() => {
      inFever = false;
      bus.emit('fever:end', {});
    }, 8000);
    return true;
  };
  const lines = ['ぽわっと、いっちゃお！', 'きょうも きてくれて ありがとう♪', 'コインの音って、ゆめの音がするんだよ', 'えへへ、ほめられると ちょうしにのっちゃう！'];
  let li = 0;
  g.talkToChara = () => bus.emit('chara:say', { lineId: 'x', text: lines[li++ % lines.length], expression: ['smile', 'joy', 'wink', 'shy'][li % 4] });
  store.data.coins = Math.max(store.data.coins, 123456);
  store.data.feverGauge = 0.65;
  (window as any).__ui = { ...(window as any).__ui, bus, store };
  refresh();
}

/** 第2イテレーション：シュガーなどを見た目確認用に少し持たせる（API は本物を使う） */
function installIter2Fixtures(_game: GameAPI): void {
  const d = store.data;
  if (!d.sugar) d.sugar = 240;
  if (!d.outfits.includes('pajama')) d.outfits.push('pajama');
  // ベット選択を見られるように（Game.start() の recompute で反映）
  d.upgrades.bet = Math.max(d.upgrades.bet ?? 0, 3);
  // おねがいごと：いくつか達成済み・受け取り済みに
  const ms = Object.keys(MISSION_TEXTS);
  ms.slice(0, 3).forEach((id) => (d.missions[id] = d.missions[id] ?? { done: true, claimed: false }));
  ms.slice(3, 5).forEach((id) => (d.missions[id] = d.missions[id] ?? { done: true, claimed: true }));
}
