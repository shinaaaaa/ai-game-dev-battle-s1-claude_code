import { el } from './dom';
import { formatNumber } from './format';

/**
 * ムーンジャックポットの全画面演出。
 * jackpot:start → 暗転 → 月が満ちていく（ドキドキ）
 * jackpot:result → 当たり：月がはじけて虹とコインが画面を埋める / はずれ：「また こんど…」と月が欠ける
 */
/** 月が満ちきるまでの最短時間（ロジックの JACKPOT_SPIN_MS=5000 より短く） */
const MIN_SUSPENSE_MS = 2600;

export interface JackpotHooks {
  onWin(amount: number): void;
  onLose(): void;
  onBeat(): void;
}

export class JackpotShow {
  private node: HTMLElement | null = null;
  private startedAt = 0;
  private pending: { win: boolean; amount: number } | null = null;
  private timers: number[] = [];

  constructor(private parent: HTMLElement, private hooks: JackpotHooks) {}

  get active(): boolean {
    return this.node !== null;
  }

  start(pool: number): void {
    this.clear();
    const c = el('div', 'jp');
    c.setAttribute('role', 'status');
    c.setAttribute('aria-label', 'ムーンジャックポット');
    const sky = el('div', 'jp-sky');
    for (let i = 0; i < 18; i++) {
      const s = el('i', 'jp-tw');
      s.style.left = `${(i * 37) % 100}%`;
      s.style.top = `${(i * 53) % 90}%`;
      s.style.setProperty('--d', `${((i * 0.37) % 1.6).toFixed(2)}s`);
      sky.append(s);
    }
    const moon = el('div', 'jp-moon');
    moon.append(el('div', 'jp-moon-disc'), el('div', 'jp-moon-shadow'), el('div', 'jp-moon-ring'));
    const title = el('div', 'jp-title');
    title.append(el('span', 'jp-en', 'MOON JACKPOT'), el('span', 'jp-ja', 'ムーンジャックポット チャレンジ！'));
    const poolEl = el('div', 'jp-pool');
    poolEl.append(el('span', '', 'プール'), el('b', '', formatNumber(pool)), el('span', '', 'まい'));
    const result = el('div', 'jp-result');
    c.append(sky, el('div', 'jp-rainbow'), moon, title, poolEl, result);
    this.parent.append(c);
    this.node = c;
    this.startedAt = performance.now();
    requestAnimationFrame(() => c.classList.add('in'));
    // ドキドキ（心拍）に合わせた振動フック
    for (let i = 1; i <= 3; i++) this.timers.push(window.setTimeout(() => this.hooks.onBeat(), 600 + i * 600));
    // 結果が来なければ閉じる
    this.timers.push(window.setTimeout(() => this.close(), 12000));
  }

  result(win: boolean, amount: number): void {
    if (!this.node) {
      // start を取りこぼした場合でも結果だけは見せる
      this.start(amount);
    }
    const wait = MIN_SUSPENSE_MS - (performance.now() - this.startedAt);
    if (wait > 0) {
      this.pending = { win, amount };
      this.timers.push(
        window.setTimeout(() => {
          const p = this.pending;
          this.pending = null;
          if (p) this.reveal(p.win, p.amount);
        }, wait),
      );
      return;
    }
    this.reveal(win, amount);
  }

  private reveal(win: boolean, amount: number): void {
    const c = this.node;
    if (!c) return;
    const result = c.querySelector('.jp-result') as HTMLElement;
    result.innerHTML = '';
    if (win) {
      c.classList.add('win');
      const big = el('div', 'jp-win');
      const text = 'JACKPOT!!';
      [...text].forEach((ch, i) => {
        const s = el('span', '', ch);
        s.style.setProperty('--i', String(i));
        big.append(s);
      });
      const amt = el('div', 'jp-amount');
      const num = el('b', '', '0');
      amt.append(el('span', 'jp-amount-cap', 'ゆめコイン'), num, el('span', 'jp-amount-cap', 'まい！'));
      result.append(big, amt);
      // カウントアップ
      const t0 = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / 1400);
        num.textContent = `+${formatNumber(Math.round(amount * (1 - Math.pow(1 - k, 3))))}`;
        if (k < 1 && this.node === c) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      this.hooks.onWin(amount);
      this.timers.push(window.setTimeout(() => this.close(), 4600));
    } else {
      c.classList.add('lose');
      result.append(el('div', 'jp-lose', 'また こんど…'), el('div', 'jp-lose-sub', 'おつきさまは まだ ねむいみたい'));
      if (amount > 0) {
        // 負けたときの amount は残念賞のスターシュガー
        const c = el('div', 'jp-consol');
        c.append(el('span', '', 'ざんねん賞 スターシュガー'), el('b', '', `+${formatNumber(amount)}`));
        result.append(c);
      }
      this.hooks.onLose();
      this.timers.push(window.setTimeout(() => this.close(), 3200));
    }
  }

  private clear(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.node?.remove();
    this.node = null;
    this.pending = null;
  }

  close(): void {
    const c = this.node;
    if (!c) return;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.node = null;
    c.classList.add('out');
    window.setTimeout(() => c.remove(), 600);
  }
}
