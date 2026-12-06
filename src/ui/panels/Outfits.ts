import { bus } from '../../core/events';
import { CharaPortrait } from '../Chara';
import type { UiCtx } from '../context';
import { el, button } from '../dom';
import { canSetOutfit, outfits, setOutfit, type OutfitView } from '../compat';

/** 「ミルティ」画面のきせかえタブ */
export function buildOutfits(ctx: UiCtx): { el: HTMLElement; dispose: () => void } {
  const root = el('div', 'outfit');
  const stage = el('div', 'outfit-stage');
  const preview = new CharaPortrait('outfit-preview', null);
  preview.setExpression('smile');
  const spot = el('div', 'outfit-spot');
  for (let i = 0; i < 6; i++) spot.append(el('i', 'twinkle'));
  stage.append(spot, preview.el);
  const info = el('div', 'outfit-info');
  const name = el('div', 'outfit-name');
  const desc = el('div', 'outfit-desc');
  const action = el('div', 'outfit-action');
  info.append(name, desc, action);
  const grid = el('div', 'outfit-grid');
  root.append(stage, info, grid);

  let selected: string | null = null;

  const render = () => {
    const list = outfits(ctx.game);
    const worn = list.find((o) => o.worn)?.id ?? 'default';
    if (!selected || !list.some((o) => o.id === selected)) selected = worn;
    const cur = list.find((o) => o.id === selected) as OutfitView;
    preview.setOutfit(cur.id);
    preview.el.classList.toggle('locked', !cur.owned);
    stage.style.setProperty('--outfit', cur.color);
    name.textContent = cur.owned ? cur.name : '？？？';
    desc.textContent = cur.owned ? cur.description : `にゅうしゅ：${cur.hint}`;
    desc.classList.toggle('hint', !cur.owned);
    action.innerHTML = '';
    if (!cur.owned) {
      action.append(el('span', 'outfit-badge lock', 'まだ もっていないよ'));
    } else if (cur.worn) {
      action.append(el('span', 'outfit-badge worn', 'いま きているよ'));
    } else {
      const b = button('btn btn-primary', 'これに きがえる', `${cur.name}にきがえる`);
      b.addEventListener('click', () => {
        if (!canSetOutfit(ctx.game)) {
          ctx.toast('きがえは じゅんびちゅう…', '👗');
          return;
        }
        if (!setOutfit(ctx.game, cur.id)) {
          ctx.audio.playSe('error');
          return;
        }
        ctx.audio.playSe('unlock');
        const p = ctx.centerOf(preview.el);
        ctx.fx.burst(p.x, p.y, { count: 28, speed: 240, shape: ['star', 'sparkle', 'heart'], life: 1 });
        preview.setExpression('joy');
        stage.classList.remove('changed');
        void stage.offsetWidth;
        stage.classList.add('changed');
        render();
      });
      action.append(b);
    }

    grid.innerHTML = '';
    for (const o of list) {
      const card = button(`outfit-card ${o.owned ? 'owned' : 'locked'} ${o.worn ? 'worn' : ''} ${o.id === selected ? 'sel' : ''}`, '', o.owned ? o.name : 'みにゅうしゅの おようふく');
      card.style.setProperty('--outfit', o.color);
      const thumb = new CharaPortrait('outfit-thumb', o.id);
      thumb.setExpression('normal');
      card.append(thumb.el, el('span', 'outfit-card-name', o.owned ? o.name : '？？？'));
      if (o.worn) card.append(el('span', 'outfit-card-worn', 'きている'));
      if (!o.owned) card.append(el('span', 'outfit-card-hint', o.hint));
      card.addEventListener('click', () => {
        selected = o.id;
        ctx.audio.playSe('button');
        render();
      });
      grid.append(card);
    }
  };
  render();

  const offs = [bus.on('outfit:changed', () => render()), bus.on('outfit:unlocked', () => render())];
  return { el: root, dispose: () => offs.forEach((f) => f()) };
}
