import { store } from '../../core/store';
import type { UiCtx } from '../context';
import { el, button } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';
import { lowCoinsLine } from '../Hud';
import { previewExchange } from '../views';

type Preset = 10 | 100 | 'half';

/**
 * おかし工房（ゆめコイン → スターシュガーの両替）。
 * 残機（ゆめコイン）が減ることを大きく見せて、悩ませる。
 */
export function buildExchange(ctx: UiCtx): { el: HTMLElement; update: () => void } {
  let preset: Preset = 10;
  const root = el('section', 'kobo');
  root.setAttribute('aria-label', 'おかし工房');

  const head = el('div', 'kobo-head');
  const hi = el('span', 'kobo-ico');
  hi.innerHTML = ICONS.sugar;
  const rateEl = el('span', 'kobo-rate');
  head.append(hi, el('b', 'kobo-title', 'おかし工房'), rateEl);

  const flow = el('div', 'kobo-flow');
  const from = el('div', 'kobo-box kobo-from');
  const fromIco = el('span', 'kobo-box-ico');
  fromIco.innerHTML = ICONS.coin;
  const fromNow = el('b', 'kobo-now');
  const fromAfter = el('span', 'kobo-after');
  from.append(fromIco, el('span', 'kobo-cap', 'ゆめコイン'), fromNow, fromAfter);
  const arrow = el('div', 'kobo-arrow');
  arrow.append(el('i'), el('i'), el('i'));
  const to = el('div', 'kobo-box kobo-to');
  const toIco = el('span', 'kobo-box-ico');
  toIco.innerHTML = ICONS.sugar;
  const toGain = el('b', 'kobo-now');
  const toAfter = el('span', 'kobo-after');
  to.append(toIco, el('span', 'kobo-cap', 'スターシュガー'), toGain, toAfter);
  flow.append(from, arrow, to);

  const presets = el('div', 'kobo-presets');
  const pBtns = new Map<Preset, HTMLButtonElement>();
  for (const [p, label] of [
    [10, '10まい'],
    [100, '100まい'],
    ['half', 'はんぶん'],
  ] as Array<[Preset, string]>) {
    const b = button('kobo-chip', label, `${label}こうかん`);
    b.addEventListener('click', () => {
      preset = p;
      ctx.audio.playSe('button');
      update();
    });
    pBtns.set(p, b);
    presets.append(b);
  }
  const warn = el('div', 'kobo-warn');
  const go = button('btn btn-kobo', 'こうかんする', 'こうかんする');
  const row = el('div', 'kobo-row');
  row.append(presets, go);
  root.append(head, flow, row, warn);

  /** 両替する枚数（手元に残す分＝exchangeReserve は使えない） */
  const amount = (): number => {
    const e = ctx.game.getEconomy();
    const c = Math.max(0, Math.floor(store.data.coins));
    const want = preset === 'half' ? Math.floor(c / 2) : preset;
    return Math.max(0, Math.min(e.exchangeMax, want));
  };

  function update(): void {
    const e = ctx.game.getEconomy();
    rateEl.innerHTML = '';
    const per = e.sugarPerCoin > 0 ? 1 / e.sugarPerCoin : e.exchangeRate;
    rateEl.append(`${formatNumber(Math.ceil(per * 10) / 10)}まい → 1こ`);
    const coins = Math.floor(store.data.coins);
    const n = amount();
    const gain = previewExchange(e, n);
    const left = coins - n;
    fromNow.textContent = formatNumber(coins);
    fromAfter.textContent = `→ ${formatNumber(left)}`;
    toGain.textContent = `+${formatNumber(gain)}`;
    toAfter.textContent = `→ ${formatNumber((store.data.sugar ?? 0) + gain)}`;
    for (const [p, b] of pBtns) {
      b.classList.toggle('active', p === preset);
      b.setAttribute('aria-pressed', String(p === preset));
    }
    const danger = n > 0 && left <= lowCoinsLine(e.bet);
    root.classList.toggle('danger', danger);
    from.classList.toggle('drain', n > 0);
    warn.textContent =
      gain <= 0
        ? `ゆめコインが たりないみたい…（${formatNumber(e.exchangeReserve)}まいは てもとに のこすよ）`
        : danger
          ? `のこりの ゆめコインが ${formatNumber(left)}まいに なっちゃう…！`
          : `ゆめコインを ${formatNumber(n)}まい つかうよ`;
    warn.classList.toggle('alert', danger || gain <= 0);
    go.disabled = gain <= 0 || n <= 0;
  }

  go.addEventListener('click', async () => {
    const n = amount();
    const left = Math.floor(store.data.coins) - n;
    if (left <= lowCoinsLine(ctx.game.getEconomy().bet)) {
      const ok = await ctx.modals.confirm({
        title: 'ほんとうに こうかんする？',
        message: `ゆめコインが のこり ${formatNumber(left)}まい に なっちゃうよ。\nコインが なくなると、あそべなくなっちゃうかも…`,
        ok: 'こうかんする',
        cancel: 'やめておく',
        danger: true,
      });
      if (!ok) return;
    }
    const got = ctx.game.exchange(n);
    if (got <= 0) {
      root.classList.remove('shake');
      void root.offsetWidth;
      root.classList.add('shake');
      update();
      return;
    }
    const a = ctx.centerOf(fromIco);
    const b = ctx.centerOf(toIco);
    ctx.fx.popLabel(a.x, a.y - 10, `-${formatNumber(n)}`, { fill: '#ffe9f0', stroke: '#e0607e', size: 18, life: 1.1 });
    ctx.fx.burst(a.x, a.y, { count: 8, speed: 120, colors: ['#ffe08a', '#fff4c2', '#ffffff'], shape: 'dot', life: 0.5, size: 4 });
    ctx.fx.burst(b.x, b.y, { count: 18, speed: 200, colors: ['#ffd3ec', '#c9b6ff', '#ffffff', '#b5f0e0'], shape: ['star', 'sparkle'], life: 0.9 });
    ctx.fx.popLabel(b.x, b.y - 16, `+${formatNumber(got)}`, { fill: '#ffffff', stroke: '#a477ff', size: 22 });
    to.classList.remove('pop');
    void to.offsetWidth;
    to.classList.add('pop');
    ctx.vibrate(20);
    update();
  });

  update();
  return { el: root, update };
}
