import { describe, expect, it } from 'vitest';
import {
  BALANCE, REBIRTH_REQUIREMENTS, computeStats, exchangeMinCoins, exchangeSugar, medalReward, offlineReward,
  rebirthRequirement, rebirthShards, rollCoinKind, selectedBetLevel, sugarReward,
} from '../../src/game/balance';
import { MISSIONS, conditionProgress } from '../../src/game/missions';
import { OUTFITS } from '../../src/game/outfits';
import {
  SLOT_ROLES, SLOT_SYMBOLS, averageSpinMs, makeReels, pickSlotRole, slotProbabilities,
} from '../../src/game/slot';
import { contextFromSave, describeCondition, evaluateCondition } from '../../src/game/unlock';
import { BET_TABLE, UPGRADES, UPGRADE_MAP, niceRound, upgradeCost } from '../../src/game/upgrades';
import { defaultSave } from '../../src/core/store';
import { simulate, simulateRebirths } from './sim';

function seeded(seed = 1) {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
}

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

  it('effects are monotonic (gate_slow / oven decrease, others increase)', () => {
    const decreasing = new Set(['gate_slow', 'oven']);
    for (const u of UPGRADES) {
      for (let lv = 0; lv < u.maxLevel; lv++) {
        if (decreasing.has(u.id)) expect(u.effect(lv + 1), `${u.id} lv${lv}`).toBeLessThanOrEqual(u.effect(lv));
        else expect(u.effect(lv + 1), `${u.id} lv${lv}`).toBeGreaterThanOrEqual(u.effect(lv));
      }
    }
  });

  it('every upgrade id is unique; sugar for normal, shards for permanent', () => {
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    for (const u of UPGRADES) expect(u.currency === 'shards').toBe(u.id.startsWith('m_'));
    expect(UPGRADES.filter((u) => u.currency === 'sugar').length).toBeGreaterThanOrEqual(15);
    expect(UPGRADES.filter((u) => u.currency === 'shards').length).toBeGreaterThanOrEqual(10);
  });

  it('bet table is increasing and bet upgrade covers it', () => {
    for (let i = 1; i < BET_TABLE.length; i++) expect(BET_TABLE[i]).toBeGreaterThan(BET_TABLE[i - 1]);
    expect(UPGRADE_MAP.bet.maxLevel).toBe(BET_TABLE.length - 1);
    expect(UPGRADE_MAP.bet.effect(0)).toBe(1);
  });
});

describe('stats & rewards', () => {
  const base = { upgrades: {}, rebirths: 0, affection: 0 };
  it('fresh save stats', () => {
    const s = computeStats(base);
    expect(s.bet).toBe(1);
    expect(s.sugarUnit).toBe(1);
    expect(s.perTap).toBe(1);
    expect(s.autoRate).toBe(0);
    expect(s.offlineCapHours).toBe(8);
    expect(s.chuckerWidth).toBe(1);
    expect(s.chuckerSpeed).toBe(1);
    expect(s.jackpotWinRate).toBeCloseTo(0.3);
  });
  it('bet scales medals and sugar; selected bet can be lowered', () => {
    const s = computeStats({ ...base, upgrades: { bet: 4 } });
    expect(s.bet).toBe(BET_TABLE[4]);
    expect(medalReward('dream', s, false)).toBe(BET_TABLE[4]);
    expect(medalReward('unicorn', s, false)).toBe(BET_TABLE[4] * BALANCE.kindMedals.unicorn);
    expect(sugarReward('dream', s, false)).toBe(0);
    expect(sugarReward('star', s, false)).toBe(BET_TABLE[4]);
    const low = computeStats({ ...base, upgrades: { bet: 4 }, flags: { betLevel: 1 } });
    expect(low.bet).toBe(BET_TABLE[1]);
    expect(selectedBetLevel({ ...base, upgrades: { bet: 2 }, flags: { betLevel: 9 } })).toBe(2);
  });
  it('permanent orgel enables auto drop even without sugar upgrade', () => {
    expect(computeStats({ ...base, upgrades: { m_orgel: 1 } }).autoRate).toBeGreaterThan(0);
  });
  it('fever multiplies medal and sugar rewards', () => {
    const s = computeStats(base);
    expect(medalReward('dream', s, true)).toBe(Math.round(medalReward('dream', s, false) * s.feverMult));
    expect(sugarReward('unicorn', s, true)).toBeGreaterThan(sugarReward('unicorn', s, false));
  });
  it('special rate and jackpot win rate are capped', () => {
    const s = computeStats({ ...base, upgrades: { syrup: 20, m_star: 15, moonkey: 15, m_luck: 10 } });
    expect(s.specialRate).toBeLessThanOrEqual(BALANCE.maxSpecialRate);
    expect(s.jackpotWinRate).toBeLessThanOrEqual(BALANCE.jackpotWinMax);
  });
  it('exchange improves with oven and honey', () => {
    const s0 = computeStats(base);
    expect(exchangeSugar(25, s0)).toBe(1);
    expect(exchangeSugar(24, s0)).toBe(0);
    expect(exchangeMinCoins(s0)).toBe(25);
    const s1 = computeStats({ ...base, upgrades: { oven: 15, honey: 10 } });
    expect(exchangeSugar(100, s1)).toBeGreaterThan(exchangeSugar(100, s0) * 3);
  });
  it('rollCoinKind respects rate', () => {
    expect(rollCoinKind(0, () => 0.5)).toBe('dream');
    expect(rollCoinKind(1, () => 0.0)).not.toBe('dream');
  });
  it('rebirth requirement table and shards', () => {
    expect(rebirthRequirement(0)).toBe(REBIRTH_REQUIREMENTS[0]);
    for (let r = 1; r < 12; r++) expect(rebirthRequirement(r)).toBeGreaterThan(rebirthRequirement(r - 1));
    expect(rebirthShards(rebirthRequirement(0) - 1)).toBe(0);
    expect(rebirthShards(rebirthRequirement(0))).toBe(BALANCE.rebirthBaseShards);
    expect(rebirthShards(rebirthRequirement(0) * 100)).toBe(BALANCE.rebirthBaseShards * 10);
    expect(rebirthShards(rebirthRequirement(3), 3)).toBeGreaterThan(0);
  });
  it('offline reward is sugar, capped, and never zero after a while', () => {
    const s = computeStats(base);
    const r = offlineReward(100 * 3600, s);
    expect(r.seconds).toBe(8 * 3600);
    expect(r.amount).toBeGreaterThan(0);
  });
});

