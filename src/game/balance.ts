import type { CoinKind, SaveData } from '../core/types';
import { affectionLevel } from './unlock';
import { BET_TABLE, effectOf, type UpgradeId } from './upgrades';

/**
 * 経済バランスの定数（調整はここに集約）。
 *
 * ■ 通貨
 *  - ゆめコイン（coins）: 投入用メダル＝残機。1回の投入で「ベット」枚を消費し、
 *    手前に落ちたコインは「種類別の枚数 × ベット」枚のメダルとして戻る。
 *  - スターシュガー（sugar）: 強化用。特殊コイン・スロット・ジャックポット・両替などで得る。
 *    量は「シュガー単位」＝ ベット × はちみつ × めぐみ（× フィーバー倍率）で決まる。
 *  - 月のかけら（moonShards）: 永続強化用。
 */
export const BALANCE = {
  startCoins: 100,
  /** 種類別の払い戻し枚数（× ベット） */
  kindMedals: { dream: 1, star: 1, moon: 1, heart: 1, unicorn: 5, rainbow: 2 } as Record<CoinKind, number>,
  /** 種類別のシュガー（× シュガー単位） */
  kindSugar: { dream: 0, star: 1, moon: 1, heart: 1, unicorn: 3, rainbow: 5 } as Record<CoinKind, number>,
  /** 特殊コイン出現率（投入1枚あたり） */
  baseSpecialRate: 0.05,
  maxSpecialRate: 0.4,
  /** 特殊コイン内の内訳 */
  specialWeights: { star: 30, moon: 22, heart: 26, unicorn: 16, rainbow: 6 } as Record<Exclude<CoinKind, 'dream'>, number>,
  /** フィーバーゲージ上昇量（0..1） */
  gaugePerDream: 0.0012,
  gaugePerSpecial: 0.006,
  gaugePerMoon: 0.06,
  /** 投入量が多いほどゲージ効率を下げる。基準枚数/秒と指数 */
  gaugeDilutionBase: 3,
  gaugeDilutionExp: 0.8,
  /** フィーバー中の無料コイン降下（枚/秒）と特殊率倍率 */
  feverDropsPerSec: 5,
  feverSpecialMult: 2,
  /** フィーバー中のゲート幅倍率（演出＋入賞しやすさ） */
  feverGateWidth: 1.4,
  /** 盤面コイン数の上限目安（これを超えるとオート/無料投入を控える） */
  autoCoinCap: 210,
  freeCoinCap: 240,
  /** 無料コイン（払い出し等）キューの放出速度 */
  freeQueuePerSec: 14,

  /** ── ミルティのおまけ ── 投入できないときの補充（× 解放済み最大ベット）。 */
  omakeDrops: 15,
  /** 盤面が「動いている」とみなす直近の獲得からの時間（この間はおまけを出さない） */
  omakeSettleMs: 2500,
  /** ── オート投入 ── 残りがベット×この枚数を下回ると止まる（残機を壊さない） */
  autoReserveDrops: 10,
  /** ── 両替 ── 両替後もベット×この枚数は手元に残す（おまけ目的の空両替を防ぐ） */
  exchangeReserveDrops: 15,

  /** ── ジャックポット ── 投入1回（× ベット）あたりのプール加算 */
  jackpotPoolPerDrop: 0.25,
  /** 当選／リセット後のプールの種銭（× ベット） */
  jackpotSeed: 100,
  /** 盤面に実体で放出する最大枚数（残りは直接加算） */
  jackpotPhysicalMax: 120,
  /** はずれの残念賞（× シュガー単位） */
  jackpotConsolation: 25,
  jackpotWinMax: 0.85,

  /** ── 転生（月の満ち欠け）── この夜（ラン）に集めたスターシュガーで判定（表は REBIRTH_REQUIREMENTS） */
  rebirthRequirement: 2.5e5,
  /** 表の範囲を超えた後、転生ごとに必要額が何倍になるか */
  rebirthRequirementGrowth: 40,
  rebirthBaseShards: 3,
  rebirthPassivePerCount: 0.1,

  /** ── オフライン ── 報酬はスターシュガー */
  offlineMinSeconds: 60,
  /** オート未強化でも放置中にミルティが回してくれる回数/秒 */
  offlineBaseAutoRate: 0.2,
  affectionPerHeart: 0.25,
  /** なかよし度による全シュガー獲得ボーナス（1レベルあたり。しきい値 0/5/20/60/250/1500/5000/12000 で最大 +35%） */
  affectionValueBonus: 0.05,
  /** シミュレーション・オフライン用：手前落下期待値とゲート入賞率（物理の近似） */
  simCollectRatio: 0.8,
  simGateRate: 0.12,
} as const;

