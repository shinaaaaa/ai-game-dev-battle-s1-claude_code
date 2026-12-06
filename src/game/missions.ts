import type { OutfitId, UnlockCondition } from '../data/schema';
import type { UnlockContext } from './unlock';

/**
 * ミッション（おねがいごと）の定義：ID・条件・報酬。
 * 名前と説明文はシナリオ担当の `src/data/missions.ts`（MISSION_TEXTS）を参照し、無ければ ID をそのまま表示する。
 *
 * 報酬のシュガーは「シュガー単位」（＝解放済み最大ベット × はちみつ × めぐみ）の倍数で、
 * 受け取った時点の単位で計算する（インフレしても価値が目減りしない）。
 */
export type { OutfitId };

export interface MissionReward {
  /** シュガー単位の倍数 */
  sugarUnits?: number;
  shards?: number;
  outfit?: OutfitId;
}

export type MissionCategory = 'play' | 'gate' | 'slot' | 'jackpot' | 'fever' | 'collection' | 'story' | 'moon' | 'friend' | 'sweets';

export interface MissionDef {
  id: string;
  category: MissionCategory;
  condition: UnlockCondition;
  reward: MissionReward;
}

const stat = (key: string, value: number): UnlockCondition => ({ type: 'stat', key, value });

export const MISSIONS: readonly MissionDef[] = [
  // ── 投入（play）──
  { id: 'ms_drop_100', category: 'play', condition: stat('dropped', 100), reward: { sugarUnits: 10 } },
  { id: 'ms_drop_1000', category: 'play', condition: stat('dropped', 1000), reward: { sugarUnits: 30 } },
  { id: 'ms_drop_5000', category: 'play', condition: stat('dropped', 5000), reward: { sugarUnits: 80 } },
  { id: 'ms_drop_30000', category: 'play', condition: stat('dropped', 30000), reward: { sugarUnits: 150, shards: 2 } },
  { id: 'ms_drop_150000', category: 'play', condition: stat('dropped', 150000), reward: { sugarUnits: 300, shards: 5 } },
  { id: 'ms_omake', category: 'play', condition: stat('omake', 1), reward: { sugarUnits: 5 } },
  { id: 'ms_bet_5', category: 'play', condition: { type: 'upgradeLevel', upgradeId: 'bet', value: 3 }, reward: { sugarUnits: 30 } },
  { id: 'ms_bet_50', category: 'play', condition: { type: 'upgradeLevel', upgradeId: 'bet', value: 8 }, reward: { sugarUnits: 60 } },
  { id: 'ms_bet_1000', category: 'play', condition: { type: 'upgradeLevel', upgradeId: 'bet', value: 15 }, reward: { sugarUnits: 100, shards: 3 } },
  { id: 'ms_bet_100000', category: 'play', condition: { type: 'upgradeLevel', upgradeId: 'bet', value: 25 }, reward: { sugarUnits: 200, shards: 8 } },

  // ── ほしのゲート（gate）──
  { id: 'ms_gate_1', category: 'gate', condition: stat('chuckerIn', 1), reward: { sugarUnits: 5 } },
  { id: 'ms_gate_100', category: 'gate', condition: stat('chuckerIn', 100), reward: { sugarUnits: 20 } },
  { id: 'ms_gate_1000', category: 'gate', condition: stat('chuckerIn', 1000), reward: { sugarUnits: 60 } },
  { id: 'ms_gate_10000', category: 'gate', condition: stat('chuckerIn', 10000), reward: { sugarUnits: 120, shards: 3 } },
  { id: 'ms_gate_50000', category: 'gate', condition: stat('chuckerIn', 50000), reward: { sugarUnits: 250, shards: 6 } },

  // ── スロット（slot）──
  { id: 'ms_slot_win_1', category: 'slot', condition: stat('slotWins', 1), reward: { sugarUnits: 5 } },
  { id: 'ms_slot_win_50', category: 'slot', condition: stat('slotWins', 50), reward: { sugarUnits: 30 } },
  { id: 'ms_slot_win_300', category: 'slot', condition: stat('slotWins', 300), reward: { sugarUnits: 80 } },
  { id: 'ms_slot_win_2000', category: 'slot', condition: stat('slotWins', 2000), reward: { sugarUnits: 150, shards: 4 } },
  { id: 'ms_slot_win_6000', category: 'slot', condition: stat('slotWins', 6000), reward: { sugarUnits: 300, shards: 8 } },

  // ── ムーンジャックポット（jackpot）──
  { id: 'ms_jackpot_try', category: 'jackpot', condition: stat('jackpotStarts', 1), reward: { sugarUnits: 30 } },
  { id: 'ms_jackpot_win_1', category: 'jackpot', condition: stat('jackpotWins', 1), reward: { sugarUnits: 60, shards: 1 } },
  { id: 'ms_jackpot_win_5', category: 'jackpot', condition: stat('jackpotWins', 5), reward: { sugarUnits: 100, shards: 3 } },
  { id: 'ms_jackpot_win_20', category: 'jackpot', condition: stat('jackpotWins', 20), reward: { sugarUnits: 200, shards: 6 } },
  { id: 'ms_jackpot_win_50', category: 'jackpot', condition: stat('jackpotWins', 50), reward: { sugarUnits: 300, shards: 10 } },
  { id: 'ms_jackpot_win_100', category: 'jackpot', condition: stat('jackpotWins', 100), reward: { sugarUnits: 500, shards: 15 } },

  // ── スターシャワー（fever）──
  { id: 'ms_fever_1', category: 'fever', condition: { type: 'feverCount', value: 1 }, reward: { sugarUnits: 10 } },
  { id: 'ms_fever_20', category: 'fever', condition: { type: 'feverCount', value: 20 }, reward: { sugarUnits: 40, outfit: 'pajama' } },
  { id: 'ms_fever_100', category: 'fever', condition: { type: 'feverCount', value: 100 }, reward: { sugarUnits: 100, shards: 2 } },
  { id: 'ms_fever_400', category: 'fever', condition: { type: 'feverCount', value: 400 }, reward: { sugarUnits: 200, shards: 6 } },
  { id: 'ms_fever_1000', category: 'fever', condition: { type: 'feverCount', value: 1000 }, reward: { sugarUnits: 400, shards: 12 } },

  // ── たからもの（collection）──
  { id: 'ms_collect_3', category: 'collection', condition: { type: 'collectionCount', value: 3 }, reward: { sugarUnits: 10 } },
  { id: 'ms_collect_10', category: 'collection', condition: { type: 'collectionCount', value: 10 }, reward: { sugarUnits: 30 } },
  { id: 'ms_collect_20', category: 'collection', condition: { type: 'collectionCount', value: 20 }, reward: { sugarUnits: 60, shards: 1 } },
  { id: 'ms_collect_30', category: 'collection', condition: { type: 'collectionCount', value: 30 }, reward: { sugarUnits: 100, shards: 2 } },
  { id: 'ms_collect_40', category: 'collection', condition: { type: 'collectionCount', value: 40 }, reward: { sugarUnits: 150, shards: 4 } },
  { id: 'ms_collect_50', category: 'collection', condition: { type: 'collectionCount', value: 50 }, reward: { sugarUnits: 200, shards: 6 } },
  { id: 'ms_collect_60', category: 'collection', condition: { type: 'collectionCount', value: 60 }, reward: { sugarUnits: 300, shards: 10 } },
  { id: 'ms_collect_70', category: 'collection', condition: { type: 'collectionCount', value: 70 }, reward: { sugarUnits: 500, shards: 20 } },
  { id: 'ms_item_ribbon', category: 'collection', condition: { type: 'item', itemId: 'me_ribbon_half' }, reward: { sugarUnits: 50 } },
  { id: 'ms_item_letter', category: 'collection', condition: { type: 'item', itemId: 'un_lost_letter' }, reward: { sugarUnits: 80, shards: 2 } },
  { id: 'ms_item_last_piece', category: 'collection', condition: { type: 'item', itemId: 'mo_last_piece' }, reward: { sugarUnits: 200, shards: 10 } },

  // ── 日記（story）──
  { id: 'ms_diary_3', category: 'story', condition: stat('diaryCount', 3), reward: { sugarUnits: 15 } },
  { id: 'ms_diary_8', category: 'story', condition: stat('diaryCount', 8), reward: { sugarUnits: 40 } },
  { id: 'ms_diary_15', category: 'story', condition: stat('diaryCount', 15), reward: { sugarUnits: 100, shards: 3 } },
  { id: 'ms_diary_22', category: 'story', condition: stat('diaryCount', 22), reward: { sugarUnits: 200, shards: 6 } },
  { id: 'ms_diary_30', category: 'story', condition: stat('diaryCount', 30), reward: { sugarUnits: 500, shards: 15 } },

  // ── 月の満ち欠け（moon）──
  { id: 'ms_rebirth_1', category: 'moon', condition: { type: 'rebirths', value: 1 }, reward: { sugarUnits: 30, shards: 2 } },
  { id: 'ms_rebirth_2', category: 'moon', condition: { type: 'rebirths', value: 2 }, reward: { sugarUnits: 40, shards: 3 } },
  { id: 'ms_rebirth_3', category: 'moon', condition: { type: 'rebirths', value: 3 }, reward: { sugarUnits: 50, shards: 4 } },
  { id: 'ms_rebirth_4', category: 'moon', condition: { type: 'rebirths', value: 4 }, reward: { sugarUnits: 60, shards: 5 } },
  { id: 'ms_rebirth_5', category: 'moon', condition: { type: 'rebirths', value: 5 }, reward: { sugarUnits: 70, shards: 6 } },
  { id: 'ms_rebirth_6', category: 'moon', condition: { type: 'rebirths', value: 6 }, reward: { sugarUnits: 80, shards: 8 } },
  { id: 'ms_rebirth_7', category: 'moon', condition: { type: 'rebirths', value: 7 }, reward: { sugarUnits: 100, shards: 10 } },

  // ── なかよし（friend）──
  { id: 'ms_friend_5', category: 'friend', condition: { type: 'affection', value: 5 }, reward: { sugarUnits: 15 } },
  { id: 'ms_friend_30', category: 'friend', condition: { type: 'affection', value: 30 }, reward: { sugarUnits: 40 } },
  { id: 'ms_friend_150', category: 'friend', condition: { type: 'affection', value: 150 }, reward: { sugarUnits: 80, shards: 2 } },
  { id: 'ms_friend_1000', category: 'friend', condition: { type: 'affection', value: 1000 }, reward: { sugarUnits: 150, shards: 5 } },
  { id: 'ms_friend_5000', category: 'friend', condition: { type: 'affection', value: 5000 }, reward: { sugarUnits: 300, shards: 10 } },
  { id: 'ms_talk_30', category: 'friend', condition: stat('talks', 30), reward: { sugarUnits: 20 } },

  // ── おかし工房（sweets）──
  { id: 'ms_exchange_1', category: 'sweets', condition: stat('exchanged', 1), reward: { sugarUnits: 10 } },
  { id: 'ms_exchange_10000', category: 'sweets', condition: stat('exchanged', 10000), reward: { sugarUnits: 60 } },
  { id: 'ms_sugar_1e6', category: 'sweets', condition: stat('sugarEarned', 1e6), reward: { sugarUnits: 60, shards: 1 } },
  { id: 'ms_upgrades_100', category: 'sweets', condition: stat('upgradesBought', 100), reward: { sugarUnits: 50 } },
];

