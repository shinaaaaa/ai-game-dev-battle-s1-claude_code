import * as THREE from 'three';

/** Canvas 2D のちょっとした描画ヘルパー（テクスチャ生成用） */

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function canvasTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function starPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ro: number,
  ri: number,
  points = 5,
  rot = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** 角の丸い星（ぷっくり感） */
export function softStarPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, ro: number, ri: number, points = 5): void {
  ctx.beginPath();
  const n = points * 2;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

export function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.9);
  ctx.bezierCurveTo(cx - s * 1.25, cy + s * 0.05, cx - s * 0.95, cy - s * 0.95, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 0.95, cy - s * 0.95, cx + s * 1.25, cy + s * 0.05, cx, cy + s * 0.9);
  ctx.closePath();
}

/** 三日月：外円から少しずらした円をくり抜いた形 */
export function crescentPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, off = 0.42, rot = -0.5): void {
  const ox = Math.cos(rot) * r * off;
  const oy = Math.sin(rot) * r * off;
  // 外円と内円の交点を求めて弧2本で構成
  const r2 = r * 0.86;
  const d = Math.hypot(ox, oy);
  const a = (r * r - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r * r - a * a));
  const ux = ox / d;
  const uy = oy / d;
  const px = cx + ux * a;
  const py = cy + uy * a;
  const p1 = [px - uy * h, py + ux * h];
  const p2 = [px + uy * h, py - ux * h];
  const a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
  const a2 = Math.atan2(p2[1] - cy, p2[0] - cx);
  const b1 = Math.atan2(p1[1] - (cy + oy), p1[0] - (cx + ox));
  const b2 = Math.atan2(p2[1] - (cy + oy), p2[0] - (cx + ox));
  ctx.beginPath();
  ctx.arc(cx, cy, r, a1, a2, false);
  ctx.arc(cx + ox, cy + oy, r2, b2, b1, true);
  ctx.closePath();
}

/** キラッ（4方向の光） */
export function sparklePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const k = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
  ctx.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
  ctx.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
  ctx.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
  ctx.closePath();
}

/** ユニコーンの角（ねじれ模様つきの細長い三角） */
export function hornPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.12, cy - s);
  ctx.quadraticCurveTo(cx + s * 0.28, cy + s * 0.2, cx + s * 0.34, cy + s * 0.75);
  ctx.quadraticCurveTo(cx, cy + s * 0.95, cx - s * 0.34, cy + s * 0.75);
  ctx.quadraticCurveTo(cx - s * 0.12, cy + s * 0.2, cx + s * 0.12, cy - s);
  ctx.closePath();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * パスを「刻印（エンボス）」風に塗る：影→ハイライト→本体の順に少しずらして重ねる。
 */
export function emboss(
  ctx: CanvasRenderingContext2D,
  path: () => void,
  fill: string | CanvasGradient,
  light: string,
  dark: string,
  depth = 3,
): void {
  ctx.save();
  ctx.translate(depth * 0.6, depth);
  path();
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(-depth * 0.5, -depth * 0.6);
  path();
  ctx.fillStyle = light;
  ctx.fill();
  ctx.restore();
  path();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** ふんわり光る点（スプライト用） */
export function glowTexture(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.55)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

/** キラキラ（4方向光＋中心グロー）のスプライト */
export function sparkleTexture(size = 64): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h * 0.55);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  sparklePath(ctx, h, h, h * 0.95);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  return canvasTexture(c);
}

/** 星形スプライト（フィーバーの星パーティクル用） */
export function starSpriteTexture(size = 64): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  softStarPath(ctx, h, h + 1, h * 0.72, h * 0.33);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  return canvasTexture(c);
}

export function hsl(h: number, s: number, l: number, a = 1): string {
  return `hsla(${h},${s}%,${l}%,${a})`;
}
