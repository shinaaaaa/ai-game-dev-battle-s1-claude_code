import { store } from '../../core/store';
import { AFFECTION_LEVELS, PROFILE } from '../../data';
import { CharaPortrait } from '../Chara';
import type { UiCtx } from '../context';
import { el, uiPrefs, saveUiPrefs } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';

export function unseenProfileCount(): number {
  const seen = new Set(uiPrefs().seenProfile);
  return (store.data.profileUnlocked ?? []).filter((id) => !seen.has(id) && PROFILE.some((p) => p.id === id)).length;
}

/** なかよし度の段階：現在値以下で最大のしきい値の段階（AFFECTION_LEVELS は threshold 昇順） */
export function affectionStage(value: number): { index: number; name: string; next: number | null } {
  let index = -1;
  let best = -Infinity;
  let next: number | null = null;
  AFFECTION_LEVELS.forEach((l, i) => {
    if (l.threshold <= value && l.threshold >= best) {
      best = l.threshold;
      index = i;
    } else if (l.threshold > value && (next === null || l.threshold < next)) {
      next = l.threshold;
    }
  });
  return { index: Math.max(0, index), name: index >= 0 ? AFFECTION_LEVELS[index].name : '', next };
}

export function openProfile(ctx: UiCtx): void {
  const unlocked = new Set(store.data.profileUnlocked ?? []);
  const content = el('div', 'prof');
  const card = el('div', 'prof-card');
  const portrait = new CharaPortrait('prof-portrait');
  portrait.setExpression('smile');
  const head = el('div', 'prof-head');
  head.append(el('div', 'prof-kana', 'ミルティ・ルミエール'), el('div', 'prof-en', 'Milty Lumière'), el('div', 'prof-role', '見習い魔法菓子職人'));
  const aff = el('div', 'prof-aff');
  let affVal = store.data.affection ?? 0;
  let st = affectionStage(affVal);
  try {
    const a = ctx.game.getAffection?.();
    if (a && a.name) {
      affVal = a.value;
      st = { index: a.level, name: a.name, next: a.next };
    }
  } catch {
    /* データから算出した値を使う */
  }
  const hearts = el('div', 'prof-hearts');
  const maxHearts = Math.max(1, AFFECTION_LEVELS.length - 1);
  for (let i = 0; i < maxHearts; i++) {
    const h = el('span', `ph ${i < st.index ? 'on' : ''}`);
    h.innerHTML = ICONS.heart;
    hearts.append(h);
  }
  hearts.setAttribute('aria-label', `なかよし段階 ${st.index + 1} / ${AFFECTION_LEVELS.length}`);
  aff.append(el('span', 'prof-aff-label', 'なかよし度'), el('b', 'prof-aff-name', st.name || '？？？'), hearts);
  aff.append(
    el('span', 'prof-aff-num', st.next !== null ? `${formatNumber(affVal)} / つぎまで あと ${formatNumber(st.next - affVal)}` : `${formatNumber(affVal)}`),
  );
  card.append(portrait.el, head, aff);

  const table = el('dl', 'prof-table');
  if (!PROFILE.length) table.append(el('div', 'empty', 'ミルティのことは、まだよくわからない…'));
  for (const p of PROFILE) {
    const open = unlocked.has(p.id);
    const row = el('div', `prof-row ${open ? '' : 'locked'}`);
    row.append(el('dt', '', open ? p.label : '？？？'), el('dd', '', open ? p.value : '？？？'));
    table.append(row);
  }
  content.append(card, table);

  const seen = uiPrefs().seenProfile;
  for (const id of unlocked) if (!seen.includes(id)) seen.push(id);
  saveUiPrefs();

  ctx.modals.open({ title: 'ミルティ', icon: ICONS.heart, content, cls: 'panel-profile', onClose: () => ctx.refreshPrefs() });
}