export const MISSION_MAP: Readonly<Record<string, MissionDef>> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

/** 条件の進捗（UI 表示用）。複合条件は最も遅れている要素で表す */
export function conditionProgress(c: UnlockCondition, ctx: UnlockContext): { current: number; target: number } {
  switch (c.type) {
    case 'always':
      return { current: 1, target: 1 };
    case 'totalEarned':
      return { current: ctx.totalEarned, target: c.value };
    case 'affection':
      return { current: ctx.affection, target: c.value };
    case 'collectionCount':
      return { current: ctx.collectionCount, target: c.value };
    case 'item':
      return { current: ctx.hasItem(c.itemId) ? 1 : 0, target: 1 };
    case 'feverCount':
      return { current: ctx.feverCount, target: c.value };
    case 'rebirths':
      return { current: ctx.rebirths, target: c.value };
    case 'upgradeLevel':
      return { current: ctx.upgradeLevel(c.upgradeId), target: c.value };
    case 'stat':
      return { current: ctx.stat(c.key), target: c.value };
    case 'mission':
      return { current: ctx.missionDone(c.missionId) ? 1 : 0, target: 1 };
    case 'outfit':
      return { current: ctx.hasOutfit(c.outfitId) ? 1 : 0, target: 1 };
    case 'all': {
      let worst = { current: 1, target: 1 };
      let worstRatio = Infinity;
      for (const cc of c.conditions) {
        const p = conditionProgress(cc, ctx);
        const r = p.target > 0 ? p.current / p.target : 1;
        if (r < worstRatio) {
          worstRatio = r;
          worst = p;
        }
      }
      return worst;
    }
    default:
      return { current: 0, target: 1 };
  }
}
