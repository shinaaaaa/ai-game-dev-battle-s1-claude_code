import { bus } from '../../core/events';
import type { UiCtx } from '../context';
import { el, button } from '../dom';
import { formatNumber } from '../format';

/**
 * ベット（ほしのおさら）の選択。1回の投入で bet 枚つかい、拾ったコインの払い戻しも bet 倍。
 * buildBet は「つよくする」画面に埋め込む版、openBet は HUD から開くダイアログ版。
 */
export function buildBet(ctx: UiCtx): { el: HTMLElement; update: () => void } {
  const root = el('section', 'bet');
  root.setAttribute('aria-label', 'ベット');
  const head = el('div', 'bet-head');
  head.append(el('b', 'bet-title', 'ほしのおさら（ベット）'), el('span', 'bet-tag', 'ハイリスク・ハイリターン'));
  const opts = el('div', 'bet-opts');
  opts.setAttribute('role', 'radiogroup');
  const note = el('div', 'bet-note');
  root.append(head, opts, note);
  let sig = '';

  function update(): void {
    const e = ctx.game.getEconomy();
    root.hidden = e.betMaxLevel <= 0;
    const nsig = `${e.betLevel}|${e.betOptions.join(',')}`;
    if (nsig !== sig) {
      sig = nsig;
      opts.innerHTML = '';
      e.betOptions.forEach((b, lv) => {
        const btn = button(`bet-opt lv${Math.min(lv, 4)} ${lv === e.betLevel ? 'active' : ''}`, '', `ベット ${b}まい`);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(lv === e.betLevel));
        btn.append(el('span', 'bet-x', `×${formatNumber(b)}`), el('span', 'bet-sub', lv === 0 ? 'のんびり' : lv === e.betOptions.length - 1 ? 'どきどき' : ''));
        btn.addEventListener('click', () => {
          if (lv === ctx.game.getEconomy().betLevel) return;
          if (!ctx.game.setBet(lv)) return;
          const p = ctx.centerOf(btn);
          ctx.fx.burst(p.x, p.y, { count: 10 + lv * 6, speed: 140 + lv * 40, shape: ['star', 'sparkle'], life: 0.7 });
          ctx.vibrate(15 + lv * 10);
          update();
        });
        opts.append(btn);
      });
    }
    note.textContent = `1かい ${formatNumber(e.bet)}まい つかって、ひろったコインも ${formatNumber(e.bet)}ばいで もどってくるよ`;
    root.classList.toggle('risky', e.betLevel > 0);
  }
  update();
  return { el: root, update };
}

export function openBet(ctx: UiCtx): void {
  const b = buildBet(ctx);
  const off = bus.on('state:changed', () => b.update());
  ctx.modals.open({ title: 'ベット', kind: 'dialog', content: b.el, cls: 'dialog-bet', onClose: off });
}
