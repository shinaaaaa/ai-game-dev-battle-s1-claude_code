import type { GameAPI } from '../core/contracts';
import { store } from '../core/store';
import { el, button } from './dom';
import { formatNumber, formatSecShort } from './format';
import { ICONS } from './icons';

/** ゆめコインがこの枚数以下になったら、ゆっくり点滅して「ひりつき」を出す */
export const LOW_COINS = 20;
export function lowCoinsLine(bet: number): number {
  return Math.max(LOW_COINS, bet * 10);
}

/**
 * 上部HUD：ゆめコイン（残機・カウントアップ）・スターシュガー・月のかけら・毎秒の目安・フィーバーゲージ・せってい
 */
export class Hud {
  readonly el: HTMLElement;
  readonly coinPill: HTMLElement;
  readonly sugarPill: HTMLElement;
  readonly shardPill: HTMLElement;
  readonly feverBtn: HTMLButtonElement;
  readonly gearBtn: HTMLButtonElement;
  readonly betBtn: HTMLButtonElement;
  private betNum: HTMLElement;
  private coinNum: HTMLElement;
  private sugarNum: HTMLElement;
  private shardNum: HTMLElement;
  private shownSugar = -1;
  private rateEl: HTMLElement;
  private feverFill: HTMLElement;
  private feverWrap: HTMLElement;
  private feverLabel: HTMLElement;
  private shownCoins = 0;
  private targetCoins = 0;
  private shownShards = -1;
  private countRaf = 0;
  private gauge = 0;
  private feverRaf = 0;
  private rateLog: Array<[number, number]> = [];
  private startedAt = performance.now();

