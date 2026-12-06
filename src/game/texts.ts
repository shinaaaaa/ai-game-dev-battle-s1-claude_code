/**
 * シナリオ担当のテキストデータ（src/data/missions.ts / outfits.ts）を「あれば」読む。
 * ファイルが無い・該当 ID が無い場合は ID をそのまま表示する（ロジックとデータを独立にマージできるように）。
 */
type TextMap = Record<string, { name: string; description: string } | undefined>;

const missionMods = import.meta.glob<{ MISSION_TEXTS?: TextMap }>('../data/missions.ts', { eager: true });
const outfitMods = import.meta.glob<{ OUTFIT_TEXTS?: TextMap }>('../data/outfits.ts', { eager: true });

function pick(mods: Record<string, Record<string, TextMap | undefined>>, key: string): TextMap {
  for (const m of Object.values(mods)) {
    const t = m?.[key];
    if (t && typeof t === 'object') return t;
  }
  return {};
}

const MISSION_TEXTS = pick(missionMods as never, 'MISSION_TEXTS');
const OUTFIT_TEXTS = pick(outfitMods as never, 'OUTFIT_TEXTS');

export function missionText(id: string): { name: string; description: string } {
  const t = MISSION_TEXTS[id];
  return { name: t?.name || id, description: t?.description ?? '' };
}

export function outfitText(id: string): { name: string; description: string } {
  const t = OUTFIT_TEXTS[id];
  return { name: t?.name || id, description: t?.description ?? '' };
}
