import { describe, expect, it } from 'vitest';
import { defaultSave } from '../../src/core/store';
import type { CollectibleDef, UnlockCondition, VoiceLine } from '../../src/data/schema';
import { findNewlyUnlocked, pickCollectible } from '../../src/game/items';
import {
  AFFECTION_MAX_LEVEL, AFFECTION_THRESHOLDS, affectionLevel, affectionProgress, contextFromSave, evaluateCondition,
} from '../../src/game/unlock';
import { pickVoiceLine } from '../../src/game/voice';

function save() {
  const d = defaultSave();
  d.totalEarned = 5000;
  d.affection = 20;
  d.feverCount = 2;
  d.rebirths = 1;
  d.upgrades = { honey: 3 };
  d.stats = { roulette: 4 };
  d.collection = { a: { count: 2, firstAt: 0 }, b: { count: 1, firstAt: 0 }, ghost: { count: 0, firstAt: 0 } };
  return d;
}

describe('evaluateCondition', () => {
  const ctx = contextFromSave(save());
  const cases: Array<[UnlockCondition, boolean]> = [
    [{ type: 'always' }, true],
    [{ type: 'totalEarned', value: 5000 }, true],
    [{ type: 'totalEarned', value: 5001 }, false],
    [{ type: 'affection', value: 20 }, true],
    [{ type: 'affection', value: 30 }, false],
    [{ type: 'collectionCount', value: 2 }, true],
    [{ type: 'collectionCount', value: 3 }, false], // count 0 は数えない
    [{ type: 'item', itemId: 'a' }, true],
    [{ type: 'item', itemId: 'ghost' }, false],
    [{ type: 'item', itemId: 'zzz' }, false],
    [{ type: 'feverCount', value: 2 }, true],
    [{ type: 'rebirths', value: 2 }, false],
    [{ type: 'upgradeLevel', upgradeId: 'honey', value: 3 }, true],
    [{ type: 'upgradeLevel', upgradeId: 'spoon', value: 1 }, false],
    [{ type: 'stat', key: 'roulette', value: 4 }, true],
    [{ type: 'stat', key: 'nope', value: 1 }, false],
    [{ type: 'all', conditions: [{ type: 'always' }, { type: 'item', itemId: 'b' }] }, true],
    [{ type: 'all', conditions: [{ type: 'always' }, { type: 'rebirths', value: 9 }] }, false],
    [{ type: 'all', conditions: [] }, true],
  ];
  for (const [c, want] of cases) {
    it(`${JSON.stringify(c)} -> ${want}`, () => expect(evaluateCondition(c, ctx)).toBe(want));
  }
  it('unknown type is treated as locked', () => {
    expect(evaluateCondition({ type: 'mystery' } as never, ctx)).toBe(false);
  });
});

describe('affection levels (data/affection.ts)', () => {
  it('uses agreed thresholds', () => {
    // 第2イテレーション：ハートコイン1枚=0.25 に合わせてしきい値を伸ばした（docs/BALANCE.md）
    expect(AFFECTION_THRESHOLDS).toEqual([0, 5, 20, 60, 250, 1500, 5000, 12000]);
    expect(affectionLevel(0)).toBe(0);
    expect(affectionLevel(4.9)).toBe(0);
    expect(affectionLevel(5)).toBe(1);
    expect(affectionLevel(99999)).toBe(AFFECTION_MAX_LEVEL);
    expect(affectionProgress(12.5).progress).toBeCloseTo(0.5);
    expect(affectionProgress(20000).next).toBeNull();
  });
});

describe('items / unlock lists / voice', () => {
  const defs: CollectibleDef[] = [
    { id: 'x', name: 'x', category: 'sweets', rarity: 1, icon: '', shape: 'macaron', color: '#fff', flavor: '', appearCondition: { type: 'always' } },
    { id: 'y', name: 'y', category: 'moon', rarity: 5, icon: '', shape: 'moon', color: '#fff', flavor: '', appearCondition: { type: 'rebirths', value: 5 } },
  ];
  it('pickCollectible respects appear conditions', () => {
    const ctx = contextFromSave(save());
    for (let i = 0; i < 20; i++) expect(pickCollectible(defs, ctx, () => i / 20)?.id).toBe('x');
    expect(pickCollectible([], ctx)).toBeNull();
  });
  it('findNewlyUnlocked skips already unlocked', () => {
    const entries = [
      { id: 'd1', unlock: { type: 'always' } as UnlockCondition },
      { id: 'd2', unlock: { type: 'always' } as UnlockCondition },
      { id: 'd3', unlock: { type: 'rebirths', value: 7 } as UnlockCondition },
    ];
    expect(findNewlyUnlocked(entries, ['d1'], contextFromSave(save()))).toEqual(['d2']);
  });
  it('pickVoiceLine filters trigger and minAffection, avoids repeat', () => {
    const lines: VoiceLine[] = [
      { id: 'v_tap_01', trigger: 'tap', text: 'a', expression: 'smile' },
      { id: 'v_tap_02', trigger: 'tap', text: 'b', expression: 'smile', minAffection: 100 },
      { id: 'v_idle_01', trigger: 'idle', text: 'c', expression: 'sleepy' },
    ];
    expect(pickVoiceLine(lines, 'tap', 0)?.id).toBe('v_tap_01');
    expect(pickVoiceLine(lines, 'tap', 100, 'v_tap_01')?.id).toBe('v_tap_02');
    expect(pickVoiceLine(lines, 'jackpot', 999)).toBeNull();
  });
});
