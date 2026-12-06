import {
  BALANCE, computeStats, estimatedGateRate, exchangeSugar, rebirthRequirement, rebirthShards,
} from '../../src/game/balance';
import { SLOT_PARAMS, SLOT_STOCK_MAX, averageSpinMs, pickSlotRole } from '../../src/game/slot';
import { evaluateCondition } from '../../src/game/unlock';
import { BET_TABLE, UPGRADES, upgradeCost } from '../../src/game/upgrades';

/**
 * 経済シミュレーション（物理は確率モデルで近似）。
 * - 投入1枚あたりの手前落下期待値 0.8（押し出し強化で少し上がる）
 * - ゲート入賞率 12%（ゲート強化で上がる）
 * - スロット・フィーバー・ジャックポットは乱数（シード固定）で抽選
 * - プレイヤーは「ベット×40枚以上あるときだけベットを上げる」「残機に余裕があれば両替」
 *   「一番安い強化から買う」という素朴な戦略
 */
export interface SimOptions {
  seconds: number;
  /** 手動の投入回数/秒 */
  tapsPerSec: number;
  rebirths?: number;
  permLevels?: Record<string, number>;
  stopAtRebirth?: boolean;
  seed?: number;
  /** 開始時のゆめコイン */
  startCoins?: number;
}

export interface Snapshot {
  t: number;
  coins: number;
  sugarEarned: number;
  totalEarned: number;
  dropped: number;
  chuckerIn: number;
  slotSpins: number;
  slotWins: number;
  jackpotStarts: number;
  jackpotWins: number;
  fevers: number;
  bet: number;
  omake: number;
  upgradesBought: number;
  collected: number;
  /** 盤面にあらわれたたからもの（アイテム）の数 */
  items: number;
  /** なかよしポイント */
  affection: number;
  /** にじコインの回収数（≒月のかけら） */
  rainbows: number;
}

export interface SimResult {
  purchasesAt: number[];
  timeToRebirth: number | null;
  runSugar: number;
  /** 60 秒ごとの記録 */
  timeline: Snapshot[];
  final: Snapshot;
  minCoinsAfter5min: number;
}