export interface Stats {
  /** 現在のベット（1回の投入で消費する枚数＝払い戻し倍率） */
  bet: number;
  betLevel: number;
  betMaxLevel: number;
  /** はちみつ×めぐみ×なかよし（ベットを含まないシュガー倍率） */
  sugarMult: number;
  /** シュガー単位（ベット × sugarMult） */
  sugarUnit: number;
  globalMult: number;
  perTap: number;
  autoRate: number;       // 回/秒
  specialRate: number;    // フィーバー補正なし
  feverMult: number;
  feverDurationMs: number;
  gaugeMult: number;
  slotLuck: number;
  slotRewardMult: number;
  jackpotWinRate: number;
  poolRate: number;
  /** 両替レート：ゆめコイン何枚でシュガー1（× sugarMult × exchangeMult） */
  exchangeRate: number;
  exchangeMult: number;
  chuckerWidth: number;
  chuckerSpeed: number;
  itemRate: number;
  offlineEff: number;
  offlineCapHours: number;
  pusherSpeed: number;
  pusherStroke: number;
  sideGuard: number;
  shardMult: number;
  affectionMult: number;
  /** ミルティのおしゃべり頻度（発話クールダウンの割り算） */
  talkRate: number;
  /** ミッション報酬の倍率 */
  missionRewardMult: number;
  /** 特殊コイン内のユニコーンの重み倍率 */
  unicornWeight: number;
}

export type StatsInput = Pick<SaveData, 'upgrades' | 'rebirths' | 'affection'> & {
  flags?: SaveData['flags'];
  /** そろえたコレクションセットの ID（src/data/sets.ts） */
  completedSets?: readonly string[];
};

/**
 * コレクションセットのボーナス（そろえると小さな効果。テキストは src/data/sets.ts の bonusText）。
 * stat 名 → 倍率。未知のセット ID は効果なし。
 */
export const SET_BONUSES: Readonly<Record<string, Partial<Record<SetBonusStat, number>>>> = {
  set_macaron: { sugarMult: 1.05 },
  set_showcase: { itemRate: 1.15 },
  set_constellation: { chuckerWidth: 1.05 },
  set_fortune: { slotLuck: 1.05 },
  set_white_room: { affectionMult: 1.2 },
  set_promise: { shardMult: 1.1 },
  set_picturebook: { talkRate: 1.4 },
  set_bedtime: { offlineEff: 1.15 },
  set_postoffice: { missionReward: 1.2 },
  set_unicorn: { unicornWeight: 1.5 },
  set_workshop: { exchangeMult: 1.1 },
  set_moon: { poolRate: 1.15 },
  set_dawn: { globalMult: 1.05 },
};

export type SetBonusStat =
  | 'sugarMult' | 'globalMult' | 'itemRate' | 'chuckerWidth' | 'slotLuck' | 'affectionMult' | 'shardMult'
  | 'talkRate' | 'offlineEff' | 'missionReward' | 'unicornWeight' | 'exchangeMult' | 'poolRate';

function setBonus(sets: readonly string[] | undefined, key: SetBonusStat): number {
  let m = 1;
  if (!sets) return m;
  for (const id of sets) m *= SET_BONUSES[id]?.[key] ?? 1;
  return m;
}

