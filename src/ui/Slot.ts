import { el } from './dom';
import { formatNumber } from './format';
import { slotSymbols, slotTiming, type SlotSymbolView } from './views';

/**
 * ほしうらないスロット（盤面上部の小型3リール液晶）。
 * - slot:stock  → 保留ランプ（最大4つの星）
 * - slot:start  → リール回転。左→右→中の順で停止。reach なら中リールがスロー＋画面のふちが光る＋ドキドキ
 * - slot:result → 当たりは役名を大きく、はずれは控えめに
 * - jackpot:pool → 上部のプール額
 */

const MISS_RE = /^(miss|none|lose|hazure|blank|nothing)$/i;

interface Spin {
  reels: [number, number, number];
  reach: boolean;
  resultId: string;
}

export interface SlotHooks {
  /** リーチ開始/終了（画面のふち演出は UI 側） */
  onReach(on: boolean): void;
  /** 当たり確定時（役名の大きな表示・パーティクル） */
  onWin(label: string, resultId: string): void;
  /** はずれ確定 */
  onMiss(): void;
  /** 各リール停止（SE・振動用） */
  onStop(i: number): void;
}

/**
 * 表示用の並べ替え。停止順は 左→右→中 なので、リーチ（2つ揃い）のときは
 * 揃った2つを左右に、残りを中リールに置いて「最後の1つ」でドキドキさせる。
 * （ロジックの reels は [左, 中, 右]。どの窓に出すかは見た目だけの話）
 */
export function displayReels(r: [number, number, number], reach: boolean): [number, number, number] {
  if (!reach) return r;
  const [a, b, c] = r;
  if (a === c) return r;
  if (a === b) return [a, c, b];
  if (b === c) return [b, a, c];
  return r;
}

export class SlotMachine {
  readonly el: HTMLElement;
  readonly poolEl: HTMLElement;
  private body: HTMLElement;
  private reelEls: HTMLElement[] = [];
  private strips: HTMLElement[] = [];
  private lamps: HTMLElement[] = [];
  private msg: HTMLElement;
  private poolNum: HTMLElement;
  private symbols: SlotSymbolView[];
  private current: [number, number, number] = [0, 1, 2];
  private busy = false;
  private stopped = true;
  private queue: Spin[] = [];
  private pendingResult: { resultId: string; label: string } | null = null;
  private timers: number[] = [];
  private shownPool = 0;
  private targetPool = 0;
  private poolRaf = 0;
  private idleTimer: number | undefined;

  constructor(private hooks: SlotHooks) {
    this.symbols = slotSymbols();
    this.el = el('div', 'slot');
    this.el.setAttribute('aria-label', 'ほしうらないスロット');
    this.el.setAttribute('aria-live', 'polite');

    // ムーンジャックポットのプール
    this.poolEl = el('div', 'slot-jp');
    this.poolEl.setAttribute('aria-label', 'ムーンジャックポット');
    this.poolNum = el('b', 'slot-jp-num', '0');
    this.poolEl.append(el('span', 'slot-jp-moon'), el('span', 'slot-jp-cap', 'MOON JP'), this.poolNum);

    this.body = el('div', 'slot-body');
    const reels = el('div', 'slot-reels');
    for (let i = 0; i < 3; i++) {
      const r = el('div', 'reel');
      const s = el('div', 'reel-strip');
      r.append(s);
      reels.append(r);
      this.reelEls.push(r);
      this.strips.push(s);
    }
    this.body.append(el('span', 'slot-ribbon', 'ほしうらない'), reels, el('i', 'slot-line'));
    for (let i = 0; i < 4; i++) this.body.append(el('i', 'slot-bulb'));

    const stock = el('div', 'slot-stock');
    stock.setAttribute('aria-label', '保留');
    for (let i = 0; i < 4; i++) {
      const l = el('i', 'lamp');
      this.lamps.push(l);
      stock.append(l);
    }
    this.msg = el('div', 'slot-msg');
    this.el.append(this.poolEl, this.body, stock, this.msg);
    for (let i = 0; i < 3; i++) this.showStatic(i, this.current[i], false);
  }

  /* ---------- 保留 ---------- */
  setStock(n: number): void {
    const c = Math.max(0, Math.min(4, Math.floor(n)));
    this.lamps.forEach((l, i) => {
      const on = i < c;
      if (on && !l.classList.contains('on')) {
        l.classList.remove('pop');
        void l.offsetWidth;
        l.classList.add('pop');
      }
      l.classList.toggle('on', on);
    });
    this.el.classList.toggle('has-stock', c > 0);
  }

  /* ---------- ジャックポットプール ---------- */
  setPool(pool: number): void {
    if (!Number.isFinite(pool)) return;
    if (pool > this.targetPool && this.targetPool > 0) {
      this.poolEl.classList.remove('bump');
      void this.poolEl.offsetWidth;
      this.poolEl.classList.add('bump');
    }
    this.targetPool = pool;
    if (this.poolRaf) return;
    const step = () => {
      const d = this.targetPool - this.shownPool;
      if (Math.abs(d) < 1) {
        this.shownPool = this.targetPool;
        this.poolNum.textContent = formatNumber(Math.round(this.shownPool));
        this.poolRaf = 0;
        return;
      }
      this.shownPool += d * 0.2;
      this.poolNum.textContent = formatNumber(Math.round(this.shownPool));
      this.poolRaf = requestAnimationFrame(step);
    };
    this.poolRaf = requestAnimationFrame(step);
  }

  /* ---------- 回転 ---------- */
  start(reels: [number, number, number], reach: boolean, resultId: string): void {
    const spin: Spin = { reels, reach, resultId };
    if (this.busy) {
      this.queue.push(spin);
      return;
    }
    this.run(spin);
  }

