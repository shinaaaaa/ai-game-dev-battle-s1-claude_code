import type { UnlockCondition } from '../data/schema';
import { formatDuration, formatMult, formatNumber, formatPercent } from './format';

/**
 * アップグレード定義（純粋データ＋計算式）。
 * - currency 'sugar'  : 通常強化（スターシュガーで購入。転生でリセット）
 * - currency 'shards' : 月のかけらによる永続強化（id は m_ で始まる）
 * コストは指数（base * growth^level）、効果は乗算的に伸びるよう設計。
 */

export type UpgradeId =
  // 通常強化（スターシュガー）
  | 'honey' | 'bet' | 'spoon' | 'orgel' | 'oven' | 'gate_wide' | 'gate_slow' | 'syrup' | 'clover' | 'cards'
  | 'pot' | 'moonkey' | 'lamp' | 'hourglass' | 'gear' | 'cream' | 'fence' | 'sensor' | 'pillow'
  // 永続強化（月のかけら）
  | 'm_bless' | 'm_purse' | 'm_orgel' | 'm_star' | 'm_seed' | 'm_pillow' | 'm_vessel' | 'm_ribbon'
  | 'm_gate' | 'm_pot' | 'm_oven' | 'm_luck';

/**
 * ベット表：1回の投入で消費するゆめコインの枚数＝払い戻し倍率。
 * index = bet 強化レベル。ハイリスク・ハイリターン（残機の減りも速い）。
 */
export const BET_TABLE: readonly number[] = [
  1, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800,
  1200, 2000, 3000, 5000, 8000, 12000, 20000, 30000, 50000, 80000,
  120000, 200000, 300000, 500000, 800000, 1200000, 2000000, 3000000, 5000000, 8000000,
  12000000, 20000000, 30000000, 50000000, 80000000, 120000000, 200000000, 300000000, 500000000,
];

export interface UpgradeDef {
  id: UpgradeId;
  currency: 'sugar' | 'shards';
  name: string;
  description: string;
  icon: string;
  maxLevel: number;
  baseCost: number;
  growth: number;
  /** レベル → 効果値 */
  effect(level: number): number;
  /** 効果値の表示 */
  format(value: number): string;
  unlock?: UnlockCondition;
  unlockHint?: string;
}

/** 有効数字3桁に丸めて「きれいな数字」にする */
export function niceRound(v: number): number {
  if (v < 100) return Math.ceil(v);
  const mag = Math.pow(10, Math.floor(Math.log10(v)) - 2);
  return Math.ceil(v / mag) * mag;
}

export function upgradeCost(def: UpgradeDef, level: number): number {
  return niceRound(def.baseCost * Math.pow(def.growth, level));
}

const x = (v: number) => formatMult(v);

