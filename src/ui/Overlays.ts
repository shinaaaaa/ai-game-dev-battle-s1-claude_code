import { CharaPortrait } from './Chara';
import { el, button, assetUrl } from './dom';
import { AI_NOTICE, GAME_SUBTITLE, GAME_TITLE } from './credits';
import { rouletteSegments, rouletteSpinMs } from './compat';

/* ---------------- トースト ---------------- */
export class Toasts {
  readonly el: HTMLElement;
  constructor() {
    this.el = el('div', 'toast-stack');
    this.el.setAttribute('aria-live', 'polite');
  }
  show(text: string, icon?: string): void {
    const t = el('div', 'toast');
    if (icon) t.append(el('span', 'toast-ico', icon));
    t.append(el('span', 'toast-text', text));
    this.el.append(t);
    while (this.el.children.length > 3) this.el.firstElementChild!.remove();
    requestAnimationFrame(() => t.classList.add('in'));
    window.setTimeout(() => {
      t.classList.remove('in');
      t.classList.add('out');
      window.setTimeout(() => t.remove(), 300);
    }, 2400);
  }
}

/* ---------------- 通知カード（NEW! / 日記） ---------------- */
export class Notices {
  readonly el: HTMLElement;
  private queue: Array<() => HTMLElement> = [];
  private showing = 0;
  constructor() {
    this.el = el('div', 'notice-stack');
    this.el.setAttribute('aria-live', 'polite');
  }
  push(build: () => HTMLElement): void {
    this.queue.push(build);
    this.pump();
  }
  private pump(): void {
    while (this.showing < 2 && this.queue.length) {
      const card = this.queue.shift()!();
      this.showing++;
      this.el.append(card);
      requestAnimationFrame(() => card.classList.add('in'));
      const done = () => {
        if (card.dataset.done) return;
        card.dataset.done = '1';
        card.classList.remove('in');
        card.classList.add('out');
        window.setTimeout(() => {
          card.remove();
          this.showing--;
          this.pump();
        }, 350);
      };
      card.addEventListener('click', done);
      window.setTimeout(done, 3200);
    }
  }
}

export function noticeCard(o: { badge: string; title: string; sub?: string; icon: HTMLElement | string; cls?: string; onTap?: () => void }): HTMLElement {
  const c = el('div', `notice ${o.cls ?? ''}`);
  c.setAttribute('role', 'button');
  c.setAttribute('tabindex', '0');
  c.setAttribute('aria-label', `${o.badge} ${o.title}`);
  const ic = el('div', 'notice-ico');
  if (typeof o.icon === 'string') ic.innerHTML = o.icon;
  else ic.append(o.icon);
  const tx = el('div', 'notice-tx');
  tx.append(el('span', 'notice-badge', o.badge), el('div', 'notice-title', o.title));
  if (o.sub) tx.append(el('div', 'notice-sub', o.sub));
  c.append(ic, tx);
  for (let i = 0; i < 3; i++) c.append(el('i', 'twinkle'));
  if (o.onTap) c.addEventListener('click', o.onTap);
  return c;
}

/* ---------------- ほしうらない（ルーレット） ---------------- */
/** 旧ルーレット（互換）。ロジック側の roulette.ts が無くなったら空 */
const WHEEL = rouletteSegments() ?? [{ label: '', icon: '✦', color: '#c9b6ff' }];
/** 結果イベントより少しだけ早く止める */
const SPIN_MS = Math.max(1200, rouletteSpinMs() - 150);

export class Roulette {
  readonly el: HTMLElement;
  private wheel: HTMLElement;
  private result: HTMLElement;
  private rot = 0;
  private spinning = false;
  private pendingLabel: string | null = null;
  private queue: number[] = [];
  private hideTimer: number | undefined;

  constructor(private onResultShown: () => void) {
    this.el = el('div', 'roulette');
    this.el.setAttribute('aria-live', 'polite');
    const title = el('div', 'roulette-title', 'ほしうらない');
    const frame = el('div', 'roulette-frame');
    this.wheel = el('div', 'roulette-wheel');
    const n = WHEEL.length;
    const stops = WHEEL.map((w, i) => `${w.color} ${(i / n) * 360}deg ${((i + 1) / n) * 360}deg`).join(',');
    this.wheel.style.background = `conic-gradient(${stops})`;
    WHEEL.forEach((w, i) => {
      const s = el('span', 'rw-seg');
      s.append(el('b', 'rw-ico', w.icon), el('small', 'rw-label', w.label));
      s.style.setProperty('--a', `${(i + 0.5) * (360 / n)}deg`);
      this.wheel.append(s);
    });
    const hub = el('div', 'roulette-hub');
    hub.append(el('span', 'hub-star', '★'));
    const pointer = el('div', 'roulette-pointer');
    frame.append(this.wheel, hub, pointer);
    for (let i = 0; i < 12; i++) {
      const b = el('i', 'bulb');
      b.style.setProperty('--a', `${i * 30}deg`);
      frame.append(b);
    }
    this.result = el('div', 'roulette-result');
    this.el.append(title, frame, this.result);
  }

  start(resultIndex: number): void {
    if (this.spinning) {
      this.queue.push(resultIndex);
      return;
    }
    clearTimeout(this.hideTimer);
    this.spinning = true;
    this.pendingLabel = null;
    this.result.classList.remove('in');
    this.result.textContent = '';
    this.el.classList.add('show');
    const n = WHEEL.length;
    const idx = ((resultIndex % n) + n) % n;
    const seg = 360 / n;
    const targetMod = 360 - (idx * seg + seg / 2) + (Math.random() - 0.5) * seg * 0.6;
    const base = Math.ceil(this.rot / 360) * 360;
    this.rot = base + 360 * 5 + targetMod;
    this.wheel.style.transform = `rotate(${this.rot}deg)`;
    this.wheel.style.transitionDuration = `${SPIN_MS}ms`;
    window.setTimeout(() => {
      this.spinning = false;
      this.el.classList.add('stopped');
      if (this.pendingLabel !== null) this.showResult(this.pendingLabel);
      else this.hideTimer = window.setTimeout(() => this.finish(), 2500);
    }, SPIN_MS);
  }