/** 選択中のベットレベル（未選択なら解放済み最大） */
export function selectedBetLevel(d: StatsInput): number {
  const max = Math.min(BET_TABLE.length - 1, d.upgrades['bet'] ?? 0);
  const sel = d.flags?.betLevel;
  if (typeof sel !== 'number' || !Number.isFinite(sel)) return max;
  return Math.max(0, Math.min(max, Math.floor(sel)));
}

export function computeStats(d: StatsInput): Stats {
  const L = d.upgrades;
  const e = (id: UpgradeId) => effectOf(L, id);
  const affLv = affectionLevel(d.affection);
  const sb = (k: SetBonusStat) => setBonus(d.completedSets, k);
  const globalMult =
    sb('globalMult') *
    e('m_bless') *
    (1 + BALANCE.rebirthPassivePerCount * d.rebirths) *
    (1 + BALANCE.affectionValueBonus * affLv);
  const sugarMult = e('honey') * globalMult * sb('sugarMult');
  const betMaxLevel = Math.min(BET_TABLE.length - 1, L['bet'] ?? 0);
  const betLevel = selectedBetLevel(d);
  const bet = BET_TABLE[betLevel];

  // オート投入：通常強化 Lv0 でも永続 m_orgel Lv1 以上なら Lv1 相当で動く
  let baseAuto = e('orgel');
  if (baseAuto <= 0 && (L['m_orgel'] ?? 0) > 0) baseAuto = 0.4;
  const autoRate = baseAuto * e('m_orgel');

  const specialRate = Math.min(BALANCE.maxSpecialRate, BALANCE.baseSpecialRate * e('syrup') * e('m_star'));
  const perTap = e('spoon');

  return {
    bet,
    betLevel,
    betMaxLevel,
    sugarMult,
    sugarUnit: bet * sugarMult,
    globalMult,
    perTap,
    autoRate,
    specialRate,
    feverMult: e('m_seed'),
    feverDurationMs: e('hourglass') * 1000,
    gaugeMult: e('lamp') / Math.pow(Math.max(1, (2.5 * perTap + autoRate) / BALANCE.gaugeDilutionBase), BALANCE.gaugeDilutionExp),
    slotLuck: e('clover') * e('m_luck') * sb('slotLuck'),
    slotRewardMult: e('cards'),
    jackpotWinRate: Math.min(BALANCE.jackpotWinMax, e('moonkey') * e('m_luck')),
    poolRate: e('pot') * e('m_pot') * sb('poolRate'),
    exchangeRate: e('oven'),
    exchangeMult: e('m_oven') * sb('exchangeMult'),
    chuckerWidth: e('gate_wide') * e('m_gate') * sb('chuckerWidth'),
    chuckerSpeed: e('gate_slow'),
    itemRate: e('sensor') * sb('itemRate'),
    offlineEff: e('pillow') * sb('offlineEff'),
    offlineCapHours: e('m_pillow'),
    pusherSpeed: e('gear'),
    pusherStroke: e('cream'),
    sideGuard: e('fence'),
    shardMult: e('m_vessel') * sb('shardMult'),
    affectionMult: e('m_ribbon') * sb('affectionMult'),
    talkRate: sb('talkRate'),
    missionRewardMult: sb('missionReward'),
    unicornWeight: sb('unicornWeight'),
  };
}

/** 種類別の払い戻し枚数（ベット・フィーバー倍率適用後、整数） */
export function medalReward(kind: CoinKind, stats: Stats, inFever: boolean): number {
  const v = BALANCE.kindMedals[kind] * stats.bet * (inFever ? stats.feverMult : 1);
  return Math.max(1, Math.round(v));
}

/** 種類別のスターシュガー（0 もありうる） */
export function sugarReward(kind: CoinKind, stats: Stats, inFever: boolean): number {
  const base = BALANCE.kindSugar[kind];
  if (base <= 0) return 0;
  return Math.max(1, Math.round(base * stats.sugarUnit * (inFever ? stats.feverMult : 1)));
}

/** 両替：coins 枚でもらえるスターシュガー */
export function exchangeSugar(coins: number, stats: Stats): number {
  if (coins <= 0) return 0;
  return Math.floor((coins / stats.exchangeRate) * stats.sugarMult * stats.exchangeMult);
}