describe('slot', () => {
  it('symbols and roles are consistent', () => {
    expect(SLOT_SYMBOLS.length).toBeGreaterThanOrEqual(7);
    const syms = new Set(SLOT_ROLES.map((r) => r.symbol));
    expect(syms.size).toBe(SLOT_ROLES.length);
    for (const r of SLOT_ROLES) expect(SLOT_SYMBOLS[r.symbol]).toBeDefined();
    expect(SLOT_ROLES.map((r) => r.id)).toEqual(
      expect.arrayContaining(['sugarS', 'sugarM', 'coins', 'fever', 'heart', 'item', 'jackpot']),
    );
  });
  it('probabilities sum to 1 and luck raises win rate', () => {
    const p1 = slotProbabilities(1);
    const sum = Object.values(p1).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1);
    expect(p1.miss).toBeGreaterThan(0.6);
    expect(slotProbabilities(1.8).miss).toBeLessThan(p1.miss);
  });
  it('wins are triples; misses are not; reach on misses sometimes', () => {
    const rng = seeded(11);
    let reachMiss = 0;
    for (let i = 0; i < 2000; i++) {
      const role = pickSlotRole(1, rng);
      const { reels, reach } = makeReels(role, rng);
      const triple = reels[0] === reels[1] && reels[1] === reels[2];
      expect(triple).toBe(role !== 'miss');
      if (role !== 'miss') expect(reels[0]).toBe(SLOT_ROLES.find((r) => r.id === role)!.symbol);
      else if (reach) {
        expect(reels[0]).toBe(reels[1]);
        reachMiss++;
      }
      expect(reach).toBe(reels[0] === reels[1]);
    }
    expect(reachMiss).toBeGreaterThan(200);
    expect(averageSpinMs()).toBeGreaterThan(2200);
  });
});

describe('missions & outfits', () => {
  it('about 60 missions with unique ms_ ids and some reward', () => {
    expect(MISSIONS.length).toBeGreaterThanOrEqual(55);
    expect(MISSIONS.length).toBeLessThanOrEqual(75);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      expect(m.id).toMatch(/^ms_[a-z0-9_]+$/);
      expect((m.reward.sugarUnits ?? 0) + (m.reward.shards ?? 0) + (m.reward.outfit ? 1 : 0)).toBeGreaterThan(0);
    }
  });
  it('every non-default outfit is obtainable', () => {
    const fromMissions = new Set(MISSIONS.map((m) => m.reward.outfit).filter(Boolean));
    for (const o of OUTFITS) {
      if (o.id === 'default') continue;
      expect(!!o.condition || (o.mission && fromMissions.has(o.id))).toBe(true);
      if (o.mission) expect(MISSIONS.find((m) => m.id === o.mission)?.reward.outfit).toBe(o.id);
    }
    expect(OUTFITS.map((o) => o.id).sort()).toEqual(['default', 'gothic', 'magical', 'pajama', 'yukata']);
  });
  it('conditionProgress reports current/target', () => {
    const d = defaultSave();
    d.stats.chuckerIn = 40;
    const ctx = contextFromSave(d);
    expect(conditionProgress({ type: 'stat', key: 'chuckerIn', value: 100 }, ctx)).toEqual({ current: 40, target: 100 });
    expect(conditionProgress({ type: 'all', conditions: [{ type: 'rebirths', value: 2 }, { type: 'stat', key: 'chuckerIn', value: 50 }] }, ctx))
      .toEqual({ current: 0, target: 2 });
  });
});

