import { store } from '../../core/store';
import { PROFILE } from '../../data';
import { CharaPortrait } from '../Chara';
import type { UiCtx } from '../context';
import { el, uiPrefs, saveUiPrefs } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';

export function unseenProfileCount(): number {
  const seen = new Set(uiPrefs().seenProfile);
  return (store.data.profileUnlocked ?? []).filter((id) => !seen.has(id) && PROFILE.some((p) => p.id === id)).length;
}

/** なかよし度 → 表示用レベル（game側の level が来るまでの目安） */
let lastAffectionLevel: number | null = null;
export function setAffectionLevel(lv: number): void {
  lastAffectionLevel = lv;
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
  const affVal = store.data.affection ?? 0;
  const hearts = el('div', 'prof-hearts');
  const lv = lastAffectionLevel ?? Math.min(10, Math.floor(Math.sqrt(affVal / 10)));
  for (let i = 0; i < 5; i++) {
    const h = el('span', `ph ${i < Math.ceil(lv / 2) ? 'on' : ''}`);
    h.innerHTML = ICONS.heart;
    hearts.append(h);
  }
  aff.append(el('span', 'prof-aff-label', 'なかよし度'), hearts, el('b', 'prof-aff-num', formatNumber(affVal)));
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
