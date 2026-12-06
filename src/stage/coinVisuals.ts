import * as THREE from 'three';
import type { CoinKind } from '../core/types';
import { COIN_SPEC } from './constants';
import {
  canvasTexture,
  crescentPath,
  emboss,
  heartPath,
  hornPath,
  makeCanvas,
  softStarPath,
  sparklePath,
  starPath,
} from './draw';
import { holoPatch } from './materials';

/**
 * コインの見た目。1種類につき 1 ジオメトリ + 1 マテリアル（InstancedMesh 1 ドローコール）。
 * テクスチャはアトラス：上 256x256 が面（刻印）、下 256x64 がフチ（ギザギザ）。
 */
const TEX_W = 256;
const FACE = 256;
const RIM_H = 64;
const TEX_H = FACE + RIM_H;
const RIM_V = RIM_H / TEX_H; // UV の v で 0..RIM_V がフチ

interface Palette {
  /** 面のグラデーション（中心→外） */
  inner: string;
  outer: string;
  /** フチ */
  rim: string;
  rimDark: string;
  /** 刻印 */
  mark: string;
  markLight: string;
  markDark: string;
}

const PALETTES: Record<CoinKind, Palette> = {
  // ゆめコイン：シャンパンゴールド〜ローズゴールド
  dream: {
    inner: '#fffaf0', outer: '#f5cdb0', rim: '#fadcc0', rimDark: '#c08670',
    mark: '#ffe9c4', markLight: '#fffaf0', markDark: '#b06f66',
  },
  // ほし：レモンゴールド
  star: {
    inner: '#fffbd6', outer: '#ffdf4a', rim: '#ffe985', rimDark: '#c29a1c',
    mark: '#fff6a6', markLight: '#ffffff', markDark: '#b88f12',
  },
  // つき：ラベンダーシルバー
  moon: {
    inner: '#f6f3ff', outer: '#ad9ff0', rim: '#dcd5ff', rimDark: '#7c6cc4',
    mark: '#fff6c7', markLight: '#ffffff', markDark: '#6e5fb8',
  },
  // ハート：ストロベリーピンク
  heart: {
    inner: '#ffe1ee', outer: '#ff6fa6', rim: '#ff9cc4', rimDark: '#c23f79',
    mark: '#ff7fb4', markLight: '#ffe1ee', markDark: '#b8326c',
  },
  // ユニコーン：白パールの虹色
  unicorn: {
    inner: '#ffffff', outer: '#eef0ff', rim: '#ffffff', rimDark: '#b9bde6',
    mark: '#fff0fa', markLight: '#ffffff', markDark: '#a99ad8',
  },
  // にじ：ホログラム
  rainbow: {
    inner: '#ffffff', outer: '#ffffff', rim: '#ffffff', rimDark: '#c8b8f0',
    mark: '#ffffff', markLight: '#ffffff', markDark: '#9f88e6',
  },
};

function drawRim(ctx: CanvasRenderingContext2D, p: Palette, kind: CoinKind): void {
  const y0 = FACE;
  if (kind === 'rainbow') {
    const g = ctx.createLinearGradient(0, 0, TEX_W, 0);
    const hues = [340, 30, 55, 140, 195, 265, 340];
    hues.forEach((h, i) => g.addColorStop(i / (hues.length - 1), `hsl(${h},90%,78%)`));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = p.rim;
  }
  ctx.fillRect(0, y0, TEX_W, RIM_H);
  // ギザギザ（縦の溝）
  const n = 48;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * TEX_W;
    ctx.fillStyle = p.rimDark;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x, y0 + 6, TEX_W / n / 2.2, RIM_H - 12);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + TEX_W / n / 2, y0 + 6, 1.2, RIM_H - 12);
  }
  ctx.globalAlpha = 1;
  // 上下の縁取り
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillRect(0, y0, TEX_W, 4);
  ctx.fillRect(0, y0 + RIM_H - 4, TEX_W, 4);
}

