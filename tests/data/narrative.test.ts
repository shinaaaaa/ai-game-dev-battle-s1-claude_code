import { describe, expect, it } from 'vitest';
import {
  AFFECTION_LEVELS,
  BACKDROP_NOTES,
  COIN_INFO,
  COLLECTIBLES,
  DIARY,
  PROFILE,
  VOICE_LINES,
} from '../../src/data';
import type { UnlockCondition, VoiceTrigger } from '../../src/data/schema';
import { COIN_KINDS } from '../../src/core/types';

const ALL_TRIGGERS: VoiceTrigger[] = [
  'title', 'start', 'return', 'tap', 'collectBig', 'feverStart', 'feverEnd',
  'jackpot', 'roulette', 'upgrade', 'newItem', 'diary', 'idle', 'empty', 'rebirth', 'affectionUp',
];

function dupes(ids: string[]): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
}

function itemRefs(c: UnlockCondition): string[] {
  if (c.type === 'item') return [c.itemId];
  if (c.type === 'all') return c.conditions.flatMap(itemRefs);
  return [];
}

describe('narrative data', () => {
  it('IDs are unique across all datasets', () => {
    const all = [
      ...COLLECTIBLES.map((c) => c.id),
      ...DIARY.map((d) => d.id),
      ...PROFILE.map((p) => p.id),
      ...VOICE_LINES.map((v) => v.id),
      ...BACKDROP_NOTES.map((b) => b.id),
    ];
    expect(dupes(all)).toEqual([]);
  });

  it('collectibles: count, categories, colors', () => {
    expect(COLLECTIBLES.length).toBeGreaterThanOrEqual(36);
    for (const cat of ['sweets', 'star', 'memento', 'unicorn', 'moon'] as const) {
      expect(COLLECTIBLES.filter((c) => c.category === cat).length).toBeGreaterThanOrEqual(5);
    }
    for (const c of COLLECTIBLES) {
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.flavor.length).toBeGreaterThan(20);
    }
  });

  it('voice lines: id format, trigger coverage, speech/expression present', () => {
    expect(VOICE_LINES.length).toBeGreaterThanOrEqual(60);
    for (const v of VOICE_LINES) {
      expect(v.id).toMatch(/^v_[A-Za-z]+_\d{2}$/);
      expect(v.id.startsWith(`v_${v.trigger}_`)).toBe(true);
      expect(v.speech && v.speech.length).toBeTruthy();
      expect(v.expression).toBeTruthy();
      expect(v.text.length).toBeLessThanOrEqual(40);
    }
    for (const t of ALL_TRIGGERS) {
      expect(VOICE_LINES.some((v) => v.trigger === t), t).toBe(true);
    }
    expect(VOICE_LINES.filter((v) => v.trigger === 'tap').length).toBeGreaterThanOrEqual(20);
    // 各トリガーに minAffection なしの行がある（初期状態でも鳴る）
    for (const t of ALL_TRIGGERS) {
      expect(VOICE_LINES.some((v) => v.trigger === t && !v.minAffection), t).toBe(true);
    }
  });

  it('unlock conditions reference existing items', () => {
    const ids = new Set(COLLECTIBLES.map((c) => c.id));
    const conds = [
      ...COLLECTIBLES.map((c) => c.appearCondition),
      ...DIARY.map((d) => d.unlock),
      ...PROFILE.map((p) => p.unlock),
    ];
    for (const ref of conds.flatMap(itemRefs)) expect(ids.has(ref), ref).toBe(true);
  });

  it('collectionCount requirements are reachable', () => {
    const counts = [...COLLECTIBLES.map((c) => c.appearCondition), ...DIARY.map((d) => d.unlock)]
      .flatMap(function walk(c: UnlockCondition): number[] {
        if (c.type === 'collectionCount') return [c.value];
        if (c.type === 'all') return c.conditions.flatMap(walk);
        return [];
      });
    for (const n of counts) expect(n).toBeLessThanOrEqual(COLLECTIBLES.length);
  });

  it('diary / profile / misc sizes', () => {
    expect(DIARY.length).toBeGreaterThanOrEqual(12);
    expect(PROFILE.length).toBeGreaterThanOrEqual(12);
    for (const k of COIN_KINDS) expect(COIN_INFO[k].name).toBeTruthy();
    const th = AFFECTION_LEVELS.map((a) => a.threshold);
    expect(th[0]).toBe(0);
    expect([...th].sort((a, b) => a - b)).toEqual(th);
    for (const b of BACKDROP_NOTES) expect(b.minRebirths).toBeGreaterThanOrEqual(0);
    for (const b of BACKDROP_NOTES) expect(b.minRebirths).toBeLessThanOrEqual(7);
  });
});
