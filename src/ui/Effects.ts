import type { CoinKind } from '../core/types';
import { store } from '../core/store';
import { formatNumber } from './format';

/**
 * 1枚のオーバーレイ canvas で軽量パーティクルと獲得ポップを描く。
 * 座標はすべて root 要素基準の CSS px。
 */

type Shape = 'star' | 'sparkle' | 'heart' | 'dot' | 'ring' | 'coin';

interface Particle {
  x: number; y: number; vx: number; vy: number;
  g: number; drag: number;
  life: number; max: number;
  size: number; rot: number; vr: number;
  color: string; shape: Shape;
  twinkle: boolean;
}

interface PopText {
  x: number; y: number; vy: number;
  life: number; max: number;
  size: number; scale: number;
  text: string; fill: string; stroke: string;
  amount: number; kind: CoinKind | 'shard' | 'label';
  rainbow: boolean;
}

export const PASTELS = ['#ffb7d5', '#c9b6ff', '#b5f0e0', '#b8dcff', '#fff3a8', '#ffd6ea', '#ffffff'];
/** パステルメタリックのコイン色（シャンパンゴールド・ローズゴールド・パールミント・パールラベンダー） */
export const COIN_METALS = ['#ffe08a', '#ffc2b8', '#bff3e2', '#ddd0ff', '#fff4c2'];

const KIND_STYLE: Record<CoinKind, { fill: string; stroke: string }> = {
  dream: { fill: '#ffffff', stroke: '#ff8cc0' },
  star: { fill: '#fff59a', stroke: '#a77bff' },
  moon: { fill: '#fff8d6', stroke: '#7c8cff' },
  heart: { fill: '#ffffff', stroke: '#ff5f9e' },
  unicorn: { fill: '#ffffff', stroke: '#b07bff' },
  rainbow: { fill: '#ffffff', stroke: '#ff7fbf' },
};

function starPath(points: number, inner: number): Path2D {
  const p = new Path2D();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 1 : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return p;
}
const STAR = starPath(5, 0.48);
const SPARKLE = starPath(4, 0.22);
const HEART = (() => {
  const p = new Path2D();
  p.moveTo(0, 0.85);
  p.bezierCurveTo(-1.3, -0.05, -0.65, -1.15, 0, -0.45);
  p.bezierCurveTo(0.65, -1.15, 1.3, -0.05, 0, 0.85);
  p.closePath();
  return p;
})();

export class Effects {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private parts: Particle[] = [];
  private texts: PopText[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private rainUntil = 0;
  private rainAcc = 0;
  private coinRainUntil = 0;
  private coinRainAcc = 0;
  private hue = 0;
  /** 1枚あたりの価値（ポップの大きさ基準） */
  coinValue = 1;
  /** true の間は星の雨を新たに降らせない（モーダル表示中など） */
  suppressRain: () => boolean = () => false;

  constructor(private root: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fx-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d')!;
    root.appendChild(this.canvas);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(root);
    this.resize();
  }

  get low(): boolean {
    return store.settings.quality === 'low';
  }

  private resize(): void {
    const r = this.root.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.low ? 1 : 2);
    this.canvas.width = Math.max(1, Math.round(this.w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * this.dpr));
  }

