import type { UnlockCondition } from '../data/schema';
import { formatDuration, formatMult, formatNumber, formatPercent } from './format';

/**
 * アップグレード定義（純粋データ＋計算式）。
 * - currency 'sugar'  : 通常強化（スターシュガー）（転生でリセット）
 * - currency 'shards' : 月のかけらによる永続強化（id は m_ で始まる）
 * コストは指数（base * growth^level）、効果は乗算的に伸びるよう設計。
 */

export type UpgradeId =
  | 'honey' | 'spoon' | 'orgel' | 'gear' | 'cream' | 'fence' | 'syrup'
  | 'lamp' | 'hourglass' | 'cards' | 'sensor' | 'pillow'
  | 'm_bless' | 'm_purse' | 'm_orgel' | 'm_star' | 'm_seed' | 'm_pillow' | 'm_vessel' | 'm_ribbon';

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
  // ───────── 通常強化（ゆめコイン） ─────────
  {
    id: 'honey', currency: 'sugar', icon: '🍯',
    name: 'ゆめのはちみつ',
    description: 'ゆめコインにとろ～りはちみつ。コインの価値がアップ！10レベルごとに2倍のボーナス。',
    maxLevel: 500, baseCost: 50, growth: 1.33,
    effect: (lv) => (1 + 0.4 * lv) * Math.pow(2, Math.floor(lv / 10)),
    format: x,
  },
  {
    id: 'spoon', currency: 'sugar', icon: '🥄',
    name: 'ほしのスプーン',
    description: '1回のタップでおとせるコインの枚数がふえるよ。',
    maxLevel: 6, baseCost: 250, growth: 7,
    effect: (lv) => 1 + lv,
    format: (v) => `${v}まい`,
  },
  {
    id: 'orgel', currency: 'sugar', icon: '🎶',
    name: 'ねむねむオルゴール',
    description: 'オルゴールが鳴るあいだ、無料のコインが自動でおちてくる（オートドロップ）。',
    maxLevel: 25, baseCost: 90, growth: 1.7,
    effect: (lv) => (lv <= 0 ? 0 : 0.5 + 0.3 * (lv - 1)),
    format: (v) => (v <= 0 ? 'なし' : `${v.toFixed(1)}まい/秒`),
  },
  {
    id: 'gear', currency: 'sugar', icon: '⚙️',
    name: 'くるくるゼンマイ',
    description: 'スターシュガー・プッシャーの動きがはやくなる。',
    maxLevel: 10, baseCost: 200, growth: 2.3,
    effect: (lv) => 1 + 0.08 * lv,
    format: x,
  },
  {
    id: 'syrup', currency: 'sugar', icon: '🧪',
    name: 'きらきらシロップ',
    description: 'ほし・つき・ハートなど、とくべつなコインがでやすくなる。',
    maxLevel: 25, baseCost: 250, growth: 1.85,
    effect: (lv) => 1 + 0.12 * lv,
    format: x,
    unlock: { type: 'totalEarned', value: 300 },
    unlockHint: 'るいけい 300 ゆめコインで解放',
  },
  {
    id: 'cream', currency: 'sugar', icon: '🍦',
    name: 'のびのびクリーム',
    description: 'プッシャーがぐーんと前までのびて、たくさん押し出す。',
    maxLevel: 10, baseCost: 400, growth: 2.4,
    effect: (lv) => 1 + 0.06 * lv,
    format: x,
    unlock: { type: 'totalEarned', value: 1000 },
    unlockHint: 'るいけい 1000 ゆめコインで解放',
  },
  {
    id: 'lamp', currency: 'sugar', icon: '🪔',
    name: 'つきあかりランプ',
    description: 'スターシャワーのゲージがたまりやすくなる。',
    maxLevel: 15, baseCost: 600, growth: 1.9,
    effect: (lv) => 1 + 0.1 * lv,
    format: x,
    unlock: { type: 'totalEarned', value: 1500 },
    unlockHint: 'るいけい 1500 ゆめコインで解放',
  },
  {
    id: 'fence', currency: 'sugar', icon: '🍭',
    name: 'わたあめフェンス',
    description: 'ふわふわの壁で、横からこぼれるコインをへらす。',
    maxLevel: 5, baseCost: 800, growth: 4,
    effect: (lv) => lv / 5,
    format: (v) => (v <= 0 ? 'なし' : formatPercent(v)),
    unlock: { type: 'totalEarned', value: 2500 },
    unlockHint: 'るいけい 2500 ゆめコインで解放',
  },
  {
    id: 'hourglass', currency: 'sugar', icon: '⏳',
    name: 'ながれぼしの砂時計',
    description: 'スターシャワー（フィーバー）がながく続く。',
    maxLevel: 20, baseCost: 1500, growth: 2.0,
    effect: (lv) => 12 + 2 * lv,
    format: (v) => `${v}秒`,
    unlock: { type: 'totalEarned', value: 4000 },
    unlockHint: 'るいけい 4000 ゆめコインで解放',
  },
  {
    id: 'cards', currency: 'sugar', icon: '🔮',
    name: 'ほしうらないカード',
    description: 'ほしコインのルーレットでもらえるごほうびがふえる。',
    maxLevel: 30, baseCost: 2500, growth: 1.8,
    effect: (lv) => 1 + 0.2 * lv,
    format: x,
    unlock: { type: 'totalEarned', value: 6000 },
    unlockHint: 'るいけい 6000 ゆめコインで解放',
  },
  {
    id: 'sensor', currency: 'sugar', icon: '🧭',
    name: 'たからものコンパス',
    description: 'スイーツや思い出の品が盤面にあらわれやすくなる。',
    maxLevel: 16, baseCost: 3000, growth: 2.0,
    effect: (lv) => 0.02 + 0.005 * lv,
    format: formatPercent,
    unlock: { type: 'totalEarned', value: 10000 },
    unlockHint: 'るいけい 1万 ゆめコインで解放',
  },
  {
    id: 'pillow', currency: 'sugar', icon: '🛏️',
    name: 'おやすみまくら',
    description: 'おでかけ中（オフライン）にミルティが集めてくれるコインがふえる。',
    maxLevel: 14, baseCost: 8000, growth: 2.2,
    effect: (lv) => 0.3 + 0.05 * lv,
    format: formatPercent,
    unlock: { type: 'totalEarned', value: 30000 },
    unlockHint: 'るいけい 3万 ゆめコインで解放',
  },

  // ───────── 永続強化（月のかけら） ─────────
  {
    id: 'm_bless', currency: 'shards', icon: '🌕',
    name: 'つきのめぐみ',
    description: 'すべてのゆめコインの獲得量がずっとアップ。',
    maxLevel: 100, baseCost: 1, growth: 1.55,
    effect: (lv) => (1 + 0.5 * lv) * Math.pow(1.1, lv),
    format: x,
  },
  {
    id: 'm_purse', currency: 'shards', icon: '👛',
    name: 'ゆりかごのコインぶくろ',
    description: '月の満ち欠けのあと、さいしょから持っているコインがふえる。',
    maxLevel: 8, baseCost: 2, growth: 2.2,
    effect: (lv) => 100 * Math.pow(10, lv),
    format: (v) => `${formatNumber(v)}まい`,
  },
  {
    id: 'm_orgel', currency: 'shards', icon: '🎼',
    name: 'ゆめみるオルゴール',
    description: 'オートドロップがずっとはやくなる。Lv1からは強化なしでもオートドロップが動くよ。',
    maxLevel: 20, baseCost: 2, growth: 1.7,
    effect: (lv) => 1 + 0.15 * lv,
    format: x,
  },
  {
    id: 'm_star', currency: 'shards', icon: '💫',
    name: 'ほしのしずく',
    description: 'とくべつなコインがずっとでやすくなる。',
    maxLevel: 15, baseCost: 3, growth: 1.8,
    effect: (lv) => 1 + 0.1 * lv,
    format: x,
  },
  {
    id: 'm_seed', currency: 'shards', icon: '🌠',
    name: 'ながれぼしのたね',
    description: 'スターシャワー中の獲得倍率がずっとアップ。',
    maxLevel: 14, baseCost: 3, growth: 1.75,
    effect: (lv) => 3 + 0.5 * lv,
    format: x,
  },
  {
    id: 'm_pillow', currency: 'shards', icon: '☁️',
    name: 'ゆめのまくら',
    description: 'オフライン報酬をためておける時間がのびる。',
    maxLevel: 8, baseCost: 2, growth: 1.8,
    effect: (lv) => 8 + 2 * lv,
    format: (v) => formatDuration(v * 3600),
  },
  {
    id: 'm_vessel', currency: 'shards', icon: '🏺',
    name: 'つきのうつわ',
    description: '月の満ち欠けでもらえる月のかけらがふえる。',
    maxLevel: 20, baseCost: 5, growth: 1.9,
    effect: (lv) => 1 + 0.2 * lv,
    format: x,
  },
  {
    id: 'm_ribbon', currency: 'shards', icon: '🎀',
    name: 'しろいリボン',
    description: 'ミルティとなかよくなりやすくなる。……どこかで見たことがあるリボン。',
    maxLevel: 8, baseCost: 4, growth: 2,
    effect: (lv) => 1 + 0.25 * lv,
    format: x,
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