  /** slot:result */
  setResult(resultId: string, label: string): void {
    if (!this.stopped) {
      this.pendingResult = { resultId, label };
      return;
    }
    this.reveal(resultId, label);
  }

  private norm(i: number): number {
    const n = this.symbols.length;
    return ((Math.floor(i) % n) + n) % n;
  }

  private run(s: Spin): void {
    this.busy = true;
    this.stopped = false;
    this.pendingResult = null;
    clearTimeout(this.idleTimer);
    this.el.classList.remove('win', 'miss', 'reach', 'idle');
    this.el.classList.add('spinning');
    this.msg.textContent = '';
    this.msg.className = 'slot-msg';
    for (let i = 0; i < 3; i++) this.spinReel(i);
    const { spinMs, reachMs } = slotTiming();
    const target = displayReels(s.reels.map((v) => this.norm(v)) as [number, number, number], s.reach);
    s = { ...s, reels: target };
    // 中リールの停止＝結果の確定（ロジック側の start → result の時間に合わせる）
    const last = s.reach ? reachMs : spinMs;
    const order: Array<[number, number]> = [
      [0, Math.min(spinMs * 0.45, last - 900)],
      [2, Math.min(spinMs * 0.7, last - 500)],
      [1, last - 60],
    ];
    for (const [i, at] of order) {
      this.timers.push(
        window.setTimeout(() => {
          this.stopReel(i, target[i]);
          this.hooks.onStop(i);
          if (i === 2 && s.reach) {
            this.el.classList.add('reach');
            this.reelEls[1].classList.add('slow');
            this.hooks.onReach(true);
          }
          if (i === 1) this.finishSpin(s);
        }, at),
      );
    }
  }

  private finishSpin(s: Spin): void {
    this.current = s.reels.map((v) => this.norm(v)) as [number, number, number];
    this.stopped = true;
    this.el.classList.remove('spinning');
    this.reelEls[1].classList.remove('slow');
    if (this.el.classList.contains('reach')) this.hooks.onReach(false);
    if (this.pendingResult) {
      const r = this.pendingResult;
      this.pendingResult = null;
      this.reveal(r.resultId, r.label);
    } else {
      // 結果イベントが来なければ resultId だけで判定して次へ
      this.idleTimer = window.setTimeout(() => this.reveal(s.resultId, ''), 1600);
    }
  }

  private reveal(resultId: string, label: string): void {
    clearTimeout(this.idleTimer);
    const miss = MISS_RE.test(resultId) || (!label && !resultId);
    this.el.classList.remove('reach');
    if (miss) {
      this.el.classList.add('miss');
      this.msg.textContent = label && !MISS_RE.test(label) ? label : 'はずれ…';
      this.msg.className = 'slot-msg in miss';
      this.hooks.onMiss();
    } else {
      this.el.classList.add('win');
      this.msg.textContent = label || 'あたり！';
      this.msg.className = 'slot-msg in win';
      this.hooks.onWin(label || 'あたり！', resultId);
    }
    this.idleTimer = window.setTimeout(() => this.next(), miss ? 900 : 2200);
  }

  private next(): void {
    this.el.classList.remove('win', 'miss');
    this.el.classList.add('idle');
    this.msg.className = 'slot-msg';
    this.busy = false;
    const n = this.queue.shift();
    if (n) window.setTimeout(() => this.run(n), 250);
  }

  /* ---------- リールの描画 ---------- */
  private cell(i: number): HTMLElement {
    const s = this.symbols[this.norm(i)];
    const c = el('span', 'sym', s.icon);
    c.style.setProperty('--sym', s.color);
    return c;
  }

  private spinReel(i: number): void {
    const strip = this.strips[i];
    strip.innerHTML = '';
    // 2周ぶん並べて translateY(-50%) でループ
    const n = this.symbols.length;
    const off = (Math.random() * n) | 0;
    for (let k = 0; k < n * 2; k++) strip.append(this.cell(off + k));
    strip.className = 'reel-strip spin';
    strip.style.setProperty('--n', String(n));
  }

  private stopReel(i: number, idx: number): void {
    this.showStatic(i, idx, true);
  }

  private showStatic(i: number, idx: number, bounce: boolean): void {
    const strip = this.strips[i];
    strip.innerHTML = '';
    strip.append(this.cell(idx - 1), this.cell(idx), this.cell(idx + 1));
    strip.className = `reel-strip still${bounce ? ' stop' : ''}`;
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
  }
}

/* ---------------- 当たり役の大きな表示 ---------------- */
export function slotWinBanner(parent: HTMLElement, label: string, big: boolean): void {
  const c = el('div', `slot-win ${big ? 'big' : ''}`);
  c.setAttribute('role', 'status');
  const t = el('div', 'slot-win-text');
  t.style.setProperty('--len', String(Math.max(1, [...label].length)));
  [...label].forEach((ch, i) => {
    const s = el('span', '', ch);
    s.style.setProperty('--i', String(i));
    t.append(s);
  });
  c.append(el('div', 'slot-win-cap', 'ほしうらない'), t, el('i', 'slot-win-ray'));
  parent.append(c);
  window.setTimeout(() => c.remove(), 2300);
}

/* ---------------- ゲート入賞 IN! ---------------- */
export function chuckerIn(parent: HTMLElement, x: number, y: number): void {
  const c = el('div', 'chk-in');
  c.style.left = `${x}px`;
  c.style.top = `${y}px`;
  c.append(el('i', 'chk-star'), el('b', 'chk-text', 'IN!'));
  parent.append(c);
  window.setTimeout(() => c.remove(), 1150);
}