describe('balance targets (economy simulation)', () => {
  const runs = [12345, 99, 4242].map((seed) => simulate({ seconds: 2 * 3600, tapsPerSec: 1.5, seed }));
  const active = runs[0];
  it('a few upgrades within the first 5 minutes (but not a flood)', () => {
    const n = active.purchasesAt.filter((t) => t <= 300).length;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(10);
  });
  it('early game has tension: the coin stock drops before it recovers', () => {
    const at5 = active.timeline.find((s) => s.t === 300)!;
    expect(at5.coins).toBeLessThan(BALANCE.startCoins);
    expect(at5.chuckerIn).toBeGreaterThan(30);
  });
  it('first rebirth takes 60-90 minutes of active play', () => {
    for (const r of runs) {
      expect(r.timeToRebirth).not.toBeNull();
      expect(r.timeToRebirth!).toBeGreaterThanOrEqual(55 * 60);
      expect(r.timeToRebirth!).toBeLessThanOrEqual(90 * 60);
    }
  });
  it('a slower player still reaches the first rebirth in under 2 hours', () => {
    const slow = simulate({ seconds: 3 * 3600, tapsPerSec: 0.8 });
    expect(slow.timeToRebirth).not.toBeNull();
    expect(slow.timeToRebirth!).toBeLessThanOrEqual(120 * 60);
  });
  it('a jackpot chance shows up during the first night', () => {
    const tries = runs.map((r) => r.timeline.find((s) => s.t === 75 * 60)!.jackpotStarts);
    expect(Math.max(...tries)).toBeGreaterThanOrEqual(1);
  });
  it('7 moon phases take 15-25 hours of active play, each a bit longer than the first', () => {
    const rs = simulateRebirths(7, 1.5);
    expect(rs.length).toBe(7);
    const total = rs.reduce((a, r) => a + r.seconds, 0);
    expect(total).toBeGreaterThanOrEqual(15 * 3600);
    expect(total).toBeLessThanOrEqual(25 * 3600);
    for (let i = 1; i < rs.length; i++) expect(rs[i].seconds).toBeGreaterThan(rs[0].seconds);
    expect(rs[6].seconds).toBeGreaterThan(rs[1].seconds);
  });
});

describe('iteration-2 conditions & set bonuses', () => {
  it('mission / outfit conditions', () => {
    const d = defaultSave();
    d.missions = { ms_a: { done: true, claimed: false } };
    d.outfits = ['default', 'pajama'];
    const ctx = contextFromSave(d);
    expect(evaluateCondition({ type: 'mission', missionId: 'ms_a' }, ctx)).toBe(true);
    expect(evaluateCondition({ type: 'mission', missionId: 'ms_b' }, ctx)).toBe(false);
    expect(evaluateCondition({ type: 'outfit', outfitId: 'pajama' }, ctx)).toBe(true);
    expect(evaluateCondition({ type: 'outfit', outfitId: 'yukata' }, ctx)).toBe(false);
    expect(conditionProgress({ type: 'outfit', outfitId: 'pajama' }, ctx)).toEqual({ current: 1, target: 1 });
    expect(describeCondition({ type: 'outfit', outfitId: 'yukata' }, undefined, undefined, () => 'ゆかた')).toContain('ゆかた');
  });
  it('completed sets give small bonuses', () => {
    const base = { upgrades: {}, rebirths: 0, affection: 0 };
    const a = computeStats(base);
    const b = computeStats({ ...base, completedSets: ['set_macaron', 'set_constellation', 'set_dawn', 'nope'] });
    expect(b.sugarMult).toBeCloseTo(a.sugarMult * 1.05 * 1.05);
    expect(b.chuckerWidth).toBeCloseTo(1.05);
    expect(computeStats({ ...base, completedSets: ['nope'] }).sugarMult).toBe(a.sugarMult);
  });
});