/** 両替に必要な最小枚数（シュガー1以上になる枚数） */
export function exchangeMinCoins(stats: Stats): number {
  return Math.ceil(stats.exchangeRate / (stats.sugarMult * stats.exchangeMult));
}

/** ゲート入賞率の近似（シミュレーション・オフライン用） */
export function estimatedGateRate(stats: Stats): number {
  return BALANCE.simGateRate * (1 + 0.8 * (stats.chuckerWidth - 1)) * (1 + 0.5 * (1 - stats.chuckerSpeed));
}

type Rng = () => number;

/** 投入コインの種類を抽選 */
export function rollCoinKind(specialRate: number, rng: Rng = Math.random, unicornWeight = 1): CoinKind {
  if (rng() >= specialRate) return 'dream';
  return pickSpecialKind(rng, unicornWeight);
}

export function pickSpecialKind(rng: Rng = Math.random, unicornWeight = 1): Exclude<CoinKind, 'dream'> {
  const w = { ...BALANCE.specialWeights, unicorn: BALANCE.specialWeights.unicorn * unicornWeight };
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (const [k, v] of Object.entries(w) as [Exclude<CoinKind, 'dream'>, number][]) {
    if ((r -= v) < 0) return k;
  }
  return 'star';
}

/**
 * 各回の転生に必要な「この夜に集めたスターシュガー」。
 * tests/game/sim.ts のシミュレーションで、1回目 約75分・以降 100→200分 と少しずつ長くなるよう校正した値。
 */
export const REBIRTH_REQUIREMENTS: readonly number[] = [2.5e5, 2e10, 1.5e12, 1.2e13, 4.5e13, 1.2e14, 2.5e14, 4.5e14];

/** n 回目（0始まり＝これまでの転生回数）の転生に必要な、このラン中に集めたスターシュガー */
export function rebirthRequirement(rebirths: number): number {
  const r = Math.max(0, Math.floor(rebirths));
  const T = REBIRTH_REQUIREMENTS;
  if (r < T.length) return T[r];
  return T[T.length - 1] * Math.pow(BALANCE.rebirthRequirementGrowth, r - T.length + 1);
}

/** 転生で得られる月のかけら（ラン中のシュガー獲得から計算。にじコイン分は別途加算） */
export function rebirthShards(runSugar: number, rebirths = 0, shardMult = 1): number {
  const req = rebirthRequirement(rebirths);
  if (runSugar < req) return 0;
  const base = BALANCE.rebirthBaseShards + rebirths;
  return Math.floor(base * Math.sqrt(runSugar / req) * shardMult);
}

/**
 * 1回の投入あたりのスターシュガー期待値（シュガー単位あたり）。
 * オフライン報酬の計算に使う（ゲート入賞→スロット、特殊コイン）。
 */
export function sugarPerDropEstimate(stats: Stats): number {
  const w = BALANCE.specialWeights;
  const wt = Object.values(w).reduce((a, b) => a + b, 0);
  let avgSpecialSugar = 0;
  for (const [k, v] of Object.entries(w) as [Exclude<CoinKind, 'dream'>, number][]) avgSpecialSugar += (v / wt) * BALANCE.kindSugar[k];
  const special = BALANCE.simCollectRatio * stats.specialRate * avgSpecialSugar;
  // スロット：シュガー役の期待値（ざっくり）
  const slot = estimatedGateRate(stats) * 0.6 * stats.slotLuck * stats.slotRewardMult;
  return special + slot;
}

/** オフライン報酬（スターシュガー） */
export function offlineReward(elapsedSeconds: number, stats: Stats): { amount: number; seconds: number } {
  const seconds = Math.max(0, Math.min(elapsedSeconds, stats.offlineCapHours * 3600));
  const rate = Math.max(stats.autoRate, BALANCE.offlineBaseAutoRate);
  const amount = Math.floor(rate * seconds * sugarPerDropEstimate(stats) * stats.sugarUnit * stats.offlineEff);
  return { amount, seconds: Math.floor(seconds) };
}
