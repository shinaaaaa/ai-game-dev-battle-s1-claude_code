import { describe, expect, it } from 'vitest';
import {
  AFFECTION_LEVELS,
  BACKDROP_NOTES,
  COIN_INFO,
  COLLECTIBLES,
  COLLECTION_SETS,
  DIARY,
  MISSION_TEXTS,
  OUTFIT_TEXTS,
  PROFILE,
  VOICE_LINES,
} from '../../src/data';
import type { NarrativeStatKey, OutfitId, UnlockCondition, VoiceTrigger } from '../../src/data/schema';
import { COIN_KINDS } from '../../src/core/types';

const ALL_TRIGGERS: VoiceTrigger[] = [
  'title', 'start', 'return', 'tap', 'collectBig', 'feverStart', 'feverEnd',
  'jackpot', 'roulette', 'upgrade', 'newItem', 'diary', 'idle', 'empty', 'rebirth', 'affectionUp',
  'chucker', 'slotReach', 'slotWin', 'slotLose', 'mission', 'outfit', 'sugarExchange',
];
const ITER2_TRIGGERS: VoiceTrigger[] = [
  'chucker', 'slotReach', 'slotWin', 'slotLose', 'jackpot', 'mission', 'outfit', 'sugarExchange',
];
const OUTFIT_IDS: OutfitId[] = ['default', 'pajama', 'magical', 'gothic', 'yukata'];
/** ナラティブ側が使ってよい stat キー（schema.ts の NarrativeStatKey ＝ docs/BALANCE.md §5） */
const KNOWN_STAT_KEYS: string[] = [
  'dropped', 'chuckerIn', 'slotSpins', 'slotWins', 'jackpotStarts', 'jackpotWins',
  'sugarEarned', 'exchanged', 'omake', 'itemsCollected', 'missionsClaimed',
] satisfies NarrativeStatKey[];

function walk(c: UnlockCondition): UnlockCondition[] {
  return c.type === 'all' ? [c, ...c.conditions.flatMap(walk)] : [c];
}