  /** roulette:result */
  setResult(label: string): void {
    if (this.spinning) {
      this.pendingLabel = label;
      return;
    }
    if (!this.el.classList.contains('show')) {
      this.el.classList.add('show', 'stopped');
    }
    this.showResult(label);
  }

  private showResult(label: string): void {
    clearTimeout(this.hideTimer);
    this.result.textContent = label;
    this.result.classList.add('in');
    this.onResultShown();
    this.hideTimer = window.setTimeout(() => this.finish(), 2000);
  }

  private finish(): void {
    this.el.classList.remove('show', 'stopped');
    this.result.classList.remove('in');
    const next = this.queue.shift();
    if (next !== undefined) window.setTimeout(() => this.start(next), 350);
  }
}

/* ---------------- カットイン ---------------- */
export function feverCutin(parent: HTMLElement): void {
  const c = el('div', 'cutin cutin-fever');
  c.setAttribute('aria-hidden', 'true');
  const band = el('div', 'cutin-band');
  const big = el('div', 'cutin-text');
  const text = 'STAR SHOWER!!';
  [...text].forEach((ch, i) => {
    const s = el('span', '', ch === ' ' ? ' ' : ch);
    s.style.setProperty('--i', String(i));
    big.append(s);
  });
  band.append(big, el('div', 'cutin-sub', 'スターシャワー！'));
  c.append(el('div', 'cutin-flash'), band);
  for (let i = 0; i < 14; i++) {
    const st = el('i', 'cutin-star');
    st.style.setProperty('--x', `${Math.random() * 100}%`);
    st.style.setProperty('--y', `${Math.random() * 100}%`);
    st.style.setProperty('--d', `${Math.random() * 0.6}s`);
    st.style.setProperty('--s', `${0.6 + Math.random() * 1.2}`);
    c.append(st);
  }
  parent.append(c);
  window.setTimeout(() => c.remove(), 2000);
}

export function rebirthCutin(parent: HTMLElement, count: number): void {
  const c = el('div', 'cutin cutin-rebirth');
  c.setAttribute('role', 'status');
  const moon = el('div', 'rb-moon');
  c.append(moon, el('div', 'rb-text', '月が満ちた…'), el('div', 'rb-sub', `${count}かいめの 満ち欠け`));
  parent.append(c);
  window.setTimeout(() => c.remove(), 3400);
}

/* ---------------- タイトル ---------------- */
export class Title {
  readonly el: HTMLElement;
  private startEl!: HTMLElement;
  private loading = false;
  constructor(onStart: () => void, onCredits: () => void) {
    this.el = el('div', 'title-screen');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'タイトル');
    const sky = el('div', 'title-sky');
    for (let i = 0; i < 40; i++) {
      const s = el('i', 'tw');
      s.style.left = `${Math.random() * 100}%`;
      s.style.top = `${Math.random() * 70}%`;
      s.style.setProperty('--d', `${(Math.random() * 3).toFixed(2)}s`);
      s.style.setProperty('--s', `${(0.4 + Math.random() * 1.1).toFixed(2)}`);
      sky.append(s);
    }
    const moon = el('div', 'title-moon');
    const clouds = el('div', 'title-clouds');
    for (let i = 0; i < 3; i++) clouds.append(el('i', `cl cl${i}`));
    const logo = el('div', 'title-logo');
    // 文字ロゴは public/assets/img/logo.svg。h1 は読み上げ用に残す
    const main = el('h1', 'logo-main sr-only', `${GAME_TITLE} ${GAME_SUBTITLE}`);
    const img = el('img', 'logo-img') as HTMLImageElement;
    img.src = assetUrl('assets/img/logo.svg');
    img.alt = '';
    img.draggable = false;
    const glow = el('div', 'logo-glow');
    logo.append(glow, img, main);
    const chara = new CharaPortrait('title-chara');
    chara.setExpression('smile');
    const start = el('div', 'title-start', 'タップしてはじめる');
    const marquee = el('div', 'title-marquee');
    for (let i = 0; i < 14; i++) {
      const b = el('i', 'mq-bulb');
      b.style.setProperty('--i', String(i));
      marquee.append(b);
    }
    this.startEl = start;
    const foot = el('div', 'title-foot');
    const ai = el('p', 'title-ai', AI_NOTICE);
    const link = button('title-link', 'クレジット・免責事項', 'クレジットと免責事項をひらく');
    link.addEventListener('pointerdown', (e) => e.stopPropagation());
    link.addEventListener('click', (e) => {
      e.stopPropagation();
      onCredits();
    });
    foot.append(ai, link);
    const aurora = el('div', 'title-aurora');
    this.el.append(sky, aurora, moon, clouds, marquee, chara.el, logo, start, foot);
    this.el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.title-link')) return;
      // 盤面（three.js / Rapier）の読み込みが終わるまでは開始しない
      if (this.loading) return;
      onStart();
    });
  }
  /** 盤面の読み込み中表示 */
  setLoading(on: boolean): void {
    this.loading = on;
    this.el.classList.toggle('loading', on);
    this.el.setAttribute('aria-busy', String(on));
    this.startEl.textContent = on ? 'よみこみちゅう…' : 'タップしてはじめる';
  }
  close(): void {
    this.el.classList.add('closing');
    window.setTimeout(() => this.el.remove(), 700);
  }
}
