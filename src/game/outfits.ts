import type { UnlockCondition } from '../data/schema';
import type { OutfitId } from './missions';

export type { OutfitId };

/**
 * 着せ替え衣装の解放条件（見た目のみ。性能差なし）。
 * 名前と説明文はシナリオ担当の `src/data/outfits.ts`（OUTFIT_TEXTS）を参照する。
 * - mission: そのミッションの報酬として受け取ると解放
 * - condition: 条件を満たした時点で自動解放
 */
export interface OutfitDef {
  id: OutfitId;
  icon: string;
  condition?: UnlockCondition;
  mission?: string;
  /** 未解放時のヒント */
  hint: string;
}

export const OUTFITS: readonly OutfitDef[] = [
  { id: 'default', icon: '🎀', condition: { type: 'always' }, hint: 'さいしょから' },
  { id: 'pajama', icon: '🌙', mission: 'ms_fever_20', hint: 'おねがいごと「スターシャワー 20かい」のごほうび' },
  { id: 'magical', icon: '🪄', condition: { type: 'rebirths', value: 2 }, hint: '「月の満ち欠け」2かい' },
  { id: 'gothic', icon: '🦇', condition: { type: 'collectionCount', value: 45 }, hint: 'たからもの 45しゅるい' },
  {
    id: 'yukata', icon: '🎆',
    condition: { type: 'all', conditions: [{ type: 'rebirths', value: 4 }, { type: 'stat', key: 'jackpotWins', value: 3 }] },
    hint: '「月の満ち欠け」4かい ＆ ムーンジャックポット 3かい当選',
  },
];

export const OUTFIT_IDS: readonly OutfitId[] = OUTFITS.map((o) => o.id);

export function isOutfitId(id: string): id is OutfitId {
  return (OUTFIT_IDS as readonly string[]).includes(id);
}
