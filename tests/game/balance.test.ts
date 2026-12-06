import { describe, expect, it } from 'vitest';
import { BALANCE, coinReward, computeStats, offlineReward, rebirthRequirement, rebirthShards, rollCoinKind } from '../../src/game/balance';
import { UPGRADES, UPGRADE_MAP, niceRound, upgradeCost } from '../../src/game/upgrades';
import { simulate, simulateRebirths } from './sim';

describe('upgrade cost curve', () => {
  it('costs strictly increase with level and are "nice" numbers', () => {
    for (const u of UPGRADES) {
      let prev = 0;
      for (let lv = 0; lv < Math.min(u.maxLevel, 60); lv++) {
        const c = upgradeCost(u, lv);
        expect(c, `${u.id} lv${lv}`).toBeGreaterThan(prev);
        expect(Number.isFinite(c)).toBe(true);
        prev = c;
      }
    }
  });

  it('niceRound keeps 3 significant digits', () => {
    expect(niceRound(12345)).toBe(12400);
    expect(niceRound(57.2)).toBe(58);
    expect(niceRound(100)).toBe(100);
  });

  it('effects are monotonic non-decreasing', () => {
    for (const u of UPGRADES) {
      for (let lv = 0; lv < u.maxLevel; lv++) {
        expect(u.effect(lv + 1), `${u.id} lv${lv}`).toBeGreaterThanOrEqual(u.effect(lv));
      }
    }
  });

  it('every upgrade id is unique and permanent ones use shards', () => {
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    for (const u of UPGRADES) expect(u.currency === 'shards').toBe(u.id.startsWith('m_'));
    expect(UPGRADES.filter((u) => u.currency === 'coins').length).toBeGreaterThanOrEqual(10);
    expect(UPGRADES.filter((u) => u.currency === 'shards').length).toBeGreaterThanOrEqual(5);
  });

  it('honey value grows multiplicatively (x2 every 10 levels)', () => {
    const h = UPGRADE_MAP.honey;
    expect(h.effect(10) / h.effect(9)).toBeGreaterThan(1.9);
    expect(h.effect(40)).toBeGreaterThan(250);
    expect(h.effect(100)).toBeGreaterThan(1e4);
  });
});

describe('stats & rewards', () => {
  const base = { upgrades: {}, rebirths: 0, affection: 0 };
  it('fresh save stats', () => {
    const s = computeStats(base);
    expect(s.coinValue).toBe(BALANCE.baseCoinValue);
    expect(s.perTap).toBe(1);
    expect(s.autoRate).toBe(0);
    expect(s.offlineCapHours).toBe(8);
  });
  it('permanent orgel enables auto drop even without coin upgrade', () => {
    expect(computeStats({ ...base, upgrades: { m_orgel: 1 } }).autoRate).toBeGreaterThan(0);
  });
  it('fever multiplies reward', () => {
    const s = computeStats(base);
    expect(coinReward('dream', s, true)).toBe(coinReward('dream', s, false) * s.feverMult);
    expect(coinReward('unicorn', s, false)).toBeGreaterThan(coinReward('dream', s, false));
  });
  it('special rate is capped', () => {
    const s = computeStats({ ...base, upgrades: { syrup: 25, m_star: 15 } });
    expect(s.specialRate).toBeLessThanOrEqual(BALANCE.maxSpecialRate);
  });
  it('rollCoinKind respects rate', () => {
    expect(rollCoinKind(0, () => 0.5)).toBe('dream');
    expect(rollCoinKind(1, () => 0.0)).not.toBe('dream');
  });
  it('rebirth shards', () => {
    expect(rebirthShards(BALANCE.rebirthRequirement - 1)).toBe(0);
    expect(rebirthShards(BALANCE.rebirthRequirement)).toBe(BALANCE.rebirthBaseShards);
    expect(rebirthShards(BALANCE.rebirthRequirement * 100)).toBe(BALANCE.rebirthBaseShards * 10);
    expect(rebirthRequirement(1)).toBeGreaterThan(rebirthRequirement(0));
    expect(rebirthShards(rebirthRequirement(3), 3)).toBeGreaterThan(0);
  });
  it('offline reward is capped and never zero after a while', () => {
    const s = computeStats(base);
    const r = offlineReward(100 * 3600, s);
    expect(r.seconds).toBe(8 * 3600);
    expect(r.amount).toBeGreaterThan(0);
  });
});

describe('balance targets (rough simulation)', () => {
  const active = simulate({ seconds: 3600, tapsPerSec: 2.5 });
  it('2-3+ upgrades within the first minute', () => {
    const inFirstMinute = active.purchasesAt.filter((t) => t <= 60).length;
    expect(inFirstMinute).toBeGreaterThanOrEqual(2);
  });
  it('coin value rises several digits within 10 minutes', () => {
    expect(active.coinValueAt[600] / BALANCE.baseCoinValue).toBeGreaterThanOrEqual(30);
  });
  it('first rebirth becomes reachable within ~60 minutes', () => {
    expect(active.timeToRebirth).not.toBeNull();
    expect(active.timeToRebirth!).toBeGreaterThan(15 * 60);
    expect(active.timeToRebirth!).toBeLessThanOrEqual(60 * 60);
  });
  it('7 moon phases (rebirths) are reachable in a few hours of active play', () => {
    const times = simulateRebirths(7, 2.5);
    expect(times.length).toBe(7);
    const total = times.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(5 * 3600);
    // 2回目以降は永続強化のおかげで初回より早い
    expect(times[1]).toBeLessThan(times[0]);
  });
});