function seeded(seed = 1) {
  let x = seed >>> 0 || 1;
  return () => {
    // xorshift32
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

export function simulate(o: SimOptions): SimResult {
  const rng = seeded(o.seed ?? 12345);
  const d = {
    upgrades: { ...(o.permLevels ?? {}) } as Record<string, number>,
    rebirths: o.rebirths ?? 0,
    affection: 0,
    flags: { betLevel: 0 } as Record<string, number>,
  };
  let coins = o.startCoins ?? BALANCE.startCoins;
  let sugar = 0;
  let runSugar = 0;
  let pool = 0;
  let gauge = 0;
  let feverLeft = 0;
  let stock = 0;
  let spinLeft = 0; // 現在のスピン残り秒
  const st = {
    totalEarned: 0, dropped: 0, chuckerIn: 0, slotSpins: 0, slotWins: 0, jackpotStarts: 0, jackpotWins: 0,
    fevers: 0, omake: 0, upgradesBought: 0, collected: 0, items: 0, rainbows: 0,
  };
  const res: SimResult = { purchasesAt: [], timeToRebirth: null, runSugar: 0, timeline: [], final: null as unknown as Snapshot, minCoinsAfter5min: Infinity };
  const w = BALANCE.specialWeights;
  const wt = Object.values(w).reduce((a, b) => a + b, 0);
  let avgMedal = 0;
  let avgSugar = 0;
  for (const [k, v] of Object.entries(w) as [keyof typeof w, number][]) {
    avgMedal += (v / wt) * BALANCE.kindMedals[k];
    avgSugar += (v / wt) * BALANCE.kindSugar[k];
  }
  const gainSugar = (n: number) => {
    sugar += n;
    runSugar += n;
  };
  const snap = (t: number, s: ReturnType<typeof computeStats>): Snapshot => ({
    t, coins, sugarEarned: runSugar, bet: s.bet, affection: d.affection, ...st,
  });

  for (let t = 1; t <= o.seconds; t++) {
    const s = computeStats(d);
    const B = s.bet;
    const inFever = feverLeft > 0;
    const fm = inFever ? s.feverMult : 1;

    // ── 投入 ──
    let paid = 0;
    const tapWant = o.tapsPerSec * s.perTap;
    if (coins < B) {
      // ミルティのおまけ（盤面が落ち着いていれば）
      if (stock <= 0 && spinLeft <= 0 && !inFever) {
        coins += BALANCE.omakeDrops * BET_TABLE[s.betMaxLevel];
        st.omake++;
      }
    }
    const tapAfford = Math.min(tapWant, Math.floor(coins / B));
    paid += tapAfford;
    coins -= tapAfford * B;
    if (s.autoRate > 0 && coins >= BALANCE.autoReserveDrops * B) {
      paid += s.autoRate;
      coins -= s.autoRate * B;
    }
    st.dropped += paid;
    pool += paid * B * BALANCE.jackpotPoolPerDrop * s.poolRate;
    const free = inFever ? BALANCE.feverDropsPerSec : 0;
    const drops = paid + free;

    // ── 獲得 ──
    const cr = BALANCE.simCollectRatio * (1 + 0.15 * (s.pusherSpeed - 1) + 0.2 * (s.pusherStroke - 1) + 0.04 * s.sideGuard);
    const collected = drops * cr;
    st.collected += collected;
    const sr = Math.min(BALANCE.maxSpecialRate, s.specialRate * (inFever ? BALANCE.feverSpecialMult : 1));
    const medals = collected * B * (1 - sr + sr * avgMedal) * fm;
    coins += medals;
    st.totalEarned += medals;
    gainSugar(collected * sr * avgSugar * s.sugarUnit * fm);

    // ── ゲート → スロット ──
    const gate = estimatedGateRate(s) * (inFever ? 1 + 0.8 * (BALANCE.feverGateWidth - 1) : 1);
    const entries = drops * gate + collected * sr * (w.star / wt);
    st.chuckerIn += entries;
    stock = Math.min(SLOT_STOCK_MAX, stock + entries);
    let budget = 1;
    const spinSec = averageSpinMs(s.slotLuck) / 1000;
    while (budget > 0) {
      if (spinLeft > 0) {
        const used = Math.min(spinLeft, budget);
        spinLeft -= used;
        budget -= used;
        continue;
      }
      if (stock < 1) break;
      stock -= 1;
      spinLeft = spinSec;
      st.slotSpins++;
      const role = pickSlotRole(s.slotLuck, rng);
      const unit = s.sugarUnit * s.slotRewardMult;
      if (role !== 'miss') st.slotWins++;
      switch (role) {
        case 'sugarS': gainSugar(SLOT_PARAMS.sugarS * unit); break;
        case 'sugarM': gainSugar(SLOT_PARAMS.sugarM * unit); break;
        case 'coins': {
          const m = Math.round(SLOT_PARAMS.coinsPayout * s.slotRewardMult) * cr * B;
          coins += m;
          st.totalEarned += m;
          break;
        }
        case 'fever':
          if (feverLeft > 0) feverLeft += 5;
          else { feverLeft = s.feverDurationMs / 1000; st.fevers++; gauge = 0; }
          break;
        case 'heart': d.affection += SLOT_PARAMS.heartAffection; gainSugar(SLOT_PARAMS.heartSugar * unit); break;
        case 'item': gainSugar(SLOT_PARAMS.itemSugar * unit); st.items++; break;
        case 'jackpot':
          st.jackpotStarts++;
          if (rng() < s.jackpotWinRate) {
            st.jackpotWins++;
            const amt = Math.max(pool, BALANCE.jackpotSeed * B);
            coins += amt;
            st.totalEarned += amt;
            pool = BALANCE.jackpotSeed * B;
          } else gainSugar(BALANCE.jackpotConsolation * s.sugarUnit);
          break;
        default: break;
      }
    }
    d.affection += collected * sr * (w.heart / wt) * BALANCE.affectionPerHeart;
    st.rainbows += collected * sr * (w.rainbow / wt);
    st.items += paid * s.itemRate + (s.autoRate > 0 ? 0 : 0);

    // ── フィーバー ──
    if (inFever) feverLeft -= 1;
    else {
      gauge += collected * ((1 - sr) * BALANCE.gaugePerDream + sr * (w.moon / wt) * BALANCE.gaugePerMoon + sr * BALANCE.gaugePerSpecial) * s.gaugeMult;
      if (gauge >= 1) {
        gauge = 0;
        feverLeft = s.feverDurationMs / 1000;
        st.fevers++;
      }
    }

    // ── プレイヤーの判断（10秒ごと）──
    if (t % 10 === 0) {
      // ベット：残機がベット×40 以上なら最大まで、足りなければ下げる
      let lv = s.betMaxLevel;
      while (lv > 0 && coins < 40 * BET_TABLE[lv]) lv--;
      d.flags.betLevel = lv;
      // 両替：解放済み最大ベット×80 を超える分をシュガーへ
      const keep = 80 * BET_TABLE[s.betMaxLevel];
      if (coins > keep * 1.5) {
        const amt = Math.floor(coins - keep);
        gainSugar(exchangeSugar(amt, s));
        coins -= amt;
      }
      // 強化：一番安いものから
      for (let guard = 0; guard < 200; guard++) {
        const ctx = {
          totalEarned: st.totalEarned, affection: d.affection, collectionCount: Math.min(70, t / 90), feverCount: st.fevers,
          rebirths: d.rebirths, hasItem: () => false, upgradeLevel: (id: string) => d.upgrades[id] ?? 0,
          stat: (k: string) => (st as Record<string, number>)[k] ?? 0, missionDone: () => false, hasOutfit: () => false,
        };
        let best: { id: string; cost: number } | null = null;
        for (const u of UPGRADES) {
          if (u.currency !== 'sugar') continue;
          const ulv = d.upgrades[u.id] ?? 0;
          if (ulv >= u.maxLevel) continue;
          if (u.unlock && !evaluateCondition(u.unlock, ctx)) continue;
          const c = upgradeCost(u, ulv);
          if (!best || c < best.cost) best = { id: u.id, cost: c };
        }
        if (!best || !(best.cost <= sugar) || !Number.isFinite(best.cost)) break;
        sugar -= best.cost;
        d.upgrades[best.id] = (d.upgrades[best.id] ?? 0) + 1;
        st.upgradesBought++;
        res.purchasesAt.push(t);
      }
    }
    if (t > 300) res.minCoinsAfter5min = Math.min(res.minCoinsAfter5min, coins / B);

    if (res.timeToRebirth === null && runSugar >= rebirthRequirement(d.rebirths)) {
      res.timeToRebirth = t;
      res.runSugar = runSugar;
      if (o.stopAtRebirth) {
        res.final = snap(t, s);
        res.timeline.push(res.final);
        return res;
      }
    }
    if (t % 60 === 0) res.timeline.push(snap(t, s));
  }
  res.final = snap(o.seconds, computeStats(d));
  if (!res.runSugar) res.runSugar = runSugar;
  return res;
}

export interface RebirthRun {
  seconds: number;
  final: Snapshot;
  shards: number;
  perm: Record<string, number>;
}

/** 転生を繰り返すシミュレーション。各ラン終了時に月のかけらで永続強化を貪欲購入 */
export function simulateRebirths(count: number, tapsPerSec: number, maxRunSeconds = 8 * 3600, seed = 777): RebirthRun[] {
  const perm: Record<string, number> = {};
  let shards = 0;
  const runs: RebirthRun[] = [];
  for (let r = 0; r < count; r++) {
    const purse = perm.m_purse ? 100 * Math.pow(3, perm.m_purse) : BALANCE.startCoins;
    const res = simulate({ seconds: maxRunSeconds, tapsPerSec, rebirths: r, permLevels: perm, stopAtRebirth: true, seed: seed + r, startCoins: purse });
    if (res.timeToRebirth === null) break;
    const got = rebirthShards(res.runSugar, r, computeStats({ upgrades: perm, rebirths: r, affection: 0 }).shardMult) + Math.round(res.final.collected * 0.05 * 0.06 * 0.5);
    shards += got;
    for (let guard = 0; guard < 500; guard++) {
      let best: { id: string; cost: number } | null = null;
      for (const u of UPGRADES) {
        if (u.currency !== 'shards') continue;
        const lv = perm[u.id] ?? 0;
        if (lv >= u.maxLevel) continue;
        if (u.unlock && u.unlock.type === 'rebirths' && r + 1 < u.unlock.value) continue;
        const c = upgradeCost(u, lv);
        if (!best || c < best.cost) best = { id: u.id, cost: c };
      }
      if (!best || best.cost > shards) break;
      shards -= best.cost;
      perm[best.id] = (perm[best.id] ?? 0) + 1;
    }
    runs.push({ seconds: res.timeToRebirth, final: res.final, shards: got, perm: { ...perm } });
  }
  return runs;
}
