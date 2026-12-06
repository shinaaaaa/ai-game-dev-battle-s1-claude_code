import * as THREE from 'three';
import { FRONT_Z, GUTTER, HALF_W, PIT_Y, PUSHER_H, SIDE_OPEN_Z, WALL_TOP, WALL_Z } from './constants';
import { canvasTexture, makeCanvas, roundRect, softStarPath, sparklePath } from './draw';
import { CANOPY, canopyEdge, Decor, type GlowPoints } from './decor';
import { fxQuality, fxUniforms, holoPatch, mergeStatic, NEON, paint, PAL, updateFx } from './materials';
import { bus } from '../core/events';
import { Sparkles } from './effects';

/**
 * 環境マップ：夜のスタジオ。上はラベンダーホワイトの大きなソフトボックス、
 * まわりにパステルネオンの帯（コインの縁や傾いた面にミント・ピンク・スカイが映り込む）。
 */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const colors: number[] = [];
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const top = new THREE.Color('#f4eeff');
  const mid = new THREE.Color('#8c7ad0');
  const bot = new THREE.Color('#2a2264');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y > 0) c.copy(mid).lerp(top, Math.pow(y, 0.7));
    else c.copy(mid).lerp(bot, Math.min(1, -y * 1.6));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = (col: THREE.ColorRepresentation, k: number, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  box('#fff8f0', 3.2, 0, 8, -3, 9, 5);
  box('#ffffff', 2.2, 0, 7, 4, 6, 3);
  box(PAL.pink, 2.4, -7, 3, 2, 2.5, 6);
  box(PAL.mint, 2.2, 7, 3, 0, 2.5, 6);
  box(PAL.sky, 2.0, 4, 3, -7, 5, 2);
  box(PAL.lemon, 2.2, -3, 2, 7, 5, 1.6);
  box(PAL.lavender, 2.0, -5, 2, -6, 4, 2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  geo.dispose();
  return rt.texture;
}

/* ------------------------------------------------------------------ */
/* テクスチャ（すべて CanvasTexture, 1024px 以下）                      */
/* ------------------------------------------------------------------ */

/** 盤面：夜空を映したガラス。パステルの格子、星座、手前の GET ライン */
function tableTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = Math.round((512 * (FRONT_Z - WALL_Z)) / (2 * HALF_W));
  const [c, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b1552');
  g.addColorStop(0.5, '#2a2170');
  g.addColorStop(1, '#3a2d86');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // ガラスに映る夜空のにじみ（ラベンダーとミントの雲）
  const blob = (x: number, y: number, r: number, col: string) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  blob(W * 0.25, H * 0.35, 220, 'rgba(201,182,255,0.22)');
  blob(W * 0.8, H * 0.6, 240, 'rgba(168,240,220,0.14)');
  blob(W * 0.45, H * 0.85, 200, 'rgba(255,183,213,0.16)');
  // パステルの格子（ダイヤ柄）
  const step = 64;
  ctx.lineWidth = 1.6;
  let k = 0;
  for (let i = -H; i < W + H; i += step) {
    ctx.strokeStyle = k++ % 2 ? 'rgba(168,240,220,0.32)' : 'rgba(255,183,213,0.32)';
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, H);
    ctx.lineTo(i + H, 0);
    ctx.stroke();
  }
  // 交点の小さな星
  for (let y = 0; y <= H + step; y += step / 2) {
    for (let x = (y / (step / 2)) % 2 ? step / 2 : 0; x <= W; x += step) {
      ctx.fillStyle = 'rgba(255,243,168,0.55)';
      softStarPath(ctx, x, y, 4, 1.8);
      ctx.fill();
    }
  }
  // 星座（点と細い線）
  const rnd = mulberry(7);
  for (let s = 0; s < 4; s++) {
    const cx = 60 + rnd() * (W - 120);
    const cy = 60 + rnd() * (H - 200);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 5; i++) pts.push([cx + (rnd() - 0.5) * 140, cy + (rnd() - 0.5) * 110]);
    ctx.strokeStyle = 'rgba(184,220,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    for (const [x, y] of pts) {
      ctx.fillStyle = '#ffffff';
      sparklePath(ctx, x, y, 7);
      ctx.fill();
    }
  }
  // 中央のメダリオン（月と星のリング）
  const mx = W / 2;
  const my = H * 0.56;
  ctx.strokeStyle = 'rgba(201,182,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([2, 10]);
  ctx.beginPath();
  ctx.arc(mx, my, 150, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,183,213,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mx, my, 122, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,243,168,0.25)';
  softStarPath(ctx, mx, my, 96, 44);
  ctx.fill();
  // 手前の GET ライン（レモンとピンクのネオン斜線）
  const bandH = 30;
  ctx.fillStyle = '#2a2170';
  ctx.fillRect(0, H - bandH, W, bandH);
  for (let x = -bandH, i = 0; x < W + bandH; x += 32, i++) {
    ctx.fillStyle = i % 2 ? '#ffb7d5' : '#fff3a8';
    ctx.beginPath();
    ctx.moveTo(x, H - bandH);
    ctx.lineTo(x + 14, H - bandH);
    ctx.lineTo(x + 14 + bandH, H);
    ctx.lineTo(x + bandH, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#a8f0dc';
  ctx.fillRect(0, H - bandH - 4, W, 3);
  return canvasTexture(c);
}

/** 押し出し台のアトラス：上面(v 0.25..1)・前面(v 0..0.18)・側面(その間) */
function pusherTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  // 上面（キャンバスの上 75%）
  const topH = S * 0.75;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3a2f86' : '#5244a6';
    ctx.fillRect((i * S) / 8, 0, S / 8, topH);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = NEON[i % 5];
    ctx.globalAlpha = 0.55;
    ctx.fillRect((i * S) / 8 - 1, 0, 2, topH);
  }
  ctx.globalAlpha = 0.7;
  for (let y = 24; y < topH; y += 56) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = NEON[(i + y / 56) % 5 | 0];
      softStarPath(ctx, (i * 2 + 1 + ((y / 56) % 2)) * (S / 8), y, 8, 3.5);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // 側面
  ctx.fillStyle = '#2e2574';
  ctx.fillRect(0, topH, S, S * 0.07);
  // 前面（下 18%）：フリルとネオン
  const fy = S * 0.82;
  const fh = S - fy;
  const fg = ctx.createLinearGradient(0, fy, 0, S);
  fg.addColorStop(0, '#c9b6ff');
  fg.addColorStop(1, '#ffb7d5');
  ctx.fillStyle = fg;
  ctx.fillRect(0, fy, S, fh);
  ctx.fillStyle = '#fff6fb';
  ctx.fillRect(0, fy, S, fh * 0.28);
  for (let x = 0; x < S; x += 32) {
    ctx.beginPath();
    ctx.arc(x + 16, fy + fh * 0.28, 16, 0, Math.PI);
    ctx.fill();
  }
  for (let x = 0; x < S; x += 32) {
    ctx.fillStyle = '#fff3a8';
    softStarPath(ctx, x + 16, fy + fh * 0.72, 8, 3.4);
    ctx.fill();
  }
  ctx.fillStyle = '#a8f0dc';
  ctx.fillRect(0, S - 5, S, 5);
  return canvasTexture(c);
}