function drawFaceBase(ctx: CanvasRenderingContext2D, p: Palette, kind: CoinKind): void {
  const c = FACE / 2;
  ctx.clearRect(0, 0, TEX_W, FACE);
  if (kind === 'rainbow') {
    // 虹色のぐるぐるグラデ
    const conic = (ctx as any).createConicGradient
      ? (ctx as any).createConicGradient(0, c, c)
      : null;
    if (conic) {
      const hues = [0, 40, 60, 130, 190, 260, 320, 360];
      hues.forEach((h, i) => conic.addColorStop(i / (hues.length - 1), `hsl(${h},95%,80%)`));
      ctx.fillStyle = conic;
    } else {
      const g = ctx.createLinearGradient(0, 0, FACE, FACE);
      ['#ffb3d1', '#ffe6a3', '#c4f7c9', '#b3e1ff', '#d8b8ff'].forEach((col, i) => g.addColorStop(i / 4, col));
      ctx.fillStyle = g;
    }
    ctx.fillRect(0, 0, TEX_W, FACE);
    const g2 = ctx.createRadialGradient(c, c, 0, c, c, c);
    g2.addColorStop(0, 'rgba(255,255,255,0.85)');
    g2.addColorStop(0.55, 'rgba(255,255,255,0.15)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, TEX_W, FACE);
  } else {
    const g = ctx.createRadialGradient(c * 0.8, c * 0.75, 4, c, c, c);
    g.addColorStop(0, p.inner);
    g.addColorStop(1, p.outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TEX_W, FACE);
    if (kind === 'unicorn') {
      // パール：虹色の薄いシーン
      const conic = (ctx as any).createConicGradient ? (ctx as any).createConicGradient(1.2, c, c) : null;
      if (conic) {
        ['#ffd6ec', '#d9f1ff', '#e9ffe1', '#fff3cf', '#ead9ff', '#ffd6ec'].forEach((col, i) => conic.addColorStop(i / 5, col));
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = conic;
        ctx.fillRect(0, 0, TEX_W, FACE);
        ctx.globalAlpha = 1;
      }
    }
  }
  // 外周の盛り上がったフチ
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(c, c, c - 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = p.markDark;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(c, c, c - 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // 粒々の飾りリング
  const dots = 28;
  for (let i = 0; i < dots; i++) {
    const a = (i / dots) * Math.PI * 2;
    const x = c + Math.cos(a) * (c - 27);
    const y = c + Math.sin(a) * (c - 27);
    ctx.fillStyle = p.markDark;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(x + 1, y + 1.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.markLight;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMark(ctx: CanvasRenderingContext2D, p: Palette, kind: CoinKind): void {
  const c = FACE / 2;
  switch (kind) {
    case 'dream': {
      const g = ctx.createLinearGradient(c, c - 60, c, c + 60);
      g.addColorStop(0, '#fff6df');
      g.addColorStop(1, '#efae95');
      emboss(ctx, () => softStarPath(ctx, c, c + 4, 70, 32), g, p.markLight, p.markDark, 4);
      // 小さな星を左右に
      emboss(ctx, () => softStarPath(ctx, c + 62, c - 48, 15, 7), '#fff3d6', '#fff', p.markDark, 2);
      emboss(ctx, () => softStarPath(ctx, c - 60, c + 52, 11, 5), '#ffd6c8', '#fff', p.markDark, 2);
      break;
    }
    case 'star': {
      const g = ctx.createLinearGradient(c, c - 70, c, c + 70);
      g.addColorStop(0, '#fffde0');
      g.addColorStop(1, '#ffdf4d');
      emboss(ctx, () => starPath(ctx, c, c + 6, 80, 34), g, p.markLight, p.markDark, 4);
      // キラキラ
      ctx.fillStyle = '#ffffff';
      sparklePath(ctx, c + 58, c - 58, 20);
      ctx.fill();
      sparklePath(ctx, c - 64, c - 34, 12);
      ctx.fill();
      sparklePath(ctx, c + 50, c + 64, 10);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(c - 18, c - 14, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'moon': {
      const g = ctx.createLinearGradient(c - 60, c - 60, c + 60, c + 60);
      g.addColorStop(0, '#fffbe0');
      g.addColorStop(1, '#ffe7a6');
      emboss(ctx, () => crescentPath(ctx, c - 8, c, 72, 0.45, -0.35), g, p.markLight, p.markDark, 4);
      emboss(ctx, () => softStarPath(ctx, c + 52, c - 30, 16, 7), '#fff8d8', '#fff', p.markDark, 2);
      emboss(ctx, () => softStarPath(ctx, c + 40, c + 40, 10, 4.5), '#fff8d8', '#fff', p.markDark, 2);
      break;
    }
    case 'heart': {
      const g = ctx.createLinearGradient(c, c - 60, c, c + 70);
      g.addColorStop(0, '#ffb9d6');
      g.addColorStop(1, '#ff6fa8');
      emboss(ctx, () => heartPath(ctx, c, c + 4, 78), g, p.markLight, p.markDark, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(c - 30, c - 22, 14, 9, -0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'unicorn': {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(0.35);
      ctx.translate(-c, -c);
      const g = ctx.createLinearGradient(c, c - 80, c, c + 70);
      g.addColorStop(0, '#fff3c2');
      g.addColorStop(0.5, '#ffd6ec');
      g.addColorStop(1, '#d6c4ff');
      emboss(ctx, () => hornPath(ctx, c, c + 6, 82), g, '#ffffff', p.markDark, 4);
      // ねじれ線
      ctx.strokeStyle = 'rgba(190,160,230,0.75)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const y = c - 40 + i * 22;
        const w = 8 + i * 5;
        ctx.beginPath();
        ctx.moveTo(c - w, y + 6);
        ctx.quadraticCurveTo(c, y - 4, c + w, y - 8);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      sparklePath(ctx, c + 62, c - 50, 16);
      ctx.fill();
      sparklePath(ctx, c - 58, c + 46, 11);
      ctx.fill();
      break;
    }
    case 'rainbow': {
      emboss(ctx, () => softStarPath(ctx, c, c + 4, 64, 30), 'rgba(255,255,255,0.95)', '#ffffff', 'rgba(150,110,230,0.6)', 4);
      ctx.fillStyle = '#ffffff';
      sparklePath(ctx, c + 60, c - 54, 18);
      ctx.fill();
      sparklePath(ctx, c - 56, c + 50, 13);
      ctx.fill();
      sparklePath(ctx, c - 60, c - 44, 9);
      ctx.fill();
      break;
    }
  }
}

function buildTexture(kind: CoinKind): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(TEX_W, TEX_H);
  const p = PALETTES[kind];
  drawFaceBase(ctx, p, kind);
  drawMark(ctx, p, kind);
  drawRim(ctx, p, kind);
  const t = canvasTexture(c);
  t.generateMipmaps = true;
  return t;
}

/** 刻印の陰影用ハイトマップ（白＝高い）。面の外周リング・粒・刻印、フチの溝 */
function buildBump(kind: CoinKind): THREE.CanvasTexture {
  const [cv, ctx] = makeCanvas(TEX_W, TEX_H);
  const c = FACE / 2;
  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  ctx.filter = 'blur(2px)';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(c, c, c - 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d8d8d8';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * (c - 27), c + Math.sin(a) * (c - 27), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  markPath(ctx, kind);
  ctx.fill();
  ctx.filter = 'none';
  // フチの溝（ギザギザ）
  const n = 48;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * TEX_W;
    ctx.fillStyle = '#202020';
    ctx.fillRect(x, FACE + 6, TEX_W / n / 2.2, RIM_H - 12);
  }
  const t = canvasTexture(cv, false);
  t.generateMipmaps = true;
  return t;
}

/** 刻印のメインの形（ハイトマップ用） */
function markPath(ctx: CanvasRenderingContext2D, kind: CoinKind): void {
  const c = FACE / 2;
  switch (kind) {
    case 'dream':
      softStarPath(ctx, c, c + 4, 70, 32);
      break;
    case 'star':
      starPath(ctx, c, c + 6, 80, 34);
      break;
    case 'moon':
      crescentPath(ctx, c - 8, c, 72, 0.45, -0.35);
      break;
    case 'heart':
      heartPath(ctx, c, c + 4, 78);
      break;
    case 'unicorn':
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(0.35);
      ctx.translate(-c, -c);
      hornPath(ctx, c, c + 6, 82);
      ctx.restore();
      break;
    case 'rainbow':
      softStarPath(ctx, c, c + 4, 64, 30);
      break;
  }
}

/** 円柱ジオメトリの UV をアトラス配置に合わせて付け替える */
export function buildCoinGeometry(r: number, h: number, segments = 28): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, segments, 1, false);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const index = g.getIndex()!;
  const done = new Uint8Array(uv.count);
  g.groups.forEach((grp) => {
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      const vi = index.getX(i);
      if (done[vi]) continue;
      done[vi] = 1;
      const u = uv.getX(vi);
      const v = uv.getY(vi);
      if (grp.materialIndex === 0) {
        uv.setXY(vi, u, v * RIM_V);
      } else {
        // 裏面は左右反転していても可愛いのでそのまま
        uv.setXY(vi, u, RIM_V + v * (1 - RIM_V));
      }
    }
  });
  uv.needsUpdate = true;
  g.clearGroups();
  return g;
}

export interface CoinVisual {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface CoinLook {
  metalness: number;
  roughness: number;
  holo: number;
  emissive?: string;
  emissiveIntensity?: number;
  glint: string;
  /** キラッの頻度（大きいほどよく光る） */
  glintRate: number;
}

const LOOK: Record<CoinKind, CoinLook> = {
  dream: { metalness: 0.62, roughness: 0.24, holo: 0.07, emissive: '#fff1de', emissiveIntensity: 0.1, glint: '#fff4e0', glintRate: 0.35 },
  star: { metalness: 0.7, roughness: 0.26, holo: 0.06, emissive: '#fff2a0', emissiveIntensity: 0.22, glint: '#fffbd0', glintRate: 0.9 },
  moon: { metalness: 0.85, roughness: 0.2, holo: 0.1, emissive: '#d9ccff', emissiveIntensity: 0.12, glint: '#ffffff', glintRate: 0.9 },
  heart: { metalness: 0.6, roughness: 0.28, holo: 0.06, emissive: '#ff9cc8', emissiveIntensity: 0.14, glint: '#ffe6f2', glintRate: 0.9 },
  unicorn: { metalness: 0.35, roughness: 0.18, holo: 0.42, emissive: '#ffffff', emissiveIntensity: 0.14, glint: '#ffffff', glintRate: 1.2 },
  rainbow: { metalness: 0.45, roughness: 0.2, holo: 0.55, emissive: '#ffffff', emissiveIntensity: 0.55, glint: '#ffffff', glintRate: 1.5 },
};

/** キラッ（面の左上に十字の光がときどき走る）。インスタンスごとに位相をずらす */
const GLINT_VERTEX_DECL = 'varying float vGlintSeed;';
const GLINT_VERTEX = `
  #ifdef USE_INSTANCING
    vGlintSeed = float(gl_InstanceID);
  #else
    vGlintSeed = 0.0;
  #endif
`;
const GLINT_DECL = `
varying float vGlintSeed;
uniform vec3 uGlintColor;
uniform float uGlintRate;
`;
const GLINT_FRAGMENT = `
  #ifdef USE_MAP
  {
    float seed = vGlintSeed;
    float ph = uTime * (0.25 + fract(seed * 0.618) * 0.25) * (uGlintRate + uFever * 1.5) + seed * 2.399;
    float flash = pow(max(0.0, sin(ph)), 80.0);
    if (flash > 0.001 && vMapUv.y > ${RIM_V.toFixed(4)}) {
      vec2 fuv = vec2(vMapUv.x, (vMapUv.y - ${RIM_V.toFixed(4)}) / ${(1 - RIM_V).toFixed(4)});
      vec2 q = fuv - vec2(0.33, 0.68);
      float crs = exp(-abs(q.x) * 70.0) * exp(-abs(q.y) * 7.0) + exp(-abs(q.y) * 70.0) * exp(-abs(q.x) * 7.0);
      float core = exp(-dot(q, q) * 700.0);
      totalEmissiveRadiance += uGlintColor * (crs * 1.4 + core * 1.6 + 0.12) * flash;
    }
  }
  #endif
`;

export function buildCoinVisuals(): Record<CoinKind, CoinVisual> {
  const out = {} as Record<CoinKind, CoinVisual>;
  (Object.keys(COIN_SPEC) as CoinKind[]).forEach((kind) => {
    const spec = COIN_SPEC[kind];
    const look = LOOK[kind];
    const map = buildTexture(kind);
    const mat = new THREE.MeshStandardMaterial({
      map,
      bumpMap: buildBump(kind),
      bumpScale: 2.2,
      metalness: look.metalness,
      roughness: look.roughness,
      envMapIntensity: 1.15,
    });
    if (look.emissive) {
      mat.emissive = new THREE.Color(look.emissive);
      mat.emissiveMap = map;
      mat.emissiveIntensity = look.emissiveIntensity ?? 0.1;
    }
    holoPatch(mat, {
      holo: look.holo,
      extraVertexDecl: GLINT_VERTEX_DECL,
      extraVertex: GLINT_VERTEX,
      extraDecl: GLINT_DECL,
      extraFragment: GLINT_FRAGMENT,
      extraUniforms: { uGlintColor: { value: new THREE.Color(look.glint) }, uGlintRate: { value: look.glintRate } },
    });
    out[kind] = { geometry: buildCoinGeometry(spec.r, spec.h, kind === 'unicorn' ? 36 : 28), material: mat };
  });
  return out;
}

/** キラキラ演出用の色（種類ごと） */
export const COIN_SPARKLE_COLOR: Record<CoinKind, number> = {
  dream: 0xfff0c0,
  star: 0xfff27a,
  moon: 0xd8c6ff,
  heart: 0xff9cc8,
  unicorn: 0xffffff,
  rainbow: 0xffffff,
};
