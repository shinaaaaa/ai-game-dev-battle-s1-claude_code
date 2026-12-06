import { store } from '../../core/store';
import { COIN_INFO, COLLECTIBLES } from '../../data';
import type { CoinKind } from '../../core/types';
import type { CollectibleDef } from '../../data/schema';
import type { UiCtx } from '../context';
import { el, button, iconNode } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';
import { collectionSets } from '../compat';

type Cat = 'all' | CollectibleDef['category'] | 'coins' | 'sets';
const CATS: Array<[Cat, string]> = [
  ['all', 'すべて'],
  ['sweets', 'スイーツ'],
  ['star', '星座'],
  ['memento', '思い出'],
  ['unicorn', 'ユニコーン'],
  ['moon', 'つき'],
  ['coins', 'コイン'],
  ['sets', 'セット'],
];
const COIN_ICON: Record<CoinKind, string> = { dream: '🪙', star: '⭐', moon: '🌙', heart: '💗', unicorn: '🦄', rainbow: '🌈' };
const COIN_COLOR: Record<CoinKind, string> = { dream: '#fff3a8', star: '#ffe680', moon: '#d9ccff', heart: '#ffb7d5', unicorn: '#e3d6ff', rainbow: '#b5f0e0' };

export const CATEGORY_LABEL: Record<CollectibleDef['category'], string> = {
  sweets: 'スイーツ',
  star: '星座のかけら',
  memento: '思い出の品',
  unicorn: 'ユニコーン',
  moon: 'つき',
};

export function stars(r: number): string {
  return '★'.repeat(r) + '☆'.repeat(Math.max(0, 5 - r));
}