/** 奥の壁：メリーゴーランドの胴（夜色のミラーパネル）＋ネオンの看板 */
function wallTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = Math.round((W * (WALL_TOP - PUSHER_H)) / (HALF_W * 2 + 0.3));
  const [c, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a2170');
  g.addColorStop(1, '#16113f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // アーチのミラーパネル
  const n = 10;
  const pw = W / n;
  for (let i = 0; i < n; i++) {
    const x = i * pw + 10;
    const mg = ctx.createLinearGradient(0, 30, 0, H - 20);
    mg.addColorStop(0, 'rgba(201,182,255,0.35)');
    mg.addColorStop(0.5, 'rgba(184,220,255,0.12)');
    mg.addColorStop(1, 'rgba(255,183,213,0.28)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.moveTo(x, H - 18);
    ctx.lineTo(x, 30 + (pw - 20) / 2);
    ctx.arc(x + (pw - 20) / 2, 30 + (pw - 20) / 2, (pw - 20) / 2, Math.PI, 0);
    ctx.lineTo(x + pw - 20, H - 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,227,163,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // 上下のネオンライン
  ctx.shadowBlur = 12;
  ctx.shadowColor = PAL.pink;
  ctx.fillStyle = PAL.pink;
  ctx.fillRect(0, 6, W, 4);
  ctx.shadowColor = PAL.mint;
  ctx.fillStyle = PAL.mint;
  ctx.fillRect(0, H - 9, W, 4);
  ctx.shadowBlur = 0;
  // 看板（中央）
  const sw = W * 0.56;
  const sh = H * 0.62;
  const sx = (W - sw) / 2;
  const sy = H * 0.2;
  ctx.fillStyle = 'rgba(15,12,46,0.85)';
  roundRect(ctx, sx, sy, sw, sh, sh / 2);
  ctx.fill();
  ctx.shadowColor = PAL.lavender;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = PAL.lavender;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = '800 50px "M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Arial Rounded MT Bold",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ty = sy + sh * 0.42;
  ctx.shadowColor = PAL.pink;
  ctx.shadowBlur = 16;
  const tg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
  tg.addColorStop(0, '#ffd6ea');
  tg.addColorStop(0.5, '#fffbe6');
  tg.addColorStop(1, '#d8f7ff');
  ctx.fillStyle = tg;
  ctx.fillText('STAR SUGAR', W / 2, ty);
  ctx.shadowColor = PAL.mint;
  ctx.font = '800 30px "M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Arial Rounded MT Bold",sans-serif';
  ctx.fillStyle = PAL.mint;
  ctx.fillText('★ P U S H E R ★', W / 2, sy + sh * 0.8);
  ctx.shadowBlur = 0;
  return canvasTexture(c);
}

function stripeTexture(cols: string[], n = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const w = 128 / n;
  for (let i = -n; i < n * 2; i++) {
    ctx.fillStyle = cols[((i % cols.length) + cols.length) % cols.length];
    ctx.beginPath();
    ctx.moveTo(i * w, 0);
    ctx.lineTo(i * w + w, 0);
    ctx.lineTo(i * w + w + 128, 128);
    ctx.lineTo(i * w + 128, 128);
    ctx.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** キャビネット：夜色に星と水玉 */
function cabinetTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#231c62';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 128; x += 32) {
      const ox = (y / 32) % 2 ? 16 : 0;
      ctx.fillStyle = NEON[((x + y) / 32) % 5];
      ctx.globalAlpha = 0.45;
      if ((x / 32 + y / 32) % 3 === 0) {
        softStarPath(ctx, x + ox + 8, y + 12, 6, 2.6);
      } else {
        ctx.beginPath();
        ctx.arc(x + ox + 8, y + 12, 3, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function counterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#3a2f86');
  g.addColorStop(1, '#241c66');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  for (let x = 8; x < 256; x += 16) {
    ctx.fillStyle = NEON[(x / 16) % 5 | 0];
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(x, 10, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** BoxGeometry の各面の UV を v の範囲へ寄せる（+x,-x,+y,-y,+z,-z の順） */
function boxAtlas(g: THREE.BoxGeometry, ranges: Array<[number, number]>): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const idx = g.getIndex()!;
  const done = new Uint8Array(uv.count);
  g.groups.forEach((grp) => {
    const [v0, v1] = ranges[grp.materialIndex ?? 0];
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      const vi = idx.getX(i);
      if (done[vi]) continue;
      done[vi] = 1;
      uv.setY(vi, v0 + uv.getY(vi) * (v1 - v0));
    }
  });
  g.clearGroups();
  return g;
}

/** 電飾の点滅パターン */
const CHASE_MODES = 3;

/**
 * プッシャー本体の見た目（物理は Stage 側）。
 * 静的な部品は最後にマテリアルごとにまとめる（ドローコール削減）。
 */
export class Machine {
  readonly group = new THREE.Group();
  readonly pusher: THREE.Mesh;
  readonly tableMat: THREE.MeshStandardMaterial;
  private guards: THREE.Mesh;
  private bulbs: THREE.InstancedMesh;
  private bulbPhase: Float32Array;
  private bulbKind: Uint8Array;
  private bulbColor = new THREE.Color();
  private halos: GlowPoints;
  private decor: Decor;
  private pillarTex: THREE.CanvasTexture;
  private traySparkles: Sparkles;
  private trayPulse = 0;
  private trayGlowMat: THREE.MeshBasicMaterial;
  private lastTime = 0;
  private tmpColor = new THREE.Color();

  constructor() {
    const g = this.group;
    const statics = new THREE.Group();
    g.add(statics);

    // ── 共有マテリアル ──
    // 金属の飾り（シャンパンゴールド・ローズゴールド・パール）。頂点カラーで色分けして1つにまとめる
    const trimMat = holoPatch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.25, envMapIntensity: 1.2 }), { holo: 0.08 });
    // ネオン管（自己発光、ライティングなし）
    const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    // 暗い穴・内壁
    const darkMat = new THREE.MeshBasicMaterial({ vertexColors: true });

    // ── テーブル（夜空を映したガラス＋ホロ＋ラメ） ──
    const depth = FRONT_Z - WALL_Z;
    const tableTex = tableTexture();
    this.tableMat = holoPatch(
      new THREE.MeshStandardMaterial({
        map: tableTex,
        emissiveMap: tableTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.4,
        roughness: 0.22,
        metalness: 0.15,
        envMapIntensity: 0.55,
      }),
      { holo: 0.07, glitter: 1.4, glitterScale: 6.5, aurora: 0.6 },
    );
    const table = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, depth), this.tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.set(0, 0, WALL_Z + depth / 2);
    table.receiveShadow = true;
    g.add(table);
    // テーブル手前の面（ネオンのグラデーション）
    const ff = new THREE.PlaneGeometry(HALF_W * 2, 0.5, 1, 2);
    const ffc = new Float32Array(ff.getAttribute('position').count * 3);
    for (let i = 0; i < ffc.length / 3; i++) {
      const y = ff.getAttribute('position').getY(i);
      this.tmpColor.set(y > 0 ? PAL.pink : '#4b3a9a');
      ffc.set([this.tmpColor.r, this.tmpColor.g, this.tmpColor.b], i * 3);
    }
    ff.setAttribute('color', new THREE.BufferAttribute(ffc, 3));
    const frontFace = new THREE.Mesh(ff, darkMat);
    frontFace.position.set(0, -0.25, FRONT_Z);
    statics.add(frontFace);
    const trim = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.05, 0.05, HALF_W * 2 + 0.1, 12), PAL.champagne), trimMat);
    trim.rotation.z = Math.PI / 2;
    trim.position.set(0, -0.04, FRONT_Z + 0.01);
    statics.add(trim);

    // ── 押し出し台（アトラス1枚・1ドローコール） ──
    const pusherTex = pusherTexture();
    const pusherGeo = boxAtlas(new THREE.BoxGeometry(HALF_W * 2 - 0.02, PUSHER_H, 1), [
      [0.76, 0.81], [0.76, 0.81], [0.25, 1.0], [0.76, 0.81], [0.0, 0.18], [0.76, 0.81],
    ]);
    // 上面テクスチャは上の 75% を使う（v=1..0.25）。boxAtlas が [0.25,1] に寄せている
    pusherGeo.translate(0, 0, -0.5); // 前面を原点に（奥へ伸縮させる）
    const pusherMat = holoPatch(
      new THREE.MeshStandardMaterial({ map: pusherTex, emissiveMap: pusherTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.22, roughness: 0.35, metalness: 0.1 }),
      { holo: 0.1, glitter: 0.8, glitterScale: 7 },
    );
    this.pusher = new THREE.Mesh(pusherGeo, pusherMat);
    this.pusher.castShadow = true;
    this.pusher.receiveShadow = true;
    g.add(this.pusher);

    // ── 奥の壁（メリーゴーランドの胴＋看板） ──
    const wallH = WALL_TOP - PUSHER_H;
    const wallTex = wallTexture();
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2 + 0.3, wallH),
      new THREE.MeshStandardMaterial({ map: wallTex, emissiveMap: wallTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.75, roughness: 0.4 }),
    );
    wall.position.set(0, PUSHER_H + 0.03 + wallH / 2, WALL_Z);
    g.add(wall);
    // 壁の上面（投入口の台）
    const wallTop = new THREE.Mesh(paint(new THREE.BoxGeometry(HALF_W * 2 + 0.3, 0.06, 0.32), '#2a2170'), darkMat);
    wallTop.position.set(0, WALL_TOP + 0.01, WALL_Z - 0.15);
    statics.add(wallTop);
    // 投入口の縁（シャンパンゴールド）
    const rail = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.07, 0.07, HALF_W * 2 + 0.4, 12), PAL.champagne), trimMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, WALL_TOP + 0.03, WALL_Z + 0.02);
    statics.add(rail);

    // ── 左右のアクリル壁（ホロのうすい板） ──
    const acrylic = holoPatch(
      new THREE.MeshStandardMaterial({ color: '#d9ccff', transparent: true, opacity: 0.2, roughness: 0.1, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
      { holo: 0.22 },
    );
    const backLen = SIDE_OPEN_Z - WALL_Z;
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.25, backLen), acrylic);
      panel.position.set(s * (HALF_W + 0.05), 0.625, WALL_Z + backLen / 2);
      statics.add(panel);
      // 上のネオン管
      const top = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.04, 0.04, backLen, 8), s < 0 ? PAL.pink : PAL.mint), neonMat);
      top.rotation.x = Math.PI / 2;
      top.position.set(s * (HALF_W + 0.05), 1.25, WALL_Z + backLen / 2);
      statics.add(top);
      // 手前の低いフチ
      const lipLen = FRONT_Z - SIDE_OPEN_Z;
      const lip = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.04, 0.04, lipLen, 8), PAL.champagne), trimMat);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(s * (HALF_W + 0.02), 0.04, SIDE_OPEN_Z + lipLen / 2);
      statics.add(lip);
    }

    // ── サイドガード（ミントのアクリル、レベルで伸びる）。左右を1メッシュに ──
    const guardMat = new THREE.MeshStandardMaterial({
      color: PAL.mint, transparent: true, opacity: 0.42, roughness: 0.15, depthWrite: false, emissive: new THREE.Color(PAL.mint), emissiveIntensity: 0.45,
    });
    const gl = new THREE.BoxGeometry(0.07, 1, 1);
    gl.translate(-(HALF_W + 0.05), 0.5, 0.5);
    const gr = new THREE.BoxGeometry(0.07, 1, 1);
    gr.translate(HALF_W + 0.05, 0.5, 0.5);
    this.guards = new THREE.Mesh(mergeBoxes(gl, gr), guardMat);
    this.guards.position.set(0, 0, SIDE_OPEN_Z);
    g.add(this.guards);
    this.setSideGuard(0, 0.3);

    // ── キャビネット（左右） ──
    const cabTex = cabinetTexture();
    cabTex.repeat.set(1, 3);
    const cabMat = holoPatch(new THREE.MeshStandardMaterial({ map: cabTex, emissiveMap: cabTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.3, roughness: 0.55 }), {
      glitter: 0.9,
      glitterScale: 5,
    });
    const cabLen = FRONT_Z + 2.2 - (WALL_Z - 1.5);
    const cabW = 2.2;
    for (const s of [-1, 1]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(cabW, 3.4, cabLen), cabMat);
      cab.position.set(s * (HALF_W + GUTTER + cabW / 2), 0.25 - 1.7, WALL_Z - 1.5 + cabLen / 2);
      statics.add(cab);
      const edge = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.06, 0.06, cabLen, 10), s < 0 ? PAL.mint : PAL.pink), neonMat);
      edge.rotation.x = Math.PI / 2;
      edge.position.set(s * (HALF_W + GUTTER), 0.27, WALL_Z - 1.5 + cabLen / 2);
      statics.add(edge);
    }
    // ── 奥の柱（キャンディストライプ、ゆっくりねじれて見える） ──
    this.pillarTex = stripeTexture(['#ffffff', PAL.pink, '#ffffff', PAL.mint, '#ffffff', PAL.lavender], 6);
    this.pillarTex.repeat.set(2, 3);
    const pillarMat = new THREE.MeshStandardMaterial({ map: this.pillarTex, emissiveMap: this.pillarTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.25, roughness: 0.3 });
    for (const s of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, WALL_TOP + 0.4, 16), pillarMat);
      pillar.position.set(s * (HALF_W + 0.5), (WALL_TOP + 0.4) / 2, WALL_Z - 0.25);
      statics.add(pillar);
      const cap = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.26, 0.22, 0.12, 16), PAL.champagne), trimMat);
      cap.position.set(s * (HALF_W + 0.5), WALL_TOP + 0.44, WALL_Z - 0.25);
      statics.add(cap);
    }
    // ── 落とし穴・内壁（暗色） ──
    for (const s of [-1, 1]) {
      const pit = new THREE.Mesh(paint(new THREE.PlaneGeometry(GUTTER, FRONT_Z - WALL_Z + 3), '#0b0924'), darkMat);
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(s * (HALF_W + GUTTER / 2), PIT_Y, (FRONT_Z + WALL_Z) / 2 + 1.5);
      statics.add(pit);
      const side = new THREE.Mesh(paint(new THREE.PlaneGeometry(FRONT_Z - WALL_Z, -PIT_Y), '#1a1450', 0.0), darkMat);
      side.rotation.y = (s * Math.PI) / 2;
      side.position.set(s * HALF_W, PIT_Y / 2, (FRONT_Z + WALL_Z) / 2);
      statics.add(side);
    }
    const frontPit = new THREE.Mesh(paint(new THREE.PlaneGeometry(HALF_W * 2 + GUTTER * 2, 1.2), '#0b0924'), darkMat);
    frontPit.rotation.x = -Math.PI / 2;
    frontPit.position.set(0, -1.1, FRONT_Z + 0.5);
    statics.add(frontPit);
    const frontInner = new THREE.Mesh(paint(new THREE.PlaneGeometry(HALF_W * 2, 0.6), '#1a1450'), darkMat);
    frontInner.position.set(0, -0.8, FRONT_Z);
    statics.add(frontInner);

    // ── 手前のカウンター（受け皿） ──
    const counterTex = counterTexture();
    counterTex.repeat.set(4, 1);
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_W * 2 + GUTTER * 2 + 4.4, 3, 3.2),
      new THREE.MeshStandardMaterial({ map: counterTex, emissiveMap: counterTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35, roughness: 0.5 }),
    );
    const cTop = -0.2;
    const cFront = FRONT_Z + 0.7;
    counter.position.set(0, cTop - 1.5, cFront + 1.6);
    statics.add(counter);
    const counterTrim = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.06, 0.06, HALF_W * 2 + GUTTER * 2 + 4.4, 12), PAL.lavender), neonMat);
    counterTrim.rotation.z = Math.PI / 2;
    counterTrim.position.set(0, cTop + 0.02, cFront);
    statics.add(counterTrim);
    // 受け皿（ローズゴールド）
    const tray = new THREE.Mesh(paint(new THREE.CylinderGeometry(1.4, 1.2, 0.18, 32, 1, true), PAL.rose), trimMat);
    tray.scale.set(1.6, 1, 0.42);
    tray.position.set(0, cTop + 0.09, cFront + 0.8);
    statics.add(tray);
    const trayIn = new THREE.Mesh(paint(new THREE.CircleGeometry(1.2, 32), '#f9d2c4'), trimMat);
    trayIn.rotation.x = -Math.PI / 2;
    trayIn.scale.set(1.6, 0.42, 1);
    trayIn.position.set(0, cTop + 0.01, cFront + 0.8);
    statics.add(trayIn);
    // 受け皿の光（コイン獲得でふわっと光る）
    this.trayGlowMat = new THREE.MeshBasicMaterial({ color: '#fff3c8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const trayGlow = new THREE.Mesh(new THREE.CircleGeometry(1.25, 32), this.trayGlowMat);
    trayGlow.rotation.x = -Math.PI / 2;
    trayGlow.scale.set(1.6, 0.42, 1);
    trayGlow.position.set(0, cTop + 0.03, cFront + 0.8);
    trayGlow.userData.keep = true;
    trayGlow.userData.noOcclude = true;
    g.add(trayGlow);

    // ── 電飾（星形）：屋根の垂れ幕・キャビネットのふち・カウンターのふち ──
    const bulbPos: THREE.Vector3[] = [];
    const kinds: number[] = [];
    // 屋根（前半分の楕円に沿って）
    const nCan = 17;
    for (let i = 0; i < nCan; i++) {
      const a = Math.PI * (i / (nCan - 1));
      bulbPos.push(canopyEdge(a));
      kinds.push(0);
    }
    // 壁の上（屋根の外側）
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        bulbPos.push(new THREE.Vector3(s * (CANOPY.r + 0.4 + i * 0.36), WALL_TOP + 0.12, WALL_Z + 0.02));
        kinds.push(0);
      }
    }
    // アクリル壁の上のネオン管に沿って
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const z = WALL_Z + 0.35 + i * ((SIDE_OPEN_Z - WALL_Z - 0.5) / 7);
        bulbPos.push(new THREE.Vector3(s * (HALF_W + 0.05), 1.33, z));
        kinds.push(1);
      }
    }
    for (let i = 0; i < 13; i++) {
      const x = -HALF_W - 0.4 + (i / 12) * (HALF_W * 2 + 0.8);
      bulbPos.push(new THREE.Vector3(x, cTop + 0.12, cFront + 0.06));
      kinds.push(2);
    }
    const starBulb = new THREE.ExtrudeGeometry(starShape(0.1, 0.045), { depth: 0.03, bevelEnabled: false });
    starBulb.translate(0, 0, -0.015);
    this.bulbs = new THREE.InstancedMesh(starBulb, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), bulbPos.length);
    this.bulbPhase = new Float32Array(bulbPos.length);
    this.bulbKind = Uint8Array.from(kinds);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    bulbPos.forEach((p, i) => {
      // カメラの方へ少し起こす（真上から見ても星形が見える）
      e.set(this.bulbKind[i] === 0 ? 0 : -0.95, 0, 0);
      q.setFromEuler(e);
      m4.compose(p, q, new THREE.Vector3(1, 1, 1));
      this.bulbs.setMatrixAt(i, m4);
      this.bulbs.setColorAt(i, new THREE.Color(NEON[i % 5]));
      this.bulbPhase[i] = i;
    });
    this.bulbs.frustumCulled = false;
    g.add(this.bulbs);

    // ── 飾り（屋根・ユニコーン・おかし・星くず・スポットライト） ──
    this.decor = new Decor();
    g.add(this.decor.group);
    this.halos = this.decor.initHalos(bulbPos, 0.62);

    // 受け皿のキラキラ
    this.traySparkles = new Sparkles(90, 0.26);
    this.traySparkles.points.userData.noOcclude = true;
    g.add(this.traySparkles.points);
    bus.on('coin:collected', (e) => this.onCollected(e.kind === 'dream' ? 2 : 6));
    bus.on('item:collected', () => this.onCollected(10));

    // 静的メッシュをまとめる
    mergeStatic(statics);
  }

  private onCollected(n: number): void {
    const cFront = FRONT_Z + 0.7;
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 3.2;
      this.traySparkles.emit(x, -0.15, cFront + 0.6 + Math.random() * 0.5, new THREE.Color(NEON[(Math.random() * 5) | 0]).getHex(), 1, 0.3, 1.3);
    }
    this.trayPulse = Math.min(1, this.trayPulse + 0.25 + n * 0.04);
  }

  setPusherFront(front: number): void {
    // 見た目は壁の少し奥までに切り詰める（壁越しに台の上面が見えないように）
    this.pusher.position.set(0, PUSHER_H / 2, front);
    this.pusher.scale.z = front - (WALL_Z - 0.32);
  }

  setSideGuard(level: number, len: number): void {
    const vis = level > 0.001;
    this.guards.visible = vis;
    if (!vis) return;
    const h = 0.35 + 0.65 * level;
    this.guards.scale.set(1, h, len);
  }

  /** 画質（0..3）。low ではハロー・星くずを削る */
  setQuality(tier: number): void {
    fxQuality.tier = tier;
    fxUniforms.uFxOn.value = tier > 0 ? 1 : 0;
    this.decor.setQuality(tier);
  }

  /** 半球光・平行光の色（夜色の盤面に合わせる。フィーバー中は虹色に巡る） */
  applyLights(hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight, time: number, f: number): void {
    hemi.color.set('#efe6ff');
    hemi.groundColor.set('#4a3a9a');
    sun.color.set('#fff3ea');
    hemi.intensity = 1.0 + f * 0.3;
    sun.intensity = 1.7 - f * 0.4;
    if (f > 0.01) {
      this.tmpColor.setHSL((time * 0.2 + 0.5) % 1, 0.8, 0.82);
      sun.color.lerp(this.tmpColor, f * 0.5);
      this.tmpColor.setHSL((time * 0.2) % 1, 0.9, 0.8);
      hemi.color.lerp(this.tmpColor, f * 0.6);
    }
  }

  /** 電飾のチカチカ（パターンが流れる。フィーバー中は速く・虹色に） */
  update(time: number, fever: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    updateFx(time, fever);
    const n = this.bulbPhase.length;
    const speed = 1 + fever * 2.5;
    // 8秒ごとにパターンを切り替える：0=流れる, 1=交互, 2=きらめき
    const mode = Math.floor(time / 8) % CHASE_MODES;
    const hc = this.halos.color;
    for (let i = 0; i < n; i++) {
      let on: number;
      const p = this.bulbPhase[i];
      if (mode === 0) on = Math.pow(0.5 + 0.5 * Math.sin(time * 4 * speed - p * 0.7), 2);
      else if (mode === 1) on = (Math.floor(time * 2 * speed) + i) % 2 ? 1 : 0.25;
      else on = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(time * (2 + (p % 3)) * speed + p * 1.7)), 6);
      if (fever > 0.05) {
        this.bulbColor.setHSL((i * 0.07 + time * 0.5) % 1, 0.9, 0.75);
      } else {
        this.bulbColor.set(NEON[i % 5]);
      }
      const k = 0.4 + 0.8 * on;
      hc[i * 3] = this.bulbColor.r * on * 0.55;
      hc[i * 3 + 1] = this.bulbColor.g * on * 0.55;
      hc[i * 3 + 2] = this.bulbColor.b * on * 0.55;
      this.bulbColor.multiplyScalar(k);
      this.bulbs.setColorAt(i, this.bulbColor);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
    this.halos.markColorsDirty();

    // 柱のストライプがゆっくり回る
    this.pillarTex.offset.x = (time * 0.08) % 1;
    this.decor.update(time, fever);

    // 受け皿
    this.trayPulse = Math.max(0, this.trayPulse - dt * 1.5);
    this.trayGlowMat.opacity = this.trayPulse * 0.45;
    this.traySparkles.update(dt);
  }
}

function starShape(ro: number, ri: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

function mergeBoxes(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const pa = a.toNonIndexed();
  const pb = b.toNonIndexed();
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const A = pa.getAttribute(name) as THREE.BufferAttribute;
    const B = pb.getAttribute(name) as THREE.BufferAttribute;
    const arr = new Float32Array(A.array.length + B.array.length);
    arr.set(A.array as Float32Array, 0);
    arr.set(B.array as Float32Array, A.array.length);
    out.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
  }
  return out;
}