  constructor(private game: GameAPI, onFever: () => void, onSettings: () => void, onBet: () => void) {
    this.el = el('div', 'hud');
    const row = el('div', 'hud-row');

    this.coinPill = el('div', 'pill hud-coins');
    this.coinPill.setAttribute('role', 'status');
    this.coinPill.setAttribute('aria-label', 'ゆめコイン（のこり）');
    const ci = el('span', 'hud-ico');
    ci.innerHTML = ICONS.coin;
    this.coinNum = el('span', 'hud-num', '0');
    this.rateEl = el('span', 'hud-rate', '');
    const coinTexts = el('div', 'hud-coin-texts');
    coinTexts.append(el('span', 'hud-cap', 'ゆめコイン'), this.coinNum);
    this.coinPill.append(ci, coinTexts);

    this.sugarPill = el('div', 'pill hud-sugar');
    this.sugarPill.setAttribute('aria-label', 'スターシュガー');
    const sui = el('span', 'hud-ico');
    sui.innerHTML = ICONS.sugar;
    this.sugarNum = el('span', 'hud-num hud-num-sugar', '0');
    const sugarTexts = el('div', 'hud-coin-texts');
    sugarTexts.append(el('span', 'hud-cap', 'スターシュガー'), this.sugarNum);
    this.sugarPill.append(sui, sugarTexts);

    this.gearBtn = button('hud-gear nav-settings', ICONS.gear, 'せってい');
    this.gearBtn.addEventListener('click', onSettings);

    row.append(this.coinPill, this.sugarPill, this.gearBtn);

    this.shardPill = el('div', 'chip-mini hud-shards');
    this.shardPill.setAttribute('aria-label', '月のかけら');
    const si = el('span', 'hud-ico');
    si.innerHTML = ICONS.shard;
    this.shardNum = el('b', 'hud-num-s', '0');
    this.shardPill.append(si, this.shardNum);

    // フィーバーゲージ
    this.feverWrap = el('div', 'fever');
    const bar = el('div', 'fever-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'スターシャワーゲージ');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    this.feverFill = el('div', 'fever-fill');
    const stars = el('div', 'fever-stars');
    for (let i = 0; i < 4; i++) stars.append(el('i'));
    bar.append(this.feverFill, stars);
    this.feverLabel = el('span', 'fever-label', 'スターシャワー');
    bar.append(this.feverLabel);
    this.feverBtn = button('fever-btn', `${ICONS.star}<span>スターシャワー！</span>`, 'スターシャワーを発動');
    this.feverBtn.addEventListener('click', onFever);
    this.feverWrap.append(bar, this.feverBtn);

    const sub = el('div', 'hud-sub');
    // ベット（ほしのおさら）：ハイリスク・ハイリターン。解放されるまで出さない
    this.betBtn = button('chip-mini hud-bet', '', 'ベットをえらぶ');
    this.betNum = el('b', 'hud-bet-num', '×1');
    this.betBtn.append(el('span', 'hud-bet-cap', 'ベット'), this.betNum);
    this.betBtn.addEventListener('click', onBet);
    sub.append(this.betBtn, this.shardPill, this.rateEl);

    this.el.append(row, sub, this.feverWrap);
    this.shownCoins = this.targetCoins = store.data.coins;
    this.coinNum.textContent = formatNumber(this.shownCoins);
    this.gauge = store.data.feverGauge ?? 0;
    this.update();
  }

  /** カウントアップをせずに現在の所持数を表示する（起動直後：セーブ移行で所持数が大きく変わった場合など） */
  snapCoins(): void {
    if (this.countRaf) cancelAnimationFrame(this.countRaf);
    this.countRaf = 0;
    this.shownCoins = this.targetCoins = store.data.coins;
    this.coinNum.textContent = formatNumber(this.shownCoins);
  }

  setGauge(v: number): void {
    this.gauge = Math.max(0, Math.min(1, v));
    this.update();
  }

  logReward(amount: number): void {
    const now = performance.now();
    this.rateLog.push([now, amount]);
    while (this.rateLog.length && now - this.rateLog[0][0] > 10000) this.rateLog.shift();
  }

  private rate(): number {
    const now = performance.now();
    while (this.rateLog.length && now - this.rateLog[0][0] > 10000) this.rateLog.shift();
    const span = Math.min(10, Math.max(3, (now - this.startedAt) / 1000));
    let sum = 0;
    for (const [, a] of this.rateLog) sum += a;
    return sum / span;
  }

  update(): void {
    const d = store.data;
    const dv = this.game.getDerived();
    // コイン：カウントアップ
    if (d.coins !== this.targetCoins) {
      if (d.coins > this.targetCoins) {
        this.coinPill.classList.remove('bump');
        void this.coinPill.offsetWidth;
        this.coinPill.classList.add('bump');
      }
      this.targetCoins = d.coins;
      this.animateCoins();
    }
    // ベットが大きいほど「のこりわずか」の基準も上がる（目安：投入10回ぶん）
    this.coinPill.classList.toggle('low', d.coins <= lowCoinsLine(this.game.getEconomy().bet));
    this.coinPill.classList.toggle('empty', d.coins <= 0);
    const sugar = d.sugar ?? 0;
    if (sugar !== this.shownSugar) {
      if (this.shownSugar >= 0 && sugar > this.shownSugar) {
        this.sugarPill.classList.remove('bump');
        void this.sugarPill.offsetWidth;
        this.sugarPill.classList.add('bump');
      }
      this.shownSugar = sugar;
      this.sugarNum.textContent = formatNumber(sugar);
    }
    this.shardPill.hidden = (d.moonShards ?? 0) <= 0 && (d.rebirths ?? 0) <= 0;
    const eco = this.game.getEconomy();
    this.betBtn.hidden = eco.betMaxLevel <= 0;
    this.betNum.textContent = `×${formatNumber(eco.bet)}`;
    this.betBtn.classList.toggle('high', eco.betLevel > 0);
    if (d.moonShards !== this.shownShards) {
      if (this.shownShards >= 0 && d.moonShards > this.shownShards) {
        this.shardPill.classList.remove('bump');
        void this.shardPill.offsetWidth;
        this.shardPill.classList.add('bump');
      }
      this.shownShards = d.moonShards;
      this.shardNum.textContent = formatNumber(d.moonShards);
    }
    // 毎秒の目安
    let r = this.rate();
    let est = false;
    if (r <= 0 && dv.autoDropPerSec > 0) {
      r = dv.autoDropPerSec * dv.coinValue;
      est = true;
    }
    this.rateEl.textContent = r > 0 ? `${est ? 'めやす ' : ''}+${formatNumber(r)} / びょう` : '';
    this.rateEl.hidden = r <= 0;

    // フィーバー
    const g = dv.inFever ? 1 : Math.max(this.gauge, d.feverGauge ?? 0);
    this.feverWrap.classList.toggle('ready', dv.feverReady && !dv.inFever);
    this.feverWrap.classList.toggle('active', dv.inFever);
    this.feverBtn.disabled = !dv.feverReady || dv.inFever;
    const bar = this.feverWrap.querySelector('.fever-bar')!;
    bar.setAttribute('aria-valuenow', String(Math.round(g * 100)));
    if (dv.inFever) {
      this.feverLabel.textContent = `のこり ${formatSecShort(dv.feverRemainMs)} びょう`;
      this.feverFill.style.width = '100%';
      this.startFeverTicker();
    } else {
      this.feverFill.style.width = `${(g * 100).toFixed(1)}%`;
      this.feverLabel.textContent = dv.feverReady ? 'じゅんびOK！' : `スターシャワー ${Math.floor(g * 100)}%`;
    }
  }

  private startFeverTicker(): void {
    if (this.feverRaf) return;
    const loop = () => {
      const dv = this.game.getDerived();
      if (!dv.inFever) {
        this.feverRaf = 0;
        this.update();
        return;
      }
      this.feverLabel.textContent = `のこり ${formatSecShort(dv.feverRemainMs)} びょう`;
      this.feverRaf = requestAnimationFrame(loop);
    };
    this.feverRaf = requestAnimationFrame(loop);
  }

  private animateCoins(): void {
    if (this.countRaf) return;
    const step = () => {
      const diff = this.targetCoins - this.shownCoins;
      if (Math.abs(diff) < 1 || Math.abs(diff) < Math.abs(this.targetCoins) * 1e-6) {
        this.shownCoins = this.targetCoins;
        this.coinNum.textContent = formatNumber(this.shownCoins);
        this.countRaf = 0;
        return;
      }
      this.shownCoins += diff * 0.22;
      if (Math.abs(this.targetCoins - this.shownCoins) < 1) this.shownCoins = this.targetCoins;
      this.coinNum.textContent = formatNumber(Math.round(this.shownCoins));
      this.countRaf = requestAnimationFrame(step);
    };
    this.countRaf = requestAnimationFrame(step);
  }
}