export const UPGRADES: readonly UpgradeDef[] = [
  // ───────── 通常強化（スターシュガー） ─────────
  {
    id: 'honey', currency: 'sugar', icon: '🍯',
    name: 'ゆめのはちみつ',
    description: 'スターシュガーの獲得量がアップ（両替・スロット・とくべつなコイン）。25レベルごとに2倍のボーナス。',
    maxLevel: 200, baseCost: 15, growth: 1.22,
    effect: (lv) => (1 + 0.15 * lv) * Math.pow(2, Math.floor(lv / 25)),
    format: x,
  },
  {
    id: 'bet', currency: 'sugar', icon: '🪙',
    name: 'ほしのおさら（ベット）',
    description: '1回の投入で使うゆめコインと、払い戻し・シュガーの倍率がセットで上がる。ハイリスク・ハイリターン！ベットはあとから下げられるよ。',
    maxLevel: BET_TABLE.length - 1, baseCost: 50, growth: 3.0,
    effect: (lv) => BET_TABLE[Math.max(0, Math.min(BET_TABLE.length - 1, lv))],
    format: (v) => `${formatNumber(v)}まいがけ`,
  },
  {
    id: 'orgel', currency: 'sugar', icon: '🎶',
    name: 'ねむねむオルゴール',
    description: 'オルゴールが鳴るあいだ、自動でコインを投入してくれる（オート投入）。ゆめコインはつかうけど、残りが少なくなると止まって残機を守るよ。',
    maxLevel: 20, baseCost: 60, growth: 1.75,
    effect: (lv) => (lv <= 0 ? 0 : 0.4 + 0.15 * (lv - 1)),
    format: (v) => (v <= 0 ? 'なし' : `${v.toFixed(2)}かい/秒`),
  },
  {
    id: 'oven', currency: 'sugar', icon: '🧁',
    name: 'おかし工房のオーブン',
    description: 'ゆめコインをスターシュガーに両替するレートがよくなる。',
    maxLevel: 15, baseCost: 50, growth: 1.9,
    effect: (lv) => Math.max(6, Math.round(25 * Math.pow(0.91, lv))),
    format: (v) => `${v}まい→1`,
  },
  {
    id: 'gate_wide', currency: 'sugar', icon: '🌠',
    name: 'ほしのゲートひろげ',
    description: 'ほしのゲート（入賞口）が広くなって、入りやすくなる。',
    maxLevel: 12, baseCost: 30, growth: 2.0,
    effect: (lv) => 1 + 0.05 * lv,
    format: x,
  },
  {
    id: 'syrup', currency: 'sugar', icon: '🧪',
    name: 'きらきらシロップ',
    description: 'ほし・つき・ハートなど、とくべつなコインがでやすくなる。',
    maxLevel: 20, baseCost: 80, growth: 1.85,
    effect: (lv) => 1 + 0.12 * lv,
    format: x,
    unlock: { type: 'stat', key: 'dropped', value: 200 },
    unlockHint: 'コインを 200まい 投入すると解放',
  },
  {
    id: 'clover', currency: 'sugar', icon: '🍀',
    name: 'よつばのクローバー',
    description: 'ほしうらないスロットが当たりやすくなる。',
    maxLevel: 15, baseCost: 120, growth: 1.95,
    effect: (lv) => 1 + 0.06 * lv,
    format: x,
    unlock: { type: 'stat', key: 'chuckerIn', value: 10 },
    unlockHint: 'ほしのゲートに 10かい 入れると解放',
  },
  {
    id: 'cards', currency: 'sugar', icon: '🔮',
    name: 'ほしうらないカード',
    description: 'スロットの当たりでもらえるごほうびがふえる。',
    maxLevel: 25, baseCost: 200, growth: 1.8,
    effect: (lv) => 1 + 0.15 * lv,
    format: x,
    unlock: { type: 'stat', key: 'slotWins', value: 10 },
    unlockHint: 'スロットで 10かい 当たると解放',
  },
  {
    id: 'lamp', currency: 'sugar', icon: '🪔',
    name: 'つきあかりランプ',
    description: 'スターシャワーのゲージがたまりやすくなる。',
    maxLevel: 15, baseCost: 150, growth: 1.9,
    effect: (lv) => 1 + 0.1 * lv,
    format: x,
    unlock: { type: 'feverCount', value: 1 },
    unlockHint: 'はじめてのスターシャワーで解放',
  },
  {
    id: 'gear', currency: 'sugar', icon: '⚙️',
    name: 'くるくるゼンマイ',
    description: 'プッシャーの動きがはやくなる。',
    maxLevel: 10, baseCost: 100, growth: 2.3,
    effect: (lv) => 1 + 0.06 * lv,
    format: x,
    unlock: { type: 'stat', key: 'dropped', value: 500 },
    unlockHint: 'コインを 500まい 投入すると解放',
  },
  {
    id: 'pot', currency: 'sugar', icon: '🫙',
    name: 'ムーンジャックポットのつぼ',
    description: 'ジャックポットプールが貯まりやすくなる。',
    maxLevel: 20, baseCost: 300, growth: 1.85,
    effect: (lv) => 1 + 0.15 * lv,
    format: x,
    unlock: { type: 'stat', key: 'slotSpins', value: 60 },
    unlockHint: 'スロットを 60かい まわすと解放',
  },
  {
    id: 'hourglass', currency: 'sugar', icon: '⏳',
    name: 'ながれぼしの砂時計',
    description: 'スターシャワー（フィーバー）がながく続く。',
    maxLevel: 15, baseCost: 400, growth: 2.0,
    effect: (lv) => 10 + 1.5 * lv,
    format: (v) => `${v}秒`,
    unlock: { type: 'feverCount', value: 3 },
    unlockHint: 'スターシャワー 3かいで解放',
  },
  {
    id: 'cream', currency: 'sugar', icon: '🍦',
    name: 'のびのびクリーム',
    description: 'プッシャーがぐーんと前までのびて、たくさん押し出す。',
    maxLevel: 10, baseCost: 250, growth: 2.4,
    effect: (lv) => 1 + 0.05 * lv,
    format: x,
    unlock: { type: 'stat', key: 'dropped', value: 1500 },
    unlockHint: 'コインを 1500まい 投入すると解放',
  },
  {
    id: 'spoon', currency: 'sugar', icon: '🥄',
    name: 'ほしのスプーン',
    description: '1回のタップでおとせるコインの枚数がふえる（使うゆめコインもふえるよ）。',
    maxLevel: 3, baseCost: 600, growth: 10,
    effect: (lv) => 1 + lv,
    format: (v) => `${v}まい`,
    unlock: { type: 'stat', key: 'dropped', value: 3000 },
    unlockHint: 'コインを 3000まい 投入すると解放',
  },
  {
    id: 'fence', currency: 'sugar', icon: '🍭',
    name: 'わたあめフェンス',
    description: 'ふわふわの壁で、横からこぼれるコインをへらす。',
    maxLevel: 5, baseCost: 800, growth: 4,
    effect: (lv) => lv / 5,
    format: (v) => (v <= 0 ? 'なし' : formatPercent(v)),
    unlock: { type: 'stat', key: 'dropped', value: 5000 },
    unlockHint: 'コインを 5000まい 投入すると解放',
  },
  {
    id: 'sensor', currency: 'sugar', icon: '🧭',
    name: 'たからものコンパス',
    description: 'スイーツや思い出の品が盤面にあらわれやすくなる。',
    maxLevel: 16, baseCost: 500, growth: 2.0,
    effect: (lv) => 0.012 + 0.003 * lv,
    format: formatPercent,
    unlock: { type: 'collectionCount', value: 5 },
    unlockHint: 'たからもの 5しゅるいで解放',
  },
  {
    id: 'pillow', currency: 'sugar', icon: '🛏️',
    name: 'おやすみまくら',
    description: 'おでかけ中（オフライン）にミルティが集めてくれるスターシュガーがふえる。',
    maxLevel: 14, baseCost: 1000, growth: 2.2,
    effect: (lv) => 0.3 + 0.05 * lv,
    format: formatPercent,
    unlock: { type: 'stat', key: 'dropped', value: 8000 },
    unlockHint: 'コインを 8000まい 投入すると解放',
  },
  {
    id: 'gate_slow', currency: 'sugar', icon: '🐌',
    name: 'のんびりゲート',
    description: 'ほしのゲートがゆっくり動いて、ねらいやすくなる。',
    maxLevel: 10, baseCost: 2000, growth: 2.2,
    effect: (lv) => 1 - 0.04 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 1 },
    unlockHint: 'はじめての「月の満ち欠け」で解放',
  },
  {
    id: 'moonkey', currency: 'sugar', icon: '🗝️',
    name: 'ムーンキー',
    description: 'ムーンジャックポット抽選の当選確率がアップ。',
    maxLevel: 15, baseCost: 5000, growth: 2.1,
    effect: (lv) => 0.3 + 0.03 * lv,
    format: formatPercent,
    unlock: { type: 'rebirths', value: 2 },
    unlockHint: '「月の満ち欠け」2かいで解放',
  },

  // ───────── 永続強化（月のかけら） ─────────
  {
    id: 'm_bless', currency: 'shards', icon: '🌕',
    name: 'つきのめぐみ',
    description: 'スターシュガーの獲得量がずっとアップ。',
    maxLevel: 100, baseCost: 1, growth: 1.5,
    effect: (lv) => (1 + 0.3 * lv) * Math.pow(1.06, lv),
    format: x,
  },
  {
    id: 'm_purse', currency: 'shards', icon: '👛',
    name: 'ゆりかごのコインぶくろ',
    description: '月の満ち欠けのあと、さいしょから持っているゆめコインがふえる。',
    maxLevel: 8, baseCost: 2, growth: 2.0,
    effect: (lv) => 100 * Math.pow(3, lv),
    format: (v) => `${formatNumber(v)}まい`,
  },
  {
    id: 'm_orgel', currency: 'shards', icon: '🎼',
    name: 'ゆめみるオルゴール',
    description: 'オート投入がずっとはやくなる。Lv1からは強化なしでもオート投入が動くよ。',
    maxLevel: 20, baseCost: 2, growth: 1.7,
    effect: (lv) => 1 + 0.15 * lv,
    format: x,
  },
  {
    id: 'm_star', currency: 'shards', icon: '💫',
    name: 'ほしのしずく',
    description: 'とくべつなコインがずっとでやすくなる。',
    maxLevel: 15, baseCost: 3, growth: 1.8,
    effect: (lv) => 1 + 0.08 * lv,
    format: x,
  },
  {
    id: 'm_seed', currency: 'shards', icon: '🌠',
    name: 'ながれぼしのたね',
    description: 'スターシャワー中の獲得倍率がずっとアップ。',
    maxLevel: 14, baseCost: 3, growth: 1.75,
    effect: (lv) => 1.5 + 0.25 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 2 },
    unlockHint: '「月の満ち欠け」2かいで解放',
  },
  {
    id: 'm_pillow', currency: 'shards', icon: '☁️',
    name: 'ゆめのまくら',
    description: 'オフライン報酬をためておける時間がのびる。',
    maxLevel: 8, baseCost: 2, growth: 1.8,
    effect: (lv) => 8 + 2 * lv,
    format: (v) => formatDuration(v * 3600),
    unlock: { type: 'rebirths', value: 2 },
    unlockHint: '「月の満ち欠け」2かいで解放',
  },
  {
    id: 'm_vessel', currency: 'shards', icon: '🏺',
    name: 'つきのうつわ',
    description: '月の満ち欠けでもらえる月のかけらがふえる。',
    maxLevel: 20, baseCost: 5, growth: 1.9,
    effect: (lv) => 1 + 0.2 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 3 },
    unlockHint: '「月の満ち欠け」3かいで解放',
  },
  {
    id: 'm_gate', currency: 'shards', icon: '🌉',
    name: 'ほしのアーチ',
    description: 'ほしのゲートがずっと広くなる。',
    maxLevel: 6, baseCost: 6, growth: 2.0,
    effect: (lv) => 1 + 0.05 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 3 },
    unlockHint: '「月の満ち欠け」3かいで解放',
  },
  {
    id: 'm_ribbon', currency: 'shards', icon: '🎀',
    name: 'しろいリボン',
    description: 'ミルティとなかよくなりやすくなる。……どこかで見たことがあるリボン。',
    maxLevel: 8, baseCost: 4, growth: 2,
    effect: (lv) => 1 + 0.25 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 4 },
    unlockHint: '「月の満ち欠け」4かいで解放',
  },
  {
    id: 'm_pot', currency: 'shards', icon: '🏮',
    name: 'まんげつのつぼ',
    description: 'ジャックポットプールがずっと貯まりやすくなる。',
    maxLevel: 10, baseCost: 8, growth: 1.9,
    effect: (lv) => 1 + 0.2 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 4 },
    unlockHint: '「月の満ち欠け」4かいで解放',
  },
  {
    id: 'm_oven', currency: 'shards', icon: '🥐',
    name: 'つきのパンがま',
    description: '両替でもらえるスターシュガーがずっとふえる。',
    maxLevel: 10, baseCost: 10, growth: 2.0,
    effect: (lv) => 1 + 0.1 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 5 },
    unlockHint: '「月の満ち欠け」5かいで解放',
  },
  {
    id: 'm_luck', currency: 'shards', icon: '🌈',
    name: 'にじのおまもり',
    description: 'スロットとムーンジャックポットが、ずっと当たりやすくなる。',
    maxLevel: 10, baseCost: 12, growth: 2.1,
    effect: (lv) => 1 + 0.04 * lv,
    format: x,
    unlock: { type: 'rebirths', value: 6 },
    unlockHint: '「月の満ち欠け」6かいで解放',
  },
];

export const UPGRADE_MAP: Readonly<Record<UpgradeId, UpgradeDef>> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
) as Record<UpgradeId, UpgradeDef>;

export function isPermanent(id: string): boolean {
  return id.startsWith('m_');
}

/** レベル表から効果値を引く（未知IDは0扱い） */
export function effectOf(levels: Record<string, number>, id: UpgradeId): number {
  const def = UPGRADE_MAP[id];
  return def.effect(Math.min(def.maxLevel, levels[id] ?? 0));
}

export function effectText(def: UpgradeDef, level: number): string {
  const cur = def.format(def.effect(level));
  if (level >= def.maxLevel) return `${cur}（MAX）`;
  return `${cur} → ${def.format(def.effect(level + 1))}`;
}
