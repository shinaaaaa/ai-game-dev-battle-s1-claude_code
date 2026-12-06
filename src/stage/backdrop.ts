import * as THREE from 'three';
import { canvasTexture, heartPath, makeCanvas, roundRect, softStarPath, sparklePath } from './draw';
import { mulberry } from './machine';

/**
 * 背景：おかし屋さんの店内（夜空の窓・月・棚・小物）。
 * カメラ前方の遠方に「画面に貼りつく」板として配置し、小物は画面比率座標で置く。
 * 小物は src/data/backdrop.ts の BACKDROP_NOTES の object キーに対応し、
 * 転生回数（0〜7）で見た目が変化する。pick() でタップ判定。
 */

const BG_W = 576;
const BG_H = 1024;
/** 背景キャンバス上で「奥の壁の上端」に合わせる行（棚・窓辺の少し下） */
const ANCHOR_PX = 222;

export type BackdropKey = 'window_moon' | 'photo_frame' | 'drip_clock' | 'calendar' | 'window_sill' | 'shop_door';

/** 窓（キャンバス座標） */
const WIN = { x: 150, y: -24, w: 276, h: 184 };

function drawBackdrop(ctx: CanvasRenderingContext2D): void {
  // 壁紙：ピンクのストライプ
  for (let x = 0; x < BG_W; x += 36) {
    ctx.fillStyle = (x / 36) % 2 ? '#ffe3f0' : '#ffd3e8';
    ctx.fillRect(x, 0, 36, BG_H);
  }
  const rnd = mulberry(3);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 70; i++) {
    softStarPath(ctx, rnd() * BG_W, rnd() * BG_H, 4 + rnd() * 3, 2);
    ctx.fill();
  }
  // アーチ窓（夜空）
  const { x: wx, y: wy, w: ww, h: wh } = WIN;
  const archPath = () => {
    ctx.beginPath();
    ctx.moveTo(wx, wy + wh);
    ctx.lineTo(wx, wy + ww / 2);
    ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
    ctx.lineTo(wx + ww, wy + wh);
    ctx.closePath();
  };
  ctx.save();
  archPath();
  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#2c2768');
  sky.addColorStop(0.55, '#7a5bbf');
  sky.addColorStop(1, '#f6a9d0');
  ctx.fillStyle = sky;
  ctx.fill();
  ctx.clip();
  for (let i = 0; i < 60; i++) {
    const x = wx + rnd() * ww;
    const y = wy + rnd() * wh * 0.75;
    ctx.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + rnd() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  sparklePath(ctx, wx + 60, wy + 70, 9);
  ctx.fill();
  sparklePath(ctx, wx + 220, wy + 140, 7);
  ctx.fill();
  // おかしの街のシルエット
  const roofs = [
    [0, 40, 50], [42, 58, 36], [92, 30, 60], [140, 52, 44], [182, 36, 54], [230, 50, 46],
  ];
  roofs.forEach(([x, w, h], i) => {
    const bx = wx + x;
    const by = wy + wh - h;
    ctx.fillStyle = ['#9b7fd6', '#b48ad8', '#8f78cf'][i % 3];
    roundRect(ctx, bx, by, w, h + 4, 8);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx - 4, by + 4);
    ctx.lineTo(bx + w / 2, by - 18);
    ctx.lineTo(bx + w + 4, by + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3a8';
    for (let k = 0; k < 2; k++) ctx.fillRect(bx + 8 + k * (w / 2 - 4), by + 12, 7, 9);
  });
  ctx.restore();
  // 窓枠
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#fff6e9';
  archPath();
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy + 4);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + ww / 2 + 10);
  ctx.lineTo(wx + ww, wy + ww / 2 + 10);
  ctx.stroke();
  // 窓辺（出窓の棚板）
  ctx.fillStyle = '#fff0dc';
  roundRect(ctx, wx - 16, wy + wh - 2, ww + 32, 14, 6);
  ctx.fill();
  ctx.fillStyle = '#e8c9a8';
  ctx.fillRect(wx - 10, wy + wh + 12, ww + 20, 4);
  // カーテン
  for (const s of [-1, 1]) {
    const cx = s < 0 ? wx - 6 : wx + ww + 6;
    const cg = ctx.createLinearGradient(cx - 40, 0, cx + 40, 0);
    cg.addColorStop(0, '#c9b6ff');
    cg.addColorStop(0.5, '#e4d9ff');
    cg.addColorStop(1, '#c9b6ff');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(cx - 30 * s, 0);
    ctx.lineTo(cx + 22 * s, 0);
    ctx.quadraticCurveTo(cx - 6 * s, 110, cx + 10 * s, 200);
    ctx.lineTo(cx - 30 * s, 200);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb7d5';
    ctx.beginPath();
    ctx.arc(cx - 8 * s, 140, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  // 電飾ガーランド
  ctx.strokeStyle = '#8a78a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.quadraticCurveTo(BG_W / 4, 60, BG_W / 2, 20);
  ctx.quadraticCurveTo((BG_W * 3) / 4, 60, BG_W, 14);
  ctx.stroke();
  const bulbCols = ['#fff3a8', '#ffb7d5', '#b8dcff', '#b5f0e0', '#d9c8ff'];
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    const half = t < 0.5;
    const u = half ? t * 2 : (t - 0.5) * 2;
    const x = (half ? 0 : BG_W / 2) + u * (BG_W / 2);
    const y0 = half ? 14 : 20;
    const y1 = half ? 20 : 14;
    const y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * 60 + u * u * y1;
    ctx.fillStyle = bulbCols[i % 5];
    ctx.shadowColor = bulbCols[i % 5];
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  // 左の棚（写真立てが乗る）
  ctx.fillStyle = '#fff0dc';
  roundRect(ctx, 0, 120, 140, 12, 5);
  ctx.fill();
  ctx.fillStyle = '#e8c9a8';
  ctx.fillRect(4, 132, 132, 4);
  // 棚のキャンディ瓶
  const jx = 22;
  const jy = 120;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(ctx, jx, jy - 40, 34, 40, 10);
  ctx.fill();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = ['#ff9cc8', '#ffffff', '#fff3a8', '#b8dcff'][i % 4];
    ctx.beginPath();
    ctx.arc(jx + 8 + rnd() * 18, jy - 8 - rnd() * 20, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ff9cc8';
  roundRect(ctx, jx + 4, jy - 48, 26, 10, 4);
  ctx.fill();
  // 下の腰壁
  ctx.fillStyle = '#d9ccff';
  ctx.fillRect(0, BG_H * 0.55, BG_W, BG_H * 0.45);
  ctx.fillStyle = '#fff6e9';
  ctx.fillRect(0, BG_H * 0.55 - 6, BG_W, 10);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#ffffff';
  for (let x = 20; x < BG_W; x += 72) {
    heartPath(ctx, x + 16, BG_H * 0.62, 10);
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
}

export class Backdrop {
  readonly group = new THREE.Group();
  private plane: THREE.Mesh;
  private planeMat: THREE.MeshBasicMaterial;
  private moonGlow: THREE.Sprite;
  private drop: THREE.Mesh;
  private props: Prop[] = [];
  private stage = -1;
  private planeW = 1;
  private planeH = 1;
  private texH = 1;
  /** 背景キャンバス上端のローカル y */
  private topY = 0;
  private filler: THREE.Mesh;
  private tint = new THREE.Color();
  private customPhoto: HTMLImageElement | HTMLCanvasElement | null = null;
  private raycaster = new THREE.Raycaster();

  constructor() {
    const [bc, bctx] = makeCanvas(BG_W, BG_H);
    drawBackdrop(bctx);
    this.planeMat = new THREE.MeshBasicMaterial({ map: canvasTexture(bc), depthWrite: false, fog: false });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planeMat);
    this.plane.renderOrder = -10;
    this.group.add(this.plane);
    // 縦長画面で背景を下へずらしたときの上側の壁紙（同じストライプ）
    const [fc, fctx] = makeCanvas(72, 8);
    fctx.fillStyle = '#ffd3e8';
    fctx.fillRect(0, 0, 36, 8);
    fctx.fillStyle = '#ffe3f0';
    fctx.fillRect(36, 0, 36, 8);
    const ft = canvasTexture(fc);
    ft.wrapS = THREE.RepeatWrapping;
    ft.repeat.set(BG_W / 72, 1);
    this.filler = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ft, depthWrite: false, fog: false }));
    this.filler.renderOrder = -10;
    this.group.add(this.filler);

    const glowC = makeCanvas(128, 128);
    const gg = glowC[1].createRadialGradient(64, 64, 0, 64, 64, 64);
    gg.addColorStop(0, 'rgba(255,246,200,0.75)');
    gg.addColorStop(0.4, 'rgba(255,220,240,0.25)');
    gg.addColorStop(1, 'rgba(255,220,240,0)');
    glowC[1].fillStyle = gg;
    glowC[1].fillRect(0, 0, 128, 128);
    this.moonGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: canvasTexture(glowC[0]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    this.moonGlow.renderOrder = -9;
    this.group.add(this.moonGlow);

    const add = (key: BackdropKey, sx: number, sy: number, size: number, aspect: number, px: number, draw: Prop['draw'], rot = 0) => {
      const [c] = makeCanvas(px, Math.round(px * aspect));
      const tex = canvasTexture(c);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }),
      );
      mesh.renderOrder = -8;
      mesh.name = key;
      this.group.add(mesh);
      this.props.push({ key, mesh, canvas: c, tex, sx, sy, size, aspect, rot, draw });
    };
    add('window_moon', 0.63, 0.068, 0.15, 1, 256, (ctx, w, _h, s) => drawMoon(ctx, w, s));
    add('window_sill', 0.36, 0.128, 0.08, 1.25, 64, drawPot);
    add('photo_frame', 0.175, 0.082, 0.1, 1.25, 112, (ctx, w, h, s) => drawPhotoFrame(ctx, w, h, s, this.customPhoto));
    add('calendar', 0.068, 0.06, 0.12, 1.15, 96, drawCalendar);
    add('drip_clock', 0.805, 0.1, 0.075, 2.8, 64, drawDripClock);
    add('shop_door', 0.925, 0.155, 0.15, 2.2, 96, drawDoor);

    // しずく時計のしずく
    this.drop = new THREE.Mesh(
      new THREE.CircleGeometry(1, 12),
      new THREE.MeshBasicMaterial({ color: '#a8dcff', transparent: true, depthWrite: false, fog: false }),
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
   * 背景の小物（棚・窓辺）が壁のすぐ上に見えるよう背景ごと下へずらす。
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
    this.plane.scale.set(this.planeW, this.texH, 1);
    const shift = Math.max(0, anchor * this.planeH - (ANCHOR_PX / BG_H) * this.texH);
    this.topY = this.planeH / 2 - shift;
    this.plane.position.set(0, this.topY - this.texH / 2, 0);
    this.filler.visible = shift > 0.001;
    this.filler.scale.set(this.planeW, Math.max(0.001, shift), 1);
    this.filler.position.set(0, this.planeH / 2 - shift / 2, 0);
    for (const p of this.props) this.layoutProp(p);
    const moon = this.prop('window_moon');
    this.moonGlow.position.set(moon.mesh.position.x, moon.mesh.position.y, 0.01);
    this.group.updateMatrixWorld(true);
  }

  private layoutProp(p: Prop): void {
    const tilt = p.key === 'photo_frame' && this.stage >= 3 && this.stage < 6 ? 0.2 : 0;
    const dx = tilt ? 0.012 : 0;
    p.mesh.position.set((p.sx + dx - 0.5) * this.planeW, this.topY - p.sy * this.texH, 0.02);
    p.mesh.scale.set(p.size * this.planeW, p.size * this.planeW * p.aspect, 1);
    p.mesh.rotation.z = p.rot + tilt;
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
    if (occluders.length && this.raycaster.intersectObjects(occluders, true).length > 0) return null;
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

  update(time: number, fever: number): void {
    const moon = this.prop('window_moon');
    const pulse = 1 + 0.04 * Math.sin(time * 1.3);
    this.moonGlow.material.opacity = Math.min(1, 0.75 + 0.25 * Math.sin(time * 0.9) + fever * 0.3);
    this.moonGlow.scale.setScalar(moon.size * this.planeW * 2.6 * pulse);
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
    if (fever > 0.01) {
      this.tint.setHSL((time * 0.15) % 1, 0.6, 0.85);
      this.planeMat.color.setRGB(1, 1, 1).lerp(this.tint, fever * 0.6);
    } else {
      this.planeMat.color.setRGB(1, 1, 1);
    }
  }
}