/** 音声合成のフレーズ長の簡易見積もり（拍）。かなは1拍（小書きは0）、漢字は2拍で概算。 */
function moraOf(phrase: string): number {
  let n = 0;
  for (const ch of phrase) {
    if (/[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/.test(ch)) continue;
    if (/[\u3040-\u30ff]/.test(ch)) n += 1;
    else if (/[\u4e00-\u9fff]/.test(ch)) n += 2;
  }
  return n;
}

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
    expect(COLLECTIBLES.length).toBeGreaterThanOrEqual(65);
    for (const cat of ['sweets', 'star', 'memento', 'unicorn', 'moon'] as const) {
      expect(COLLECTIBLES.filter((c) => c.category === cat).length).toBeGreaterThanOrEqual(5);
    }
    for (const c of COLLECTIBLES) {
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.flavor.length).toBeGreaterThan(20);
    }
  });

  it('voice lines: id format, trigger coverage, speech/expression present', () => {
    expect(VOICE_LINES.length).toBeGreaterThanOrEqual(110);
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

  it('stat / outfit conditions use known keys', () => {
    const conds = [...COLLECTIBLES.map((c) => c.appearCondition), ...DIARY.map((d) => d.unlock), ...PROFILE.map((p) => p.unlock)]
      .flatMap(walk);
    for (const c of conds) {
      if (c.type === 'stat') expect(KNOWN_STAT_KEYS, c.key).toContain(c.key);
      if (c.type === 'outfit') expect(OUTFIT_IDS, c.outfitId).toContain(c.outfitId as OutfitId);
      if (c.type === 'mission') expect(MISSION_TEXTS[c.missionId], c.missionId).toBeTruthy();
    }
  });

  it('diary: ~30 entries, unique ids, varied unlock types', () => {
    expect(DIARY.length).toBeGreaterThanOrEqual(28);
    expect(dupes(DIARY.map((d) => d.id))).toEqual([]);
    const types = new Set(DIARY.flatMap((d) => walk(d.unlock)).map((c) => (c.type === 'stat' ? `stat:${c.key}` : c.type)));
    for (const t of ['stat:chuckerIn', 'stat:jackpotWins', 'stat:slotSpins', 'stat:exchanged', 'stat:missionsClaimed', 'outfit', 'rebirths', 'item', 'affection']) {
      expect(types.has(t), t).toBe(true);
    }
    // 既存の結末（diary_14）より前に核心回 diary_13 がある
    const ids = DIARY.map((d) => d.id);
    expect(ids.indexOf('diary_13')).toBeLessThan(ids.indexOf('diary_14'));
    for (const d of DIARY) {
      expect(d.body.length, d.id).toBeGreaterThan(80);
      expect(d.hint.length, d.id).toBeGreaterThan(0);
    }
  });

  it('collection sets reference existing items, no overlap', () => {
    const ids = new Set(COLLECTIBLES.map((c) => c.id));
    expect(COLLECTION_SETS.length).toBeGreaterThanOrEqual(8);
    expect(dupes(COLLECTION_SETS.map((s) => s.id))).toEqual([]);
    const all = COLLECTION_SETS.flatMap((s) => s.itemIds);
    for (const id of all) expect(ids.has(id), id).toBe(true);
    expect(dupes(all)).toEqual([]);
    for (const s of COLLECTION_SETS) {
      expect(s.itemIds.length, s.id).toBeGreaterThanOrEqual(3);
      expect(s.name && s.bonusText).toBeTruthy();
    }
  });

  it('outfit texts cover all outfit ids', () => {
    for (const id of OUTFIT_IDS) {
      expect(OUTFIT_TEXTS[id].name, id).toBeTruthy();
      expect(OUTFIT_TEXTS[id].description.length, id).toBeGreaterThan(30);
    }
  });

  it('mission texts cover every mission id (after merge with src/game/missions.ts)', () => {
    // ロジック担当の定義が統合されたら全 ID の網羅を検査する（統合前はスキップ相当）
    const mods = import.meta.glob<{ MISSIONS?: readonly { id: string }[] }>('../../src/game/missions.ts', { eager: true });
    const ids = Object.values(mods).flatMap((m) => (m.MISSIONS ?? []).map((x) => x.id));
    for (const id of ids) expect(MISSION_TEXTS[id], id).toBeTruthy();
    expect(Object.keys(MISSION_TEXTS).length).toBeGreaterThanOrEqual(60);
  });

  it('mission texts are non-empty', () => {
    for (const [id, t] of Object.entries(MISSION_TEXTS)) {
      expect(t.name.length, id).toBeGreaterThan(0);
      expect(t.description.length, id).toBeGreaterThan(0);
    }
  });

  it('voice: iteration-2 triggers have 4-8 lines each', () => {
    for (const t of ITER2_TRIGGERS) {
      const n = VOICE_LINES.filter((v) => v.trigger === t).length;
      expect(n, t).toBeGreaterThanOrEqual(4);
      expect(n, t).toBeLessThanOrEqual(8);
    }
  });

  it('voice speech is TTS-friendly (short phrases, no decorative symbols)', () => {
    for (const v of VOICE_LINES) {
      const sp = v.speech ?? v.text;
      expect(sp, v.id).not.toMatch(/[～〜♪]|！？|\?！|……/);
      for (const phrase of sp.split(/[、。！？!?\s]+/)) {
        expect(moraOf(phrase), `${v.id}: ${phrase}`).toBeLessThanOrEqual(20);
      }
    }
  });

  it('collectionCount requirements are reachable', () => {
    const counts = [...COLLECTIBLES.map((c) => c.appearCondition), ...DIARY.map((d) => d.unlock)]
      .flatMap(walk)
      .flatMap((c) => (c.type === 'collectionCount' ? [c.value] : []));
    for (const n of counts) expect(n).toBeLessThanOrEqual(COLLECTIBLES.length);
  });

  it('diary / profile / misc sizes', () => {
    expect(DIARY.length).toBeGreaterThanOrEqual(28);
    expect(PROFILE.length).toBeGreaterThanOrEqual(12);
    for (const k of COIN_KINDS) expect(COIN_INFO[k].name).toBeTruthy();
    const th = AFFECTION_LEVELS.map((a) => a.threshold);
    expect(th[0]).toBe(0);
    expect([...th].sort((a, b) => a - b)).toEqual(th);
    for (const b of BACKDROP_NOTES) expect(b.minRebirths).toBeGreaterThanOrEqual(0);
    for (const b of BACKDROP_NOTES) expect(b.minRebirths).toBeLessThanOrEqual(7);
  });
});
