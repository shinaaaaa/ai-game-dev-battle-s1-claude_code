import type { UpgradeView } from '../../core/contracts';
import { bus } from '../../core/events';
import { store } from '../../core/store';
import type { UiCtx } from '../context';
import { el, button, holdRepeat, iconNode } from '../dom';
import { formatNumber } from '../format';
import { ICONS } from '../icons';
import { buildExchange } from './Exchange';
import { buildBet } from './Bet';

type Tab = 'sugar' | 'shards' | 'rebirth';

interface CardRefs {
  root: HTMLElement;
  lv: HTMLElement;
  eff: HTMLElement;
  btn: HTMLButtonElement;
  cost: HTMLElement;
  sig: string;
}

export function openUpgrades(ctx: UiCtx, initialTab: Tab | 'coins' = 'sugar'): void {
  let tab: Tab = initialTab === 'coins' ? 'sugar' : initialTab;
  const content = el('div', 'upg');
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const tabDefs: Array<[Tab, string, string]> = [
    ['sugar', 'シュガー', ICONS.sugar],
    ['shards', 'かけら', ICONS.shard],
    ['rebirth', '満ち欠け', ICONS.moon],
  ];
  const tabBtns = new Map<Tab, HTMLButtonElement>();
  for (const [id, label, icon] of tabDefs) {
    const b = button('tab', `<span class="tab-ico">${icon}</span>${label}`, label);
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => {
      if (tab === id) return;
      tab = id;
      ctx.audio.playSe('button');
      render(true);
    });
    tabBtns.set(id, b);
    tabs.append(b);
  }
  const wallet = el('div', 'upg-wallet');
  const kobo = buildExchange(ctx);
  const bet = buildBet(ctx);
  const list = el('div', 'upg-list');
  content.append(tabs, wallet, kobo.el, bet.el, list);

  const cards = new Map<string, CardRefs>();
  let listKey = '';
  let rebirthSig = '';

  const renderWallet = () => {
    const d = store.data;
    wallet.innerHTML = '';
    const s = el('span', 'pill pill-shard');
    s.innerHTML = ICONS.shard;
    s.append(el('b', '', formatNumber(d.moonShards)));
    if (tab === 'sugar') {
      const su = el('span', 'pill pill-sugar');
      su.innerHTML = ICONS.sugar;
      su.append(el('b', '', formatNumber(d.sugar ?? 0)));
      wallet.append(su);
    } else wallet.append(s);
    kobo.el.hidden = tab !== 'sugar';
    if (tab === 'sugar') {
      kobo.update();
      bet.update();
    } else bet.el.hidden = true;
  };

  const buildCard = (u: UpgradeView): CardRefs => {
    const root = el('div', 'upg-card');
    root.dataset.id = u.id;
    const ic = el('div', 'upg-ico');
    ic.append(iconNode(u.icon));
    const mid = el('div', 'upg-mid');
    const name = el('div', 'upg-name', u.name);
    const lv = el('span', 'upg-lv');
    name.append(lv);
    const desc = el('div', 'upg-desc', u.description);
    const eff = el('div', 'upg-eff');
    mid.append(name, desc, eff);
    const btn = button('btn btn-buy', '', `${u.name}を強化`);
    const cost = el('span', 'buy-cost');
    btn.append(el('span', 'buy-label', 'つよくする'), cost);
    root.append(ic, mid, btn);
    const refs: CardRefs = { root, lv, eff, btn, cost, sig: '' };
    holdRepeat(btn, () => {
      const cur = ctx.game.getUpgrades().find((x) => x.id === u.id);
      if (!cur || cur.locked || cur.level >= cur.maxLevel || !cur.affordable) {
        ctx.audio.playSe('error');
        root.classList.remove('shake');
        void root.offsetWidth;
        root.classList.add('shake');
        return false;
      }
      // SE（upgrade / error）は Game 側が鳴らす
      const ok = ctx.game.buyUpgrade(u.id);
      if (!ok) return false;
      const p = ctx.centerOf(btn);
      ctx.fx.burst(p.x, p.y, { count: 14, speed: 200, shape: ['star', 'sparkle'], life: 0.7 });
      root.classList.remove('flash');
      void root.offsetWidth;
      root.classList.add('flash');
      update();
      return true;
    });
    return refs;
  };

  const fillCard = (r: CardRefs, u: UpgradeView) => {
    const sig = `${u.level}|${u.cost}|${u.affordable}|${u.locked}|${u.effectText}`;
    if (sig === r.sig) return;
    r.sig = sig;
    const maxed = u.level >= u.maxLevel;
    r.root.classList.toggle('locked', u.locked);
    r.root.classList.toggle('maxed', maxed);
    r.lv.textContent = u.locked ? '' : maxed ? ' MAX' : ` Lv.${u.level}`;
    r.eff.textContent = u.locked ? `🔒 ${u.unlockHint ?? 'まだひみつ'}` : u.effectText;
    r.btn.disabled = u.locked || maxed;
    r.btn.classList.toggle('ready', !u.locked && !maxed && u.affordable);
    r.cost.innerHTML = '';
    if (maxed) r.cost.textContent = 'さいだい！';
    else if (u.locked) r.cost.textContent = '？？？';
    else {
      r.cost.innerHTML = u.currency === 'sugar' ? ICONS.sugar : ICONS.shard;
      r.cost.append(el('b', '', formatNumber(u.cost)));
    }
  };

  const renderRebirth = () => {
    list.innerHTML = '';
    listKey = '';
    cards.clear();
    const pv = ctx.game.getRebirthPreview();
    rebirthSig = `${pv.available}|${pv.shards}`;
    const box = el('div', 'rebirth');
    const moon = el('div', 'rebirth-moon');
    moon.append(el('div', 'moon-disc'), el('div', 'moon-shadow'));
    for (let i = 0; i < 6; i++) moon.append(el('i', 'twinkle'));
    const lead = el(
      'p',
      'rebirth-lead',
      'おつきさまを満ちさせると、お店の時間がまき戻って、はじめからやりなおしになるよ。そのかわり、とっておきの「月のかけら」がもらえるの。',
    );
    const stats = el('div', 'rebirth-stats');
    const r1 = el('div', 'rb-row');
    r1.append(el('span', '', 'もらえる月のかけら'));
    const v1 = el('b', 'rb-val');
    v1.innerHTML = ICONS.shard;
    v1.append(formatNumber(pv.shards));
    r1.append(v1);
    const r2 = el('div', 'rb-row');
    r2.append(el('span', '', 'これまでの満ち欠け'), el('b', 'rb-val', `${store.data.rebirths} かい`));
    stats.append(r1, r2);
    if (pv.requirement) stats.append(el('p', 'rb-req', pv.requirement));
    const go = button('btn btn-primary btn-big', '🌕 月を満ちさせる', '転生する');
    go.disabled = !pv.available;
    go.addEventListener('click', async () => {
      const ok = await ctx.modals.confirm({
        title: '月の満ち欠け',
        message: `ゆめコイン・スターシュガーと、シュガーでつよくしたものがリセットされて、月のかけらを ${formatNumber(pv.shards)} こ もらえるよ。\nコレクションと日記はそのまま残るから安心してね。\n\nほんとうに満ちさせる？`,
        ok: '満ちさせる！',
        cancel: 'まだいい',
      });
      if (ok) {
        if (ctx.game.rebirth()) modal.close(true);
        else ctx.toast('いまはまだ満ちないみたい…', '🌙');
      }
    });
    if (!pv.available) box.classList.add('unavailable');
    box.append(moon, lead, stats, go);
    list.append(box);
  };

  const update = () => {
    renderWallet();
    for (const [id, b] of tabBtns) {
      b.classList.toggle('active', id === tab);
      b.setAttribute('aria-selected', String(id === tab));
    }
    if (tab === 'rebirth') return;
    const ups = ctx.game.getUpgrades().filter((u) => u.currency === tab);
    const key = tab + ':' + ups.map((u) => u.id).join(',');
    if (key !== listKey) {
      listKey = key;
      list.innerHTML = '';
      cards.clear();
      if (!ups.length) {
        list.append(
          el('div', 'empty', tab === 'shards' ? '月のかけらをあつめると、ここにふしぎな強化がならぶよ。' : 'まだ強化できるものはないみたい…'),
        );
      }
      for (const u of ups) {
        const r = buildCard(u);
        cards.set(u.id, r);
        list.append(r.root);
      }
    }
    for (const u of ups) {
      const r = cards.get(u.id);
      if (r) fillCard(r, u);
    }
  };

  const render = (resetScroll = false) => {
    if (tab === 'rebirth') {
      for (const [id, b] of tabBtns) b.classList.toggle('active', id === tab);
      renderWallet();
      renderRebirth();
    } else {
      update();
    }
    if (resetScroll) modal.body.scrollTop = 0;
  };

  let pending = false;
  const off = bus.on('state:changed', () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (tab === 'rebirth') {
        renderWallet();
        // 開いている間に条件を満たした／かけら数が変わったら表示を作り直す（ボタンが disabled のまま残らないように）
        const pv = ctx.game.getRebirthPreview();
        const sig = `${pv.available}|${pv.shards}`;
        if (sig !== rebirthSig) renderRebirth();
      } else update();
    });
  });

  const modal = ctx.modals.open({
    title: 'つよくする',
    icon: ICONS.wand,
    content,
    cls: 'panel-upgrades',
    onClose: off,
  });
  render();
}
