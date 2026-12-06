import { BALANCE, computeStats, rebirthRequirement, rebirthShards } from '../../src/game/balance';
import { evaluateCondition } from '../../src/game/unlock';
import { UPGRADES, upgradeCost } from '../../src/game/upgrades';

/**
 * ざっくり経済シミュレーション（物理は「投入枚数 × 回収率」で近似）。
 * バランス確認テストと調整用。
 */
export interface SimOptions {
  seconds: number;
  tapsPerSec: number;
  collectRatio?: number;
  rebirths?: number;
  permLevels?: Record<string, number>;
  stopAtRebirth?: boolean;
}

export interface SimResult {
  purchasesAt: number[]; // 購入した時刻（秒）
  timeToRebirth: number | null;
  coinValueAt: Record<number, number>;
  earnedAt: Record<number, number>;
  fevers: number;
  runEarned?: number;
}

export function simulate(o: SimOptions): SimResult {
  const ratio = o.collectRatio ?? 0.85;
  const d = {
    upgrades: { ...(o.permLevels ?? {}) } as Record<string, number>,
    rebirths: o.rebirths ?? 0,
    affection: 0,
  };
  let coins: number = BALANCE.startCoins;
  let earned = 0;
  let gauge = 0;
  let feverLeft = 0;
  let fevers = 0;
  const res: SimResult = { purchasesAt: [], timeToRebirth: null, coinValueAt: {}, earnedAt: {}, fevers: 0 };
  const w = BALANCE.specialWeights;
  const wt = Object.values(w).reduce((a, b) => a + b, 0);
  const avgSpecial =
    (w.star * BALANCE.kindValue.star + w.moon * BALANCE.kindValue.moon + w.heart * BALANCE.kindValue.heart +
      w.unicorn * BALANCE.kindValue.unicorn + w.rainbow * BALANCE.kindValue.rainbow) / wt;

  for (let t = 1; t <= o.seconds; t++) {
    const s = computeStats(d);
    const inFever = feverLeft > 0;
    const tapCoins = o.tapsPerSec * s.perTap;
    const drops = tapCoins + s.autoRate + (inFever ? BALANCE.feverDropsPerSec : 0);
    coins -= Math.min(coins, tapCoins);
    const sr = Math.min(BALANCE.maxSpecialRate, s.specialRate * (inFever ? BALANCE.feverSpecialMult : 1));
    const collected = drops * ratio;
    const valuePer = s.coinValue * (1 - sr + sr * avgSpecial) * (inFever ? s.feverMult : 1);
    // ルーレット（ほしコイン）期待値をざっくり：コイン×25相当
    const starRate = sr * (w.star / wt);
    const roulette = collected * starRate * s.coinValue * 25 * s.rouletteMult;
    const gain = collected * valuePer + roulette;
    coins += gain;
    earned += gain;
    if (inFever) feverLeft -= 1;
    else {
      gauge += collected * ((1 - sr) * BALANCE.gaugePerDream + sr * (w.moon / wt) * BALANCE.gaugePerMoon + sr * BALANCE.gaugePerSpecial) * s.gaugeMult;
      if (gauge >= 1) {
        gauge = 0;
        feverLeft = s.feverDurationMs / 1000;
        fevers++;
      }
    }
    // 貪欲に一番安いものを買う
    for (let guard = 0; guard < 200; guard++) {
      const ctx = {
        totalEarned: earned, affection: 0, collectionCount: 0, feverCount: fevers, rebirths: d.rebirths,
        hasItem: () => false, upgradeLevel: (id: string) => d.upgrades[id] ?? 0, stat: () => 0,
      };
      let best: { id: string; cost: number } | null = null;
      for (const u of UPGRADES) {
        if (u.currency !== 'coins') continue;
        const lv = d.upgrades[u.id] ?? 0;
        if (lv >= u.maxLevel) continue;
        if (u.unlock && !evaluateCondition(u.unlock, ctx)) continue;
        const c = upgradeCost(u, lv);
        if (!best || c < best.cost) best = { id: u.id, cost: c };
      }
      if (!best || !(best.cost <= coins) || !Number.isFinite(best.cost)) break;
      coins -= best.cost;
      d.upgrades[best.id] = (d.upgrades[best.id] ?? 0) + 1;
      res.purchasesAt.push(t);
    }
    if (res.timeToRebirth === null && earned >= rebirthRequirement(d.rebirths)) {
      res.timeToRebirth = t;
      res.runEarned = earned;
      if (o.stopAtRebirth) break;
    }
    if (t % 60 === 0) {
      res.coinValueAt[t] = s.coinValue;
      res.earnedAt[t] = earned;
    }
  }
  res.fevers = fevers;
  return res;
}

/** 転生を繰り返すシミュレーション。各ラン終了時に月のかけらで永続強化を貪欲購入 */
export function simulateRebirths(count: number, tapsPerSec: number, maxRunSeconds = 4 * 3600): number[] {
  const perm: Record<string, number> = {};
  let shards = 0;
  const times: number[] = [];
  for (let r = 0; r < count; r++) {
    const res = simulate({ seconds: maxRunSeconds, tapsPerSec, rebirths: r, permLevels: perm, stopAtRebirth: true });
    if (res.timeToRebirth === null) break;
    times.push(res.timeToRebirth);
    shards += rebirthShards(res.runEarned!, r, computeStats({ upgrades: perm, rebirths: r, affection: 0 }).shardMult);
    for (let guard = 0; guard < 500; guard++) {
      let best: { id: string; cost: number } | null = null;
      for (const u of UPGRADES) {
        if (u.currency !== 'shards') continue;
        const lv = perm[u.id] ?? 0;
        if (lv >= u.maxLevel) continue;
        const c = upgradeCost(u, lv);
        if (!best || c < best.cost) best = { id: u.id, cost: c };
      }
      if (!best || best.cost > shards) break;
      shards -= best.cost;
      perm[best.id] = (perm[best.id] ?? 0) + 1;
    }
  }
  return times;
}
