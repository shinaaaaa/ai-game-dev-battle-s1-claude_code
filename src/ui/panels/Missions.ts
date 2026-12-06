import { bus } from '../../core/events';
import type { UiCtx } from '../context';
import { el, button, iconNode } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';
import { canClaim, claimMission, missions, type MissionView } from '../compat';

type Filter = 'todo' | 'done';

/** おねがいごと（ミッション）一覧 */
export function openMissions(ctx: UiCtx, focusId?: string): void {
  let filter: Filter = 'todo';
  const content = el('div', 'mis');

  const head = el('div', 'mis-head');
  const ring = el('div', 'mis-ring');
  const ringNum = el('b');
  ring.append(ringNum);
  const headTx = el('div', 'mis-head-tx');
  const headMain = el('div', 'mis-head-main');
  const headSub = el('div', 'mis-head-sub', 'ミルティの ちいさな おねがいを かなえてあげよう');
  headTx.append(headMain, headSub);
  const claimAll = button('btn btn-claim btn-claim-all', 'まとめて うけとる', 'まとめてうけとる');
  head.append(ring, headTx);

  const tabs = el('div', 'tabs tabs-2');
  tabs.setAttribute('role', 'tablist');
  const tabBtns = new Map<Filter, HTMLButtonElement>();
  for (const [id, label] of [
    ['todo', 'かなえたい'],
    ['done', 'かなえた'],
  ] as Array<[Filter, string]>) {
    const b = button('tab', label, label);
    b.setAttribute('role', 'tab');
    b.dataset.tab = id;
    b.addEventListener('click', () => {
      if (filter === id) return;
      filter = id;
      ctx.audio.playSe('button');
      render(true);
    });
    tabBtns.set(id, b);
    tabs.append(b);
  }
  const list = el('div', 'mis-list');
  content.append(head, claimAll, tabs, list);

  const claim = (m: MissionView, btn: HTMLElement, card: HTMLElement): boolean => {
    if (!canClaim(ctx.game)) {
      ctx.toast('うけとりは じゅんびちゅう…', '🌙');
      return false;
    }
    if (!claimMission(ctx.game, m.id)) {
      ctx.audio.playSe('error');
      return false;
    }
    ctx.audio.playSe('collectBig');
    const p = ctx.centerOf(btn);
    ctx.fx.burst(p.x, p.y, { count: 22, speed: 220, shape: ['star', 'sparkle', 'heart'], life: 0.9 });
    if (m.rewardSugar) ctx.fx.popLabel(p.x, p.y - 24, `+${formatNumber(m.rewardSugar)}`, { fill: '#fff', stroke: '#b07bff', size: 22 });
    card.classList.add('stamped');
    ctx.vibrate([20, 30, 40]);
    return true;
  };

  const buildCard = (m: MissionView): HTMLElement => {
    const ready = m.done && !m.claimed;
    const card = el('div', `mis-card ${ready ? 'ready' : ''} ${m.claimed ? 'claimed' : ''} ${m.done ? 'done' : ''}`);
    card.dataset.id = m.id;
    const ic = el('div', 'mis-ico');
    ic.append(iconNode(m.icon));
    const mid = el('div', 'mis-mid');
    mid.append(el('div', 'mis-title', m.title));
    if (m.description) mid.append(el('div', 'mis-desc', m.description));
    const bar = el('div', 'mis-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(m.target));
    bar.setAttribute('aria-valuenow', String(m.progress));
    const fill = el('i', 'mis-fill');
    fill.style.setProperty('--p', String(Math.min(1, m.progress / Math.max(1, m.target))));
    bar.append(fill, el('span', 'mis-bar-tx', `${formatNumber(m.progress)} / ${formatNumber(m.target)}`));
    mid.append(bar);
    if (m.rewardText) {
      const rw = el('div', 'mis-reward');
      const ri = el('span', 'mis-reward-ico');
      ri.innerHTML = m.rewardOutfit ? ICONS.dress : ICONS.sugar;
      rw.append(ri, el('span', '', m.rewardText));
      mid.append(rw);
    }
    card.append(ic, mid);
    if (ready) {
      const b = button('btn btn-claim', 'うけとる', `${m.title}のごほうびをうけとる`);
      b.addEventListener('click', () => {
        if (claim(m, b, card)) window.setTimeout(() => render(), 650);
      });
      card.append(b);
    } else if (m.claimed) {
      card.append(el('span', 'mis-stamp', 'かなえた！'));
    }
    if (focusId === m.id) {
      card.classList.add('focus');
      requestAnimationFrame(() => card.scrollIntoView({ block: 'center' }));
    }
    return card;
  };

  let sig = '';
  const render = (resetScroll = false) => {
    const all = missions(ctx.game);
    const total = all.length;
    const done = all.filter((m) => m.done).length;
    const ready = all.filter((m) => m.done && !m.claimed);
    const pct = total ? Math.floor((done / total) * 100) : 0;
    ring.style.setProperty('--p', String(pct));
    ringNum.textContent = `${done}`;
    headMain.textContent = total ? `${done} / ${total} こ かなえた` : 'おねがいごと';
    claimAll.hidden = ready.length < 2;
    claimAll.textContent = `まとめて うけとる（${ready.length}）`;
    for (const [id, b] of tabBtns) {
      b.classList.toggle('active', id === filter);
      b.setAttribute('aria-selected', String(id === filter));
    }
    const shown = all
      .filter((m) => (filter === 'todo' ? !m.claimed : m.claimed))
      .sort((a, b) => Number(b.done && !b.claimed) - Number(a.done && !a.claimed) || b.progress / b.target - a.progress / a.target);
    const nsig = filter + '|' + shown.map((m) => `${m.id}:${m.progress}:${m.done}:${m.claimed}`).join(',');
    if (nsig === sig && !resetScroll) return;
    sig = nsig;
    list.innerHTML = '';
    if (!total) list.append(el('div', 'empty', 'おねがいごとは まだ ないみたい…\nもうすこし あそんでみてね。'));
    else if (!shown.length) list.append(el('div', 'empty', filter === 'todo' ? 'ぜんぶ かなえちゃった！ ありがとう！' : 'まだ かなえた おねがいは ないよ。'));
    for (const m of shown) list.append(buildCard(m));
    if (resetScroll) modal.body.scrollTop = 0;
  };

  claimAll.addEventListener('click', () => {
    const ready = missions(ctx.game).filter((m) => m.done && !m.claimed);
    let n = 0;
    for (const m of ready) {
      const card = list.querySelector<HTMLElement>(`.mis-card[data-id="${CSS.escape(m.id)}"]`);
      if (claim(m, card?.querySelector('.btn-claim') ?? claimAll, card ?? claimAll)) n++;
    }
    if (n) window.setTimeout(() => render(), 650);
  });

  let pending = false;
  const off = bus.on('state:changed', () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      render();
    });
  });
  const off2 = bus.on('mission:complete', () => render());

  const modal = ctx.modals.open({
    title: 'おねがいごと',
    icon: ICONS.wish,
    content,
    cls: 'panel-missions',
    onClose: () => {
      off();
      off2();
      ctx.refreshPrefs();
    },
  });
  render();
}