  /** client座標 → root座標 */
  toLocal(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.root.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  get width(): number { return this.w; }
  get height(): number { return this.h; }

  private kick(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private maxParts(): number {
    return this.low ? 160 : 520;
  }

  burst(
    x: number,
    y: number,
    o: { count?: number; colors?: string[]; shape?: Shape | Shape[]; speed?: number; gravity?: number; life?: number; size?: number; up?: number } = {},
  ): void {
    let count = o.count ?? 12;
    if (this.low) count = Math.ceil(count * 0.45);
    const room = this.maxParts() - this.parts.length;
    count = Math.min(count, Math.max(0, room));
    const colors = o.colors ?? PASTELS;
    const shapes = Array.isArray(o.shape) ? o.shape : [o.shape ?? 'star'];
    const speed = o.speed ?? 180;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      const life = (o.life ?? 0.9) * (0.7 + Math.random() * 0.6);
      this.parts.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - (o.up ?? 60),
        g: o.gravity ?? 260,
        drag: 2.2,
        life, max: life,
        size: (o.size ?? 7) * (0.6 + Math.random() * 0.8),
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 8,
        color: colors[(Math.random() * colors.length) | 0],
        shape: shapes[(Math.random() * shapes.length) | 0],
        twinkle: Math.random() < 0.5,
      });
    }
    this.kick();
  }

  /** タップ位置の小さな星 */
  tapStar(x: number, y: number): void {
    this.burst(x, y, { count: 5, shape: ['star', 'sparkle'], speed: 110, gravity: 120, life: 0.45, size: 5, up: 20 });
    if (this.parts.length < this.maxParts()) {
      this.parts.push({ x, y, vx: 0, vy: 0, g: 0, drag: 0, life: 0.35, max: 0.35, size: 6, rot: 0, vr: 0, color: '#ffffff', shape: 'ring', twinkle: false });
    }
  }

  hearts(x: number, y: number, count = 6): void {
    for (let i = 0; i < (this.low ? Math.ceil(count / 2) : count); i++) {
      const life = 1.2 + Math.random() * 0.6;
      this.parts.push({
        x: x + (Math.random() - 0.5) * 50, y: y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 60,
        g: -10, drag: 0.6, life, max: life,
        size: 9 + Math.random() * 7, rot: (Math.random() - 0.5) * 0.5, vr: (Math.random() - 0.5) * 1.5,
        color: ['#ff8cc0', '#ffb7d5', '#ff6fa5', '#ffc8e4'][(Math.random() * 4) | 0], shape: 'heart', twinkle: false,
      });
    }
    this.kick();
  }

  /** 画面上から星が降る（フィーバー中など） */
  rain(durationMs: number): void {
    this.rainUntil = Math.max(this.rainUntil, performance.now() + durationMs);
    this.kick();
  }
  stopRain(): void {
    this.rainUntil = 0;
  }
  /** 画面を埋めるコインの雨（ジャックポット当選時） */
  coinRain(durationMs: number): void {
    this.coinRainUntil = Math.max(this.coinRainUntil, performance.now() + durationMs);
    this.kick();
  }

  /** 獲得ポップ（近くの同種ポップに合算・間引き） */
  popCoins(x: number, y: number, amount: number, kind: CoinKind): void {
    const cap = this.low ? 12 : 26;
    let target: PopText | null = null;
    let best = Infinity;
    for (const t of this.texts) {
      if (t.kind !== kind) continue;
      const age = t.max - t.life;
      const d = Math.hypot(t.x - x, t.y - y);
      if (age < 0.4 && d < 56 && d < best) {
        best = d;
        target = t;
      }
    }
    if (!target && this.texts.length >= cap) {
      // 上限超過：最も近いものに合算
      for (const t of this.texts) {
        if (t.kind === 'label' || t.kind === 'shard') continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < best) {
          best = d;
          target = t;
        }
      }
    }
    if (target) {
      target.amount += amount;
      target.text = '+' + formatNumber(target.amount);
      target.size = this.sizeFor(target.amount, kind);
      target.scale = 1.35;
      target.life = Math.max(target.life, target.max * 0.85);
      this.kick();
      return;
    }
    const st = KIND_STYLE[kind] ?? KIND_STYLE.dream;
    const life = kind === 'dream' ? 0.95 : 1.4;
    this.texts.push({
      x: x + (Math.random() - 0.5) * 10, y, vy: -70,
      life, max: life,
      size: this.sizeFor(amount, kind), scale: 0.4,
      text: '+' + formatNumber(amount), fill: st.fill, stroke: st.stroke,
      amount, kind, rainbow: kind === 'rainbow' || kind === 'unicorn',
    });
    if (kind !== 'dream') this.burst(x, y, { count: kind === 'rainbow' ? 22 : 10, speed: 160, life: 0.8 });
    this.kick();
  }

  /** 任意テキストのポップ */
  popLabel(x: number, y: number, text: string, o: { fill?: string; stroke?: string; size?: number; life?: number } = {}): void {
    const life = o.life ?? 1.4;
    this.texts.push({
      x, y, vy: -40, life, max: life, size: o.size ?? 20, scale: 0.4,
      text, fill: o.fill ?? '#fff', stroke: o.stroke ?? '#a77bff', amount: 0, kind: 'label', rainbow: false,
    });
    this.kick();
  }

  private sizeFor(amount: number, kind: CoinKind): number {
    const ratio = amount / Math.max(1, this.coinValue);
    const base = kind === 'dream' ? 15 : 19;
    return Math.min(46, base * (1 + Math.min(1.4, Math.log10(ratio + 1) * 0.32)));
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.hue = (this.hue + dt * 240) % 360;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    // rain spawn
    if (this.rainUntil > now && !this.suppressRain()) {
      this.rainAcc += dt * (this.low ? 10 : 28);
      while (this.rainAcc >= 1 && this.parts.length < this.maxParts()) {
        this.rainAcc -= 1;
        const life = 2.2 + Math.random();
        this.parts.push({
          x: Math.random() * this.w, y: -10,
          vx: (Math.random() - 0.5) * 40, vy: 140 + Math.random() * 160,
          g: 30, drag: 0, life, max: life,
          size: 4 + Math.random() * 7, rot: Math.random() * 3, vr: (Math.random() - 0.5) * 4,
          color: PASTELS[(Math.random() * PASTELS.length) | 0],
          shape: Math.random() < 0.7 ? 'star' : 'sparkle', twinkle: true,
        });
      }
    }

    if (this.coinRainUntil > now && !this.suppressRain()) {
      this.coinRainAcc += dt * (this.low ? 18 : 60);
      while (this.coinRainAcc >= 1 && this.parts.length < this.maxParts()) {
        this.coinRainAcc -= 1;
        const life = 2.4 + Math.random();
        this.parts.push({
          x: Math.random() * this.w, y: -20,
          vx: (Math.random() - 0.5) * 60, vy: 160 + Math.random() * 220,
          g: 120, drag: 0, life, max: life,
          size: 9 + Math.random() * 8, rot: Math.random() * 6, vr: 4 + Math.random() * 6,
          color: COIN_METALS[(Math.random() * COIN_METALS.length) | 0],
          shape: 'coin', twinkle: false,
        });
      }
    }

    // particles
    const parts = this.parts;
    let n = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      parts[n++] = p;
      const t = p.life / p.max;
      let alpha = Math.min(1, t * 2.2);
      if (p.twinkle) alpha *= 0.6 + 0.4 * Math.sin(now / 70 + p.x);
      ctx.globalAlpha = Math.max(0, alpha);
      if (p.shape === 'ring') {
        const r = p.size + (1 - t) * 22;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5 * t + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.size * (p.shape === 'sparkle' ? 1.3 : 1) * (0.6 + 0.4 * Math.min(1, t * 3));
      ctx.scale(s, s);
      ctx.fillStyle = p.color;
      if (p.shape === 'coin') {
        // くるくる回るコイン（横幅を回転角で潰す）
        ctx.rotate(-p.rot);
        ctx.scale(Math.max(0.15, Math.abs(Math.cos(p.rot))), 1);
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 0.16;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(-0.3, -0.3, 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const path = p.shape === 'star' ? STAR : p.shape === 'sparkle' ? SPARKLE : HEART;
        if (p.shape !== 'sparkle') {
          ctx.lineWidth = 0.28;
          ctx.strokeStyle = 'rgba(255,255,255,0.95)';
          ctx.lineJoin = 'round';
          ctx.stroke(path);
        }
        ctx.fill(path);
      }
      ctx.restore();
    }
    parts.length = n;

    // texts
    const texts = this.texts;
    let m = 0;
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      t.life -= dt;
      if (t.life <= 0) continue;
      texts[m++] = t;
      t.y += t.vy * dt;
      t.vy *= 1 - 2.2 * dt;
      t.scale += (1 - t.scale) * Math.min(1, dt * 14);
      const r = t.life / t.max;
      ctx.globalAlpha = Math.min(1, r * 3);
      const size = t.size * t.scale;
      ctx.font = `800 ${size.toFixed(1)}px 'M PLUS Rounded 1c', 'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', sans-serif`;
      ctx.lineWidth = Math.max(3, size * 0.3);
      ctx.strokeStyle = t.rainbow ? `hsl(${(this.hue + t.x) % 360} 85% 70%)` : t.stroke;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.fill;
      ctx.fillText(t.text, t.x, t.y);
    }
    texts.length = m;
    ctx.globalAlpha = 1;

    if (parts.length || texts.length || this.rainUntil > now || this.coinRainUntil > now) {
      this.raf = requestAnimationFrame(this.tick);
    } else {
      this.raf = 0;
      ctx.clearRect(0, 0, this.w, this.h);
    }
  };
}
