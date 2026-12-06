import * as THREE from 'three';
import { canvasTexture, heartPath, makeCanvas, roundRect, softStarPath } from './draw';
import { mulberry } from './machine';
import { NEON } from './materials';
import { createSkyMaterial } from './sky';

/**
 * 背景：夜のゆめかわ遊園地を望むおかし屋さんの窓辺（オーロラの夜空・月・棚・小物）。
 * カメラ前方の遠方に「画面に貼りつく」板として配置し、小物は画面比率座標で置く。
 * 小物は src/data/backdrop.ts の BACKDROP_NOTES の object キーに対応し、
 * 転生回数（0〜7）で見た目が変化する。pick() でタップ判定。
 */

const BG_W = 576;
const BG_H = 1024;
/** 背景キャンバス上で「奥の壁の上端」に合わせる行（棚・窓辺の少し下） */
const ANCHOR_PX = 222;

export type BackdropKey = 'window_moon' | 'photo_frame' | 'drip_clock' | 'calendar' | 'window_sill' | 'shop_door';


function drawBackdrop(ctx: CanvasRenderingContext2D): void {
  // 上部は透明（＝シェーダーの夜空とオーロラが見える）。ここには遠景・雲・棚・カーテンを描く。
  ctx.clearRect(0, 0, BG_W, BG_H);
  const rnd = mulberry(3);
  const shelfY = ANCHOR_PX - 22;

  // ── 遠景：夜の遊園地（観覧車・サーカステント・お城）のシルエット ──
  const sil = '#241a58';
  const sil2 = '#2e2168';
  // 観覧車
  const fx = 118;
  const fy = shelfY - 70;
  const fr = 62;
  ctx.strokeStyle = sil2;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(fx, fy);
  ctx.lineTo(fx - 34, shelfY);
  ctx.moveTo(fx, fy);
  ctx.lineTo(fx + 34, shelfY);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(201,182,255,0.55)';
  ctx.beginPath();
  ctx.arc(fx, fy, fr, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(201,182,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr);
    ctx.stroke();
    const col = ['#ffb7d5', '#a8f0dc', '#fff3a8', '#b8dcff', '#c9b6ff'][i % 5];
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // サーカステント（右）
  const tent = (x: number, w: number, h: number) => {
    ctx.fillStyle = sil;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, shelfY);
    ctx.lineTo(x - w / 2, shelfY - h * 0.45);
    ctx.quadraticCurveTo(x - w * 0.2, shelfY - h * 0.6, x, shelfY - h);
    ctx.quadraticCurveTo(x + w * 0.2, shelfY - h * 0.6, x + w / 2, shelfY - h * 0.45);
    ctx.lineTo(x + w / 2, shelfY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,183,213,0.5)';
    ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(x, shelfY - h);
      ctx.quadraticCurveTo(x + k * w * 0.12, shelfY - h * 0.55, x + k * w * 0.22, shelfY - h * 0.42);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff3a8';
    ctx.shadowColor = '#fff3a8';
    ctx.shadowBlur = 10;
    softStarPath(ctx, x, shelfY - h - 7, 6, 2.6);
    ctx.fill();
    ctx.shadowBlur = 0;
  };
  tent(440, 96, 84);
  tent(520, 70, 62);
  // お城（中央奥）
  ctx.fillStyle = sil2;
  const castle = [
    [262, 40, 58], [296, 26, 84], [324, 40, 62], [350, 22, 74],
  ];
  castle.forEach(([x, w, h]) => {
    ctx.fillRect(x - w / 2, shelfY - h, w, h);
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 4, shelfY - h);
    ctx.lineTo(x, shelfY - h - w * 0.9);
    ctx.lineTo(x + w / 2 + 4, shelfY - h);
    ctx.closePath();
    ctx.fill();
  });
  // 窓のあかり
  for (let i = 0; i < 26; i++) {
    const x = 230 + rnd() * 340;
    const y = shelfY - 8 - rnd() * 46;
    ctx.fillStyle = ['#fff3a8', '#ffb7d5', '#b8dcff'][i % 3];
    ctx.globalAlpha = 0.85;
    roundRect(ctx, x, y, 5, 7, 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // ── わたあめ雲（パステル、ふちが光る） ──
  const cloud = (x: number, y: number, s: number, col: string) => {
    const puffs = [[-1.1, 0.25, 0.55], [-0.5, -0.1, 0.72], [0.2, -0.28, 0.85], [0.9, 0.05, 0.62], [1.4, 0.3, 0.42]];
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = col;
    ctx.shadowColor = 'rgba(255,220,240,0.8)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (const [px, py, pr] of puffs) {
      ctx.moveTo(x + px * s + pr * s, y + py * s);
      ctx.arc(x + px * s, y + py * s, pr * s, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x - 0.1 * s, y - 0.5 * s, 0.5 * s, 0.18 * s, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  cloud(40, shelfY - 18, 30, '#f7c4e4');
  cloud(210, shelfY - 6, 24, '#d9c8ff');
  cloud(520, shelfY - 96, 22, '#c9e4ff');
  cloud(386, shelfY - 4, 20, '#ffd1e6');

  // ── 電飾ガーランド（上端） ──
  ctx.strokeStyle = 'rgba(201,182,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.quadraticCurveTo(BG_W / 4, 60, BG_W / 2, 20);
  ctx.quadraticCurveTo((BG_W * 3) / 4, 60, BG_W, 14);
  ctx.stroke();
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    const half = t < 0.5;
    const u = half ? t * 2 : (t - 0.5) * 2;
    const x = (half ? 0 : BG_W / 2) + u * (BG_W / 2);
    const y0 = half ? 14 : 20;
    const y1 = half ? 20 : 14;
    const y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * 60 + u * u * y1;
    const col = NEON[i % 5];
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    softStarPath(ctx, x, y + 8, 7, 3.2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // ── カーテン（左右、上へ行くほど透明＝空とつながる） ──
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? 0 : BG_W;
    const cw = 34;
    const cg = ctx.createLinearGradient(0, 0, 0, shelfY);
    cg.addColorStop(0, 'rgba(58,44,122,0)');
    cg.addColorStop(0.35, 'rgba(58,44,122,0.85)');
    cg.addColorStop(1, 'rgba(70,52,140,1)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 - s * cw, 0);
    ctx.quadraticCurveTo(x0 - s * (cw - 14), shelfY * 0.6, x0 - s * (cw + 8), shelfY);
    ctx.lineTo(x0, shelfY);
    ctx.closePath();
    ctx.fill();
    // ふちのラメ
    ctx.fillStyle = '#ffffff';
    for (let k = 0; k < 9; k++) {
      const yy = shelfY * (0.3 + 0.07 * k);
      ctx.globalAlpha = 0.25 + 0.5 * rnd();
      ctx.beginPath();
      ctx.arc(x0 - s * (cw - 10 + 18 * (k / 9)), yy, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── 棚（窓辺のカウンター）：夜色の板にミントのネオン ──
  const sg = ctx.createLinearGradient(0, shelfY, 0, ANCHOR_PX + 6);
  sg.addColorStop(0, '#4a3a92');
  sg.addColorStop(1, '#2a2068');
  ctx.fillStyle = sg;
  ctx.fillRect(0, shelfY, BG_W, ANCHOR_PX + 6 - shelfY);
  ctx.fillStyle = '#a8f0dc';
  ctx.shadowColor = '#a8f0dc';
  ctx.shadowBlur = 10;
  ctx.fillRect(0, shelfY, BG_W, 2.5);
  ctx.shadowBlur = 0;

  // ── 下：お店の壁（夜色＋星の格子） ──
  const wy = ANCHOR_PX + 6;
  const wg = ctx.createLinearGradient(0, wy, 0, BG_H);
  wg.addColorStop(0, '#221b5c');
  wg.addColorStop(1, '#151140');
  ctx.fillStyle = wg;
  ctx.fillRect(0, wy, BG_W, BG_H - wy);
  ctx.strokeStyle = 'rgba(201,182,255,0.12)';
  ctx.lineWidth = 1.5;
  for (let i = -BG_H; i < BG_W + BG_H; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, wy);
    ctx.lineTo(i + (BG_H - wy), BG_H);
    ctx.moveTo(i, BG_H);
    ctx.lineTo(i + (BG_H - wy), wy);
    ctx.stroke();
  }
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = NEON[i % 5];
    ctx.globalAlpha = 0.35 + rnd() * 0.4;
    softStarPath(ctx, rnd() * BG_W, wy + 10 + rnd() * (BG_H - wy), 3 + rnd() * 3, 1.4);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}


/* ---------------- 小物の描画（stage = 転生回数 0..7） ---------------- */

/** 月：照らされている割合（8段階、7で満月） */
const MOON_PHASES = [0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.93, 1.0];

function keyholePath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.arc(x, y - s * 0.25, s * 0.38, 0, Math.PI * 2);
  ctx.moveTo(x - s * 0.18, y - s * 0.1);
  ctx.lineTo(x + s * 0.18, y - s * 0.1);
  ctx.lineTo(x + s * 0.3, y + s * 0.6);
  ctx.lineTo(x - s * 0.3, y + s * 0.6);
  ctx.closePath();
}

function drawMoon(ctx: CanvasRenderingContext2D, size: number, stage: number): void {
  const lit = MOON_PHASES[stage];
  const r = size * 0.44;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  const [mc, m] = makeCanvas(size, size);
  const g = m.createRadialGradient(c - r * 0.3, c - r * 0.3, r * 0.1, c, c, r);
  g.addColorStop(0, '#fffdf0');
  g.addColorStop(1, '#ffe9a8');
  m.fillStyle = g;
  m.beginPath();
  m.arc(c, c, r, 0, Math.PI * 2);
  m.fill();
  m.fillStyle = 'rgba(240,200,140,0.35)';
  [[-0.3, -0.2, 0.16], [0.25, 0.15, 0.2], [-0.05, 0.42, 0.11], [0.1, -0.5, 0.09]].forEach(([x, y, rr]) => {
    m.beginPath();
    m.arc(c + x * r, c + y * r, rr * r, 0, Math.PI * 2);
    m.fill();
  });
  // 欠けたかけら（満ちない月の秘密）。満月(7)で埋まる。終盤は鍵穴の形。
  if (stage < 7) {
    m.globalCompositeOperation = 'destination-out';
    const ca = -0.35;
    const kx = c + Math.cos(ca) * r * 0.86;
    const ky = c + Math.sin(ca) * r * 0.86;
    if (stage >= 6) {
      keyholePath(m, kx - r * 0.06, ky + r * 0.02, r * 0.3);
      m.fill();
    } else {
      const s = r * (0.34 - stage * 0.03);
      m.beginPath();
      m.moveTo(kx - s * 0.6, ky - s * 0.9);
      m.lineTo(kx - s * 0.2, ky - s * 0.1);
      m.lineTo(kx - s * 0.55, ky + s * 0.4);
      m.lineTo(kx + s, ky + s * 0.9);
      m.lineTo(kx + s, ky - s);
      m.closePath();
      m.fill();
    }
    m.globalCompositeOperation = 'source-over';
  }
  // 照らされている部分のマスク（右側から満ちる）
  const [kc, k] = makeCanvas(size, size);
  k.fillStyle = '#fff';
  if (lit >= 0.999) {
    k.beginPath();
    k.arc(c, c, r + 1, 0, Math.PI * 2);
    k.fill();
  } else {
    k.beginPath();
    k.arc(c, c, r + 1, -Math.PI / 2, Math.PI / 2);
    k.closePath();
    k.fill();
    const rx = Math.abs(1 - 2 * lit) * (r + 1);
    k.beginPath();
    k.ellipse(c, c, Math.max(0.01, rx), r + 1, 0, 0, Math.PI * 2);
    if (lit < 0.5) k.globalCompositeOperation = 'destination-out';
    k.fill();
    k.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 0.16; // 地球照
  ctx.drawImage(mc, 0, 0);
  ctx.globalAlpha = 1;
  const [lc, l] = makeCanvas(size, size);
  l.drawImage(mc, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  l.drawImage(kc, 0, 0);
  ctx.drawImage(lc, 0, 0);
}

/** 写真の中身：さくらの下で、白いリボンを結んだ手と手 */
function drawPhotoContent(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fog: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#cfe9ff');
  g.addColorStop(1, '#fff1f7');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // さくら
  const rnd = mulberry(11);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = ['#ffc4dc', '#ffd9e8', '#ffb0cf'][i % 3];
    ctx.beginPath();
    ctx.arc(x + rnd() * w, y + rnd() * h * 0.45, 6 + rnd() * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#b48a8a';
  ctx.fillRect(x + w * 0.12, y + h * 0.2, 5, h * 0.4);
  // 手と手
  ctx.fillStyle = '#ffe2cf';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.38, y + h * 0.74, w * 0.2, h * 0.08, 0.35, 0, Math.PI * 2);
  ctx.ellipse(x + w * 0.62, y + h * 0.7, w * 0.2, h * 0.08, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e8d8f0';
  ctx.lineWidth = 1;
  ctx.fillRect(x + w * 0.42, y + h * 0.68, w * 0.06, h * 0.12);
  ctx.beginPath();
  ctx.ellipse(x + w * 0.45, y + h * 0.66, 6, 4, 0.5, 0, Math.PI * 2);
  ctx.ellipse(x + w * 0.45, y + h * 0.66, 6, 4, -0.5 + Math.PI, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 花びら
  ctx.fillStyle = '#ffb7d5';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse(x + rnd() * w, y + h * 0.5 + rnd() * h * 0.5, 3, 2, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(255,246,251,${fog})`;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawPhotoFrame(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number, custom: HTMLImageElement | HTMLCanvasElement | null): void {
  ctx.clearRect(0, 0, w, h);
  if (stage < 3) {
    // うらがえし：茶色の裏板とスタンド
    ctx.fillStyle = '#d8b48f';
    roundRect(ctx, 8, 6, w - 16, h - 12, 12);
    ctx.fill();
    ctx.strokeStyle = '#fff6e9';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#c49b74';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 8, 30);
    ctx.lineTo(w / 2 + 8, 30);
    ctx.lineTo(w / 2 + 22, h - 10);
    ctx.lineTo(w / 2 - 22, h - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd36b';
    ctx.beginPath();
    ctx.arc(w * 0.25, 22, 4, 0, Math.PI * 2);
    ctx.arc(w * 0.75, 22, 4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = '#fff6e9';
  roundRect(ctx, 4, 4, w - 8, h - 8, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd36b';
  ctx.lineWidth = 5;
  ctx.stroke();
  const px = 18;
  const py = 22;
  const pw = w - 36;
  const ph = h - 40;
  if (custom) ctx.drawImage(custom, px, py, pw, ph);
  else drawPhotoContent(ctx, px, py, pw, ph, stage >= 6 ? 0.05 : 0.6);
  ctx.fillStyle = '#ffb7d5';
  heartPath(ctx, w / 2, 12, 9);
  ctx.fill();
}

function drawDripClock(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  // 吊り金具
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, 14);
  ctx.stroke();
  // 上のしずく袋（ガラスの瓶）
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.strokeStyle = '#d9c8ff';
  ctx.lineWidth = 3;
  roundRect(ctx, cx - 26, 14, 52, 70, 18);
  ctx.fill();
  ctx.stroke();
  // 中の液体（転生が進むと減る）
  const level = Math.max(0.15, 0.85 - stage * 0.09);
  const lg = ctx.createLinearGradient(0, 20, 0, 82);
  lg.addColorStop(0, '#c4ecff');
  lg.addColorStop(1, '#ffc6e2');
  ctx.fillStyle = lg;
  roundRect(ctx, cx - 22, 80 - 60 * level, 44, 60 * level, 14);
  ctx.fill();
  // 文字盤（星）
  ctx.fillStyle = '#fff3a8';
  softStarPath(ctx, cx, 46, 10, 4.5);
  ctx.fill();
  // チューブ
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(cx - 4, 84, 8, 40);
  if (stage >= 2) {
    // 名札テープ「ひかり さま」
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e0d0f0';
    ctx.lineWidth = 1;
    ctx.fillRect(cx - 20, 98, 40, 12);
    ctx.strokeRect(cx - 20, 98, 40, 12);
    ctx.fillStyle = '#8a78a8';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ひかり さま', cx, 104.5);
  }
  // しずくの部屋
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.strokeStyle = '#d9c8ff';
  ctx.lineWidth = 3;
  roundRect(ctx, cx - 14, 124, 28, 48, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c4ecff';
  ctx.fillRect(cx - 10, 160, 20, 9);
  // 下のチューブ
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, 172);
  ctx.quadraticCurveTo(cx, h - 10, cx + 14, h - 4);
  ctx.stroke();
}

const CAL_HEAD = ['しずくの月', 'しずくの月', 'しずくの月', 'しずくの月', 'わすれなの月', 'わすれなの月', 'わすれなの月', ''];

function drawCalendar(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number): void {
  ctx.clearRect(0, 0, w, h);
  // ピン
  ctx.fillStyle = '#ff9cc8';
  ctx.beginPath();
  ctx.arc(w / 2, 8, 6, 0, Math.PI * 2);
  ctx.fill();
  // めくった跡（下に重なる紙）
  if (stage >= 1) {
    ctx.fillStyle = '#f3ecff';
    roundRect(ctx, 10, 18, w - 16, h - 22, 8);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 6, 14, w - 16, h - 22, 8);
  ctx.fill();
  ctx.fillStyle = '#c9b6ff';
  roundRect(ctx, 6, 14, w - 16, 26, 8);
  ctx.fill();
  ctx.fillRect(6, 30, w - 16, 10);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = (w - 4) / 2;
  if (stage >= 7) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px sans-serif';
    ctx.fillText('さいごのページ', cx, 27);
    const g = ctx.createLinearGradient(0, 50, 0, h - 10);
    g.addColorStop(0, '#ffd36b');
    g.addColorStop(1, '#ff9cc8');
    ctx.fillStyle = g;
    ctx.font = '800 40px sans-serif';
    ctx.fillText('あさ', cx, h * 0.6);
    return;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px sans-serif';
  ctx.fillText(CAL_HEAD[stage], cx, 27);
  ctx.fillStyle = '#8a78a8';
  ctx.font = '800 46px sans-serif';
  ctx.fillText('2', cx, h * 0.58);
  ctx.font = '700 10px sans-serif';
  ctx.fillText('ふつか', cx, h - 18);
  if (stage >= 1) {
    // はなまる
    ctx.strokeStyle = '#ff7fb4';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4.2; a += 0.15) {
      const rr = 22 + 5 * Math.sin(a * 2.5);
      const x = cx + Math.cos(a) * rr * (1 - a * 0.02);
      const y = h * 0.58 + Math.sin(a) * rr * 0.9 * (1 - a * 0.02);
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  if (stage >= 4) {
    ctx.fillStyle = '#ff9cc8';
    ctx.font = '700 8px sans-serif';
    ctx.fillText('→ さくらの月', cx + 4, h - 30);
  }
}

function drawPot(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const potTop = h * 0.62;
  // 植物
  if (stage >= 7) {
    ctx.strokeStyle = '#b48a8a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, potTop);
    ctx.quadraticCurveTo(cx - 4, h * 0.35, cx + 2, h * 0.18);
    ctx.moveTo(cx - 2, h * 0.4);
    ctx.lineTo(cx - 18, h * 0.28);
    ctx.stroke();
    ctx.fillStyle = '#b5f0c0';
    ctx.beginPath();
    ctx.ellipse(cx + 12, h * 0.3, 8, 4, -0.5, 0, Math.PI * 2);
    ctx.ellipse(cx - 20, h * 0.24, 7, 4, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9cc8';
    ctx.beginPath();
    ctx.ellipse(cx + 2, h * 0.15, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd9e8';
    ctx.beginPath();
    ctx.ellipse(cx + 1, h * 0.13, 3, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage >= 5) {
    ctx.strokeStyle = '#7fd69a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, potTop);
    ctx.lineTo(cx, h * 0.45);
    ctx.stroke();
    ctx.fillStyle = '#9be8b0';
    ctx.beginPath();
    ctx.ellipse(cx - 7, h * 0.44, 7, 4, 0.5, 0, Math.PI * 2);
    ctx.ellipse(cx + 7, h * 0.42, 7, 4, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // 鉢
  ctx.fillStyle = '#ffb7a0';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.36, potTop);
  ctx.lineTo(cx + w * 0.36, potTop);
  ctx.lineTo(cx + w * 0.26, h - 2);
  ctx.lineTo(cx - w * 0.26, h - 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffc9b8';
  roundRect(ctx, cx - w * 0.42, potTop - 6, w * 0.84, 10, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  heartPath(ctx, cx, potTop + (h - potTop) * 0.45, 6);
  ctx.fill();
  if (stage >= 2 && stage < 7) {
    // さくらの花びら一枚
    ctx.fillStyle = '#ff9cc8';
    ctx.beginPath();
    ctx.ellipse(cx + 10, potTop - 4, 5, 3, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number): void {
  ctx.clearRect(0, 0, w, h);
  // 扉
  ctx.fillStyle = '#c9b6ff';
  ctx.beginPath();
  ctx.moveTo(6, h);
  ctx.lineTo(6, w / 2);
  ctx.arc(w / 2, w / 2, w / 2 - 6, Math.PI, 0);
  ctx.lineTo(w - 6, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff6e9';
  ctx.lineWidth = 6;
  ctx.stroke();
  // パネル
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  roundRect(ctx, 16, h * 0.55, w - 32, h * 0.36, 8);
  ctx.stroke();
  // 丸窓
  ctx.fillStyle = '#5b4a9e';
  ctx.beginPath();
  ctx.arc(w / 2, w * 0.55, w * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3a8';
  softStarPath(ctx, w / 2 + 6, w * 0.5, 6, 2.6);
  ctx.fill();
  ctx.strokeStyle = '#fff6e9';
  ctx.lineWidth = 4;
  ctx.stroke();
  // ドアノブ
  ctx.fillStyle = '#ffd36b';
  ctx.beginPath();
  ctx.arc(w - 18, h * 0.6, 5, 0, Math.PI * 2);
  ctx.fill();
  // ベル
  ctx.fillStyle = '#ffd36b';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, 10);
  ctx.quadraticCurveTo(w * 0.22 - 10, 28, w * 0.22 - 12, 30);
  ctx.lineTo(w * 0.22 + 12, 30);
  ctx.quadraticCurveTo(w * 0.22 + 10, 28, w * 0.22, 10);
  ctx.fill();
  // 札
  const sy = h * 0.38;
  ctx.strokeStyle = '#a58a6a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 16, sy - 4);
  ctx.lineTo(w / 2, sy - 16);
  ctx.lineTo(w / 2 + 16, sy - 4);
  ctx.stroke();
  ctx.fillStyle = '#fff6e9';
  roundRect(ctx, 12, sy - 4, w - 24, 22, 6);
  ctx.fill();
  ctx.fillStyle = stage >= 7 ? '#ff7fb4' : '#8a78a8';
  ctx.font = '800 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stage >= 7 ? 'いってきます' : 'OPEN', w / 2, sy + 7);
  if (stage >= 4 && stage < 7) {
    // ドアのすきまの手紙
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(14, h * 0.8);
    ctx.rotate(-0.25);
    ctx.fillRect(-10, -8, 26, 16);
    ctx.fillStyle = '#ff9cc8';
    heartPath(ctx, 3, 0, 4);
    ctx.fill();
    ctx.restore();
  }
}

/* ---------------------------------------------------------------- */

interface Prop {
  key: BackdropKey;
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  /** 背景キャンバス上の中心位置(0..1)と幅(0..1)、縦横比(h/w) */
  sx: number;
  sy: number;
  size: number;
  aspect: number;
  rot: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, stage: number) => void;
  /** アトラス上の位置（px） */
  ax: number;
  ay: number;
}

/** 小物をまとめて描くアトラス（1ドローコール）。タップ判定は小物ごとの見えないメッシュで行う */
const ATLAS = 512;
const ATLAS_POS: Record<BackdropKey, [number, number]> = {
  window_moon: [0, 0],
  shop_door: [256, 0],
  drip_clock: [352, 0],
  photo_frame: [0, 256],
  calendar: [112, 256],
  window_sill: [208, 256],
};

export class Backdrop {
  readonly group = new THREE.Group();
  private plane: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private drop: THREE.Mesh;
  private props: Prop[] = [];
  private stage = -1;
  private planeW = 1;
  private planeH = 1;
  private texH = 1;
  /** 背景キャンバス上端のローカル y */
  private topY = 0;
  private customPhoto: HTMLImageElement | HTMLCanvasElement | null = null;
  private raycaster = new THREE.Raycaster();
  private atlas: HTMLCanvasElement;
  private atlasTex: THREE.CanvasTexture;
  private propMesh: THREE.Mesh;
  private propPos: Float32Array;

  constructor() {
    const [bc, bctx] = makeCanvas(BG_W, BG_H);
    drawBackdrop(bctx);
    const tex = canvasTexture(bc);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    this.skyMat = createSkyMaterial(tex);
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.skyMat);
    // 不透明物の後に描く（盤面に隠れた画素は深度テストで省かれ、空のシェーダーを計算しない）
    this.plane.renderOrder = 100;
    this.plane.frustumCulled = false;
    this.group.add(this.plane);

    const [ac] = makeCanvas(ATLAS, ATLAS);
    this.atlas = ac;
    this.atlasTex = canvasTexture(ac);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const add = (key: BackdropKey, sx: number, sy: number, size: number, aspect: number, px: number, draw: Prop['draw'], rot = 0) => {
      const [c] = makeCanvas(px, Math.round(px * aspect));
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hitMat);
      mesh.name = key;
      this.group.add(mesh);
      const [ax, ay] = ATLAS_POS[key];
      this.props.push({ key, mesh, canvas: c, tex: this.atlasTex, sx, sy, size, aspect, rot, draw, ax, ay });
    };
    add('window_moon', 0.7, 0.07, 0.15, 1, 256, (ctx, w, _h, s) => drawMoon(ctx, w, s));
    add('window_sill', 0.27, 0.152, 0.075, 1.25, 64, drawPot);
    add('photo_frame', 0.165, 0.15, 0.09, 1.25, 112, (ctx, w, h, s) => drawPhotoFrame(ctx, w, h, s, this.customPhoto));
    add('calendar', 0.06, 0.1, 0.1, 1.15, 96, drawCalendar);
    add('drip_clock', 0.83, 0.115, 0.07, 2.8, 64, drawDripClock);
    add('shop_door', 0.935, 0.13, 0.12, 2.2, 96, drawDoor);

    // 見た目用の板（6枚の四角を1つのジオメトリに）
    const n = this.props.length;
    this.propPos = new Float32Array(n * 4 * 3);
    const uvs = new Float32Array(n * 4 * 2);
    const idx: number[] = [];
    this.props.forEach((p, i) => {
      const u0 = p.ax / ATLAS;
      const u1 = (p.ax + p.canvas.width) / ATLAS;
      const v1 = 1 - p.ay / ATLAS;
      const v0 = 1 - (p.ay + p.canvas.height) / ATLAS;
      // 左上, 右上, 左下, 右下
      uvs.set([u0, v1, u1, v1, u0, v0, u1, v0], i * 8);
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
    });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.propPos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    pg.setIndex(idx);
    this.propMesh = new THREE.Mesh(
      pg,
      new THREE.MeshBasicMaterial({ map: this.atlasTex, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.propMesh.renderOrder = -8;
    this.propMesh.frustumCulled = false;
    this.group.add(this.propMesh);

    // しずく時計のしずく
    this.drop = new THREE.Mesh(
      new THREE.CircleGeometry(1, 12),
      new THREE.MeshBasicMaterial({ color: '#a8f0ff', transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.drop.renderOrder = -7;
    this.group.add(this.drop);
  }

  private prop(key: BackdropKey): Prop {
    return this.props.find((p) => p.key === key)!;
  }

  /**
   * カメラ前方の遠方に画面全体を覆うよう配置。
   * anchor: 奥の壁の上端の画面位置(0..1)。縦長画面で壁が下がったときは、
   * 背景の小物（棚・窓辺）が壁のすぐ上に見えるよう背景ごと下へずらす（上に空いた分は夜空）。
   */
  place(camera: THREE.PerspectiveCamera, anchor = 0.2, distance = 40): void {
    const h = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const w = h * camera.aspect;
    this.planeW = w * 1.02;
    this.planeH = h * 1.02;
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.group.translateZ(-distance);
    // 背景テクスチャは縦横比を保って上端揃え
    this.texH = (this.planeW * BG_H) / BG_W;
    this.plane.scale.set(this.planeW, this.planeH, 1);
    const shift = Math.max(0, anchor * this.planeH - (ANCHOR_PX / BG_H) * this.texH);
    this.topY = this.planeH / 2 - shift;
    const u = this.skyMat.uniforms;
    u.uTexTop.value = shift / this.planeH;
    u.uTexH.value = this.texH / this.planeH;
    u.uAspect.value = this.planeW / this.planeH;
    for (const p of this.props) this.layoutProp(p);
    const moon = this.prop('window_moon');
    (u.uMoon.value as THREE.Vector3).set(
      moon.mesh.position.x / this.planeW + 0.5,
      moon.mesh.position.y / this.planeH + 0.5,
      (moon.size * this.planeW * 0.44) / this.planeH,
    );
    this.group.updateMatrixWorld(true);
  }

  private layoutProp(p: Prop): void {
    const tilt = p.key === 'photo_frame' && this.stage >= 3 && this.stage < 6 ? 0.2 : 0;
    const dx = tilt ? 0.012 : 0;
    p.mesh.position.set((p.sx + dx - 0.5) * this.planeW, this.topY - p.sy * this.texH, 0.02);
    p.mesh.scale.set(p.size * this.planeW, p.size * this.planeW * p.aspect, 1);
    p.mesh.rotation.z = p.rot + tilt;
    // 見た目の四角を更新
    const i = this.props.indexOf(p);
    if (i < 0 || !this.propPos) return;
    const hw = p.mesh.scale.x / 2;
    const hh = p.mesh.scale.y / 2;
    const c = Math.cos(p.mesh.rotation.z);
    const sn = Math.sin(p.mesh.rotation.z);
    const corners = [[-hw, hh], [hw, hh], [-hw, -hh], [hw, -hh]];
    corners.forEach(([x, y], k) => {
      this.propPos.set([p.mesh.position.x + x * c - y * sn, p.mesh.position.y + x * sn + y * c, 0.02], (i * 4 + k) * 3);
    });
    (this.propMesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** 転生回数で小物の状態を更新（変化したときだけ描き直す） */
  setRebirths(rebirths: number): void {
    const stage = Math.max(0, Math.min(7, Math.floor(rebirths)));
    if (stage === this.stage) return;
    this.stage = stage;
    for (const p of this.props) this.redraw(p);
  }

  private redraw(p: Prop): void {
    const ctx = p.canvas.getContext('2d')!;
    p.draw(ctx, p.canvas.width, p.canvas.height, this.stage);
    const actx = this.atlas.getContext('2d')!;
    actx.clearRect(p.ax, p.ay, p.canvas.width, p.canvas.height);
    actx.drawImage(p.canvas, p.ax, p.ay);
    p.tex.needsUpdate = true;
    this.layoutProp(p);
  }

  /** 写真立ての中身を差し替える（画像URL / Canvas）。表向き（転生3以上）のときに見える */
  setPhoto(src: string | HTMLCanvasElement): void {
    const apply = (img: HTMLImageElement | HTMLCanvasElement) => {
      this.customPhoto = img;
      if (this.stage >= 0) this.redraw(this.prop('photo_frame'));
    };
    if (typeof src === 'string') {
      const img = new Image();
      img.onload = () => apply(img);
      img.src = src;
    } else apply(src);
  }

  /** 画面上の NDC 座標で小物を判定。手前の occluders に遮られていたら null */
  pick(ndc: THREE.Vector2, camera: THREE.Camera, occluders: THREE.Object3D[]): BackdropKey | null {
    this.raycaster.setFromCamera(ndc, camera);
    if (occluders.length && this.raycaster.intersectObjects(occluders, true).some((h) => !h.object.userData.noOcclude)) return null;
    const hits = this.raycaster.intersectObjects(
      this.props.map((p) => p.mesh),
      false,
    );
    if (!hits.length) return null;
    // 重なっている場合は小さいもの（手前に描かれているもの）を優先
    let best: Prop | null = null;
    for (const h of hits) {
      const p = this.props.find((q) => q.mesh === h.object)!;
      if (!best || p.size * p.aspect < best.size * best.aspect) best = p;
    }
    return best ? best.key : null;
  }

  update(time: number, _fever: number): void {
    // しずく時計：一定間隔でしずくが落ちる（転生が進むと間がのびる）
    const clock = this.prop('drip_clock');
    const interval = this.stage >= 5 ? 1.8 : 1.0;
    const t = (time % interval) / interval;
    const cw = clock.size * this.planeW;
    const ch = cw * clock.aspect;
    const topY = clock.mesh.position.y + ch / 2;
    // しずくの部屋（キャンバス上 y=128..160 / 高さ 179）
    const y0 = topY - ch * (128 / 179);
    const y1 = topY - ch * (158 / 179);
    const fall = t < 0.6 ? 0 : (t - 0.6) / 0.4;
    this.drop.position.set(clock.mesh.position.x, y0 + (y1 - y0) * fall * fall, 0.03);
    this.drop.scale.setScalar(cw * (t < 0.6 ? 0.04 + 0.06 * (t / 0.6) : 0.1));
  }

  setQuality(tier: number): void {
    this.skyMat.uniforms.uQuality.value = tier;
  }
}