export function openCollection(ctx: UiCtx, focusId?: string): void {
  let cat: Cat = 'all';
  const content = el('div', 'col');
  const owned = () => store.data.collection ?? {};

  const total = COLLECTIBLES.length;
  const got = COLLECTIBLES.filter((c) => owned()[c.id]).length;
  const pct = total ? Math.floor((got / total) * 100) : 0;

  const sets = collectionSets();
  const summary = el('div', 'col-summary');
  const ring = el('div', 'col-ring');
  ring.style.setProperty('--p', String(pct));
  ring.append(el('b', '', `${pct}%`));
  const sText = el('div', 'col-sum-text');
  sText.append(el('div', 'col-sum-main', `${got} / ${total} しゅるい`), el('div', 'col-sum-sub', 'プッシャーから転がりでた、たからもの'));
  summary.append(ring, sText);

  const chips = el('div', 'chips');
  const presentCats = new Set(COLLECTIBLES.map((c) => c.category));
  const chipBtns: Array<[Cat, HTMLButtonElement]> = [];
  for (const [id, label] of CATS) {
    if (id === 'sets' && !sets.length) continue;
    if (id !== 'all' && id !== 'coins' && id !== 'sets' && !presentCats.has(id)) continue;
    const b = button('chip', label, `${label}で絞り込み`);
    b.addEventListener('click', () => {
      cat = id;
      ctx.audio.playSe('button');
      renderGrid();
    });
    chipBtns.push([id, b]);
    chips.append(b);
  }
  const grid = el('div', 'col-grid');
  content.append(summary, chips, grid);

  const openDetail = (c: CollectibleDef) => {
    const rec = owned()[c.id];
    const box = el('div', `col-detail rarity-${c.rarity}`);
    const ic = el('div', 'col-detail-ico');
    ic.style.setProperty('--item', c.color || '#ffb7d5');
    ic.append(iconNode(c.icon));
    for (let i = 0; i < 5; i++) ic.append(el('i', 'twinkle'));
    const name = el('div', 'col-detail-name', c.name);
    const meta = el('div', 'col-detail-meta');
    meta.append(el('span', 'rar', stars(c.rarity)), el('span', 'cat', CATEGORY_LABEL[c.category] ?? c.category));
    const count = el('div', 'col-detail-count', `もっている数：${formatNumber(rec?.count ?? 0)}`);
    const flavor = el('p', 'col-detail-flavor', c.flavor);
    box.append(ic, name, meta, flavor, count);
    if (rec?.firstAt) {
      const d = new Date(rec.firstAt);
      box.append(el('div', 'col-detail-date', `はじめて見つけた日：${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`));
    }
    ctx.modals.open({ title: c.name, kind: 'dialog', content: box, cls: 'dialog-item' });
  };

  const renderGrid = () => {
    for (const [id, b] of chipBtns) {
      b.classList.toggle('active', id === cat);
      b.setAttribute('aria-pressed', String(id === cat));
    }
    grid.innerHTML = '';
    grid.classList.toggle('col-grid-sets', cat === 'sets');
    if (cat === 'sets') {
      const own = owned();
      for (const st of sets) {
        const have = st.items.filter((id) => own[id]).length;
        const complete = have >= st.items.length;
        const card = el('div', `col-set ${complete ? 'complete' : ''}`);
        const top = el('div', 'col-set-top');
        top.append(el('b', 'col-set-name', st.name), el('span', 'col-set-num', `${have} / ${st.items.length}`));
        const bar = el('div', 'mis-bar');
        const fill = el('i', 'mis-fill');
        fill.style.setProperty('--p', String(st.items.length ? have / st.items.length : 0));
        bar.append(fill);
        const icons = el('div', 'col-set-icons');
        for (const id of st.items) {
          const def = COLLECTIBLES.find((c) => c.id === id);
          const got = !!own[id];
          const ic = el('span', `col-set-ico ${got ? 'got' : ''}`);
          if (got && def) ic.append(iconNode(def.icon));
          else ic.textContent = '？';
          icons.append(ic);
        }
        card.append(top, bar, icons);
        if (st.rewardText) card.append(el('div', 'col-set-reward', `${complete ? '🎀 たっせい！' : 'そろえると'}：${st.rewardText}`));
        grid.append(card);
      }
      return;
    }
    if (cat === 'coins') {
      for (const k of Object.keys(COIN_INFO) as CoinKind[]) {
        const info = COIN_INFO[k];
        const card = button('col-card got', '', info.name);
        const ic = el('div', 'col-ico');
        ic.style.setProperty('--item', COIN_COLOR[k]);
        ic.append(iconNode(COIN_ICON[k]));
        card.append(ic, el('div', 'col-name', info.name));
        card.addEventListener('click', () => {
          const box = el('div', 'col-detail');
          const big = el('div', 'col-detail-ico');
          big.style.setProperty('--item', COIN_COLOR[k]);
          big.append(iconNode(COIN_ICON[k]));
          for (let i = 0; i < 5; i++) big.append(el('i', 'twinkle'));
          box.append(big, el('div', 'col-detail-name', info.name), el('div', 'col-detail-count', info.description), el('p', 'col-detail-flavor', info.flavor));
          ctx.modals.open({ title: info.name, kind: 'dialog', content: box, cls: 'dialog-item' });
        });
        grid.append(card);
      }
      return;
    }
    const items = COLLECTIBLES.filter((c) => cat === 'all' || c.category === cat);
    if (!items.length) {
      grid.append(el('div', 'empty', 'まだなにも見つかっていないみたい…'));
      return;
    }
    const own = owned();
    for (const c of items) {
      const rec = own[c.id];
      const card = button(`col-card ${rec ? 'got' : 'unknown'} rarity-${c.rarity}`, '', rec ? c.name : 'みはっけんのアイテム');
      const ic = el('div', 'col-ico');
      if (rec) {
        ic.style.setProperty('--item', c.color || '#ffb7d5');
        ic.append(iconNode(c.icon));
      } else {
        ic.append(el('span', 'qmark', '？'));
      }
      card.append(ic);
      card.append(el('div', 'col-name', rec ? c.name : '？？？'));
      card.append(el('div', 'col-rar', rec ? stars(c.rarity) : ''));
      if (rec && rec.count > 1) card.append(el('span', 'col-count', `×${formatNumber(rec.count)}`));
      if (rec) {
        card.addEventListener('click', () => openDetail(c));
      } else {
        card.addEventListener('click', () => ctx.audio.playSe('error'));
      }
      if (focusId === c.id) {
        card.classList.add('focus');
        requestAnimationFrame(() => card.scrollIntoView({ block: 'center' }));
      }
      grid.append(card);
    }
  };

  ctx.modals.open({ title: 'コレクション', icon: ICONS.box, content, cls: 'panel-collection' });
  renderGrid();
  if (focusId) {
    const c = COLLECTIBLES.find((x) => x.id === focusId);
    if (c && owned()[c.id]) openDetail(c);
  }
}
