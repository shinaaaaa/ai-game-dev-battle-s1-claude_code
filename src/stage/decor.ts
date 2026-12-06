import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONT_Z, HALF_W, WALL_TOP, WALL_Z } from './constants';
import { canvasTexture, makeCanvas, softStarPath } from './draw';
import { candyMaterial, fxUniforms, NEON, paint } from './materials';

/**
 * 盤面まわりの飾り（物理なし・すべて軽量）。
 * - メリーゴーランドの屋根（ストライプのテント＋スカラップの垂れ幕）
 * - 奥の壁の前で上下するユニコーンのシルエット
 * - キャンディ装飾（ペロペロキャンディ・ドーナツ・マカロン・わたあめ雲・屋根の星）
 * - 電飾のハロー（加算ブレンドの光のにじみ＝ブルーム風）
 * - 常にゆっくり舞う星くず
 * - フィーバー時の虹色スポットライト
 */

/* ------------------------------------------------------------------ */
/* メリーゴーランドの屋根                                               */
/* ------------------------------------------------------------------ */

export const CANOPY = {
  x: 0,
  z: WALL_Z - 0.45,
  /** 垂れ幕の下端 */
  y: WALL_TOP + 0.12,
  r: 1.38,
  /** 奥行き方向のつぶし（楕円） */
  squash: 0.62,
  valance: 0.3,
  roofH: 0.95,
  /** 見下ろしのカメラから「テントの横顔」が見えるよう、奥へ倒す角度 */
  tilt: -0.62,
};

/** 屋根のローカル座標 → ワールド座標 */
/** マージ用に非インデックス化（ExtrudeGeometry など元から非インデックスのものは three が警告を出すのでそのまま） */
function flat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g.toNonIndexed() : g;
}

export function canopyMatrix(): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationX(CANOPY.tilt).setPosition(CANOPY.x, CANOPY.y, CANOPY.z);
}

/** 垂れ幕の下端の楕円上の点（a=0..PI が手前側） */
export function canopyEdge(a: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.cos(a) * CANOPY.r, 0.0, Math.sin(a) * CANOPY.r * CANOPY.squash + 0.02).applyMatrix4(canopyMatrix());
}

function canopyTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // 上 70%：屋根のストライプ（v=1 が頂点側）
  const roofH = H * 0.7;
  const n = 16;
  const cols = ['#ffb7d5', '#fff6fb', '#c9b6ff', '#fff6fb', '#a8f0dc', '#fff6fb', '#b8dcff', '#fff6fb'];
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.fillRect((i * W) / n, 0, W / n + 1, roofH);
  }
  // 金のすじ
  ctx.fillStyle = 'rgba(255,230,170,0.9)';
  for (let i = 0; i < n; i++) ctx.fillRect((i * W) / n - 1, 0, 2, roofH);
  // ちいさな星
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#ffd36b' : '#ffffff';
    softStarPath(ctx, ((i + 0.5) * W) / n, roofH * 0.62, 7, 3);
    ctx.fill();
  }
  // 下 30%：垂れ幕（スカラップ）
  const vy = roofH;
  const vh = H - roofH;
  const sc = 32;
  for (let i = 0; i < W / sc; i++) {
    const x = i * sc;
    ctx.fillStyle = i % 2 ? '#fff3a8' : '#ffb7d5';
    ctx.beginPath();
    ctx.moveTo(x, vy);
    ctx.lineTo(x + sc, vy);
    ctx.lineTo(x + sc, vy + vh * 0.45);
    ctx.arc(x + sc / 2, vy + vh * 0.45, sc / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x + sc / 2, vy + vh * 0.42, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffe3a3';
  ctx.fillRect(0, vy, W, 5);
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function buildCanopy(): THREE.Mesh {
  const { r, valance, roofH, squash } = CANOPY;
  const roof = new THREE.ConeGeometry(r * 1.06, roofH, 40, 1, true);
  roof.translate(0, valance + roofH / 2, 0);
  remapV(roof, 0.3, 1);
  const val = new THREE.CylinderGeometry(r, r, valance, 40, 1, true);
  val.translate(0, valance / 2, 0);
  remapV(val, 0, 0.3);
  const g = mergeGeometries([flat(roof), flat(val)], false)!;
  g.scale(1, 1, squash);
  g.computeVertexNormals();
  const tex = canopyTexture();
  tex.repeat.set(2, 1);
  const m = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.32,
    roughness: 0.45,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  g.applyMatrix4(canopyMatrix());
  return new THREE.Mesh(g, m);
}

function remapV(g: THREE.BufferGeometry, v0: number, v1: number): void {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
}

/* ------------------------------------------------------------------ */
/* ユニコーンのシルエット                                               */
/* ------------------------------------------------------------------ */

function unicornTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 192;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  // ポール
  ctx.fillRect(W / 2 - 2.5, 0, 5, H);
  // 胴体
  const by = 104;
  ctx.beginPath();
  ctx.ellipse(W / 2 - 2, by, 34, 17, -0.05, 0, Math.PI * 2);
  ctx.fill();
  // 首と頭（右向き）
  ctx.beginPath();
  ctx.moveTo(W / 2 + 18, by - 10);
  ctx.quadraticCurveTo(W / 2 + 30, by - 34, W / 2 + 30, by - 46);
  ctx.lineTo(W / 2 + 46, by - 38);
  ctx.quadraticCurveTo(W / 2 + 54, by - 30, W / 2 + 50, by - 26);
  ctx.lineTo(W / 2 + 34, by - 28);
  ctx.quadraticCurveTo(W / 2 + 34, by - 10, W / 2 + 28, by + 2);
  ctx.closePath();
  ctx.fill();
  // 角
  ctx.beginPath();
  ctx.moveTo(W / 2 + 34, by - 46);
  ctx.lineTo(W / 2 + 52, by - 66);
  ctx.lineTo(W / 2 + 39, by - 43);
  ctx.closePath();
  ctx.fill();
  // たてがみ・しっぽ（くるん）
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W / 2 + 28, by - 46);
  ctx.quadraticCurveTo(W / 2 + 14, by - 40, W / 2 + 16, by - 20);
  ctx.moveTo(W / 2 - 34, by - 6);
  ctx.quadraticCurveTo(W / 2 - 52, by - 4, W / 2 - 48, by + 18);
  ctx.quadraticCurveTo(W / 2 - 44, by + 28, W / 2 - 54, by + 32);
  ctx.stroke();
  // 脚（ギャロップ）
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(W / 2 + 20, by + 10);
  ctx.lineTo(W / 2 + 36, by + 24);
  ctx.lineTo(W / 2 + 32, by + 34);
  ctx.moveTo(W / 2 + 12, by + 12);
  ctx.lineTo(W / 2 + 14, by + 38);
  ctx.moveTo(W / 2 - 22, by + 10);
  ctx.lineTo(W / 2 - 34, by + 30);
  ctx.moveTo(W / 2 - 14, by + 12);
  ctx.lineTo(W / 2 - 18, by + 40);
  ctx.stroke();
  ctx.restore();
  // 鞍（ハート）
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(W / 2 - 4, by - 6, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  return canvasTexture(c);
}

/* ------------------------------------------------------------------ */
/* キャンディ装飾（1メッシュにまとめる）                                */
/* ------------------------------------------------------------------ */

function lollipop(x: number, y: number, z: number, r: number, a: string, b: string): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  // うずまき：細かいリングの頂点に色をのせる
  const disc = new THREE.CylinderGeometry(r, r, r * 0.28, 40, 1, false);
  disc.rotateX(Math.PI / 2);
  const pos = disc.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const ang = Math.atan2(py, px);
    const k = 0.5 + 0.5 * Math.sin(ang * 3);
    tmp.copy(ca).lerp(cb, k);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  disc.setAttribute('color', new THREE.BufferAttribute(col, 3));
  disc.translate(x, y, z);
  out.push(flat(disc));
  // 中心の白いうずまき
  const sw = new THREE.TorusGeometry(r * 0.5, r * 0.09, 6, 24);
  sw.translate(x, y, z + r * 0.15);
  out.push(paint(flat(sw), '#ffffff'));
  const sw2 = new THREE.TorusGeometry(r * 0.78, r * 0.07, 6, 28);
  sw2.translate(x, y, z + r * 0.14);
  out.push(paint(flat(sw2), '#ffffff'));
  // 棒
  const stick = new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8);
  stick.translate(x, y - r - 0.28, z);
  out.push(paint(flat(stick), '#fff8f0'));
  // リボン
  const rib = new THREE.SphereGeometry(0.07, 8, 6);
  rib.scale(1.8, 1, 1);
  rib.translate(x, y - r - 0.02, z + 0.03);
  out.push(paint(flat(rib), '#a8f0dc'));
  return out;
}

function donut(x: number, y: number, z: number, s: number, icing: string): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const dough = new THREE.TorusGeometry(0.3 * s, 0.15 * s, 10, 24);
  dough.rotateX(-Math.PI / 2);
  dough.translate(x, y + 0.13 * s, z);
  out.push(paint(flat(dough), '#f4cf9a', 0.2));
  const ice = new THREE.TorusGeometry(0.3 * s, 0.155 * s, 10, 24, Math.PI * 2);
  ice.scale(1, 1, 0.75);
  ice.rotateX(-Math.PI / 2);
  ice.translate(x, y + 0.17 * s, z);
  out.push(paint(flat(ice), icing, 0.35));
  // スプリンクル
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const rr = (0.3 + (i % 3 - 1) * 0.07) * s;
    const b = new THREE.BoxGeometry(0.08 * s, 0.025 * s, 0.025 * s);
    b.rotateY(a * 2.3);
    b.translate(x + Math.cos(a) * rr, y + 0.29 * s, z + Math.sin(a) * rr);
    out.push(paint(flat(b), NEON[i % 5]));
  }
  return out;
}

function macaron(x: number, y: number, z: number, s: number, color: string): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const dy of [-1, 1]) {
    const shell = new THREE.SphereGeometry(0.32 * s, 18, 10);
    shell.scale(1, 0.42, 1);
    shell.translate(x, y + 0.15 * s + dy * 0.09 * s, z);
    out.push(paint(flat(shell), color, 0.3));
  }
  const fill = new THREE.CylinderGeometry(0.29 * s, 0.29 * s, 0.07 * s, 18);
  fill.translate(x, y + 0.15 * s, z);
  out.push(paint(flat(fill), '#fff7ee'));
  return out;
}

function cloud(x: number, y: number, z: number, s: number, color: string): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const puffs = [
    [0, 0, 0, 0.42], [0.42, -0.06, 0.05, 0.32], [-0.4, -0.08, 0.02, 0.3], [0.15, 0.22, -0.05, 0.3], [-0.2, 0.16, 0.08, 0.26],
  ];
  for (const [px, py, pz, pr] of puffs) {
    const g = new THREE.IcosahedronGeometry(pr * s, 2);
    g.translate(x + px * s, y + py * s, z + pz * s);
    out.push(paint(flat(g), color, 0.45));
  }
  return out;
}

function starGeo(ro: number, ri: number, depth: number): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? ro : ri;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.5, bevelSize: depth * 0.4, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/* ------------------------------------------------------------------ */
/* 加算合成の光の点（ハロー・星くず）                                   */
/* ------------------------------------------------------------------ */

const POINT_VS = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aPhase;
  uniform float uTime;
  uniform float uHalfH;
  uniform float uDrift;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec3 p = position;
    if (uDrift > 0.0) {
      // ゆっくり舞い上がって、上でまた下から
      float t = uTime * (0.05 + fract(aPhase * 7.13) * 0.06) + aPhase;
      p.y = mix(-0.2, 5.0, fract(t));
      p.x += sin(uTime * 0.4 + aPhase * 6.0) * 0.35;
      p.z += cos(uTime * 0.33 + aPhase * 4.0) * 0.25;
      vTw = (0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * (1.5 + aPhase) + aPhase * 30.0), 3.0)) * smoothstep(0.0, 0.12, fract(t)) * smoothstep(1.0, 0.75, fract(t));
    } else {
      vTw = 1.0;
    }
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * projectionMatrix[1][1] * uHalfH / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const HALO_FS = /* glsl */ `
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    float a = exp(-d * 4.0) * 0.9 + exp(-d * 18.0) * 0.6;
    gl_FragColor = vec4(vColor * a * vTw, 1.0);
  }
`;

const DUST_FS = /* glsl */ `
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    vec2 aq = abs(q);
    float star = max(smoothstep(0.12, 0.0, aq.x) * smoothstep(1.0, 0.0, aq.y), smoothstep(0.12, 0.0, aq.y) * smoothstep(1.0, 0.0, aq.x));
    float core = exp(-dot(q, q) * 10.0);
    gl_FragColor = vec4(vColor * (star * 0.8 + core) * vTw, 1.0);
  }
`;

export class GlowPoints {
  readonly points: THREE.Points;
  readonly color: Float32Array;
  readonly size: Float32Array;
  private halfH = { value: 400 };
  private v2 = new THREE.Vector2();

  constructor(positions: Float32Array, size: number, dust = false) {
    const n = positions.length / 3;
    this.color = new Float32Array(n * 3);
    this.size = new Float32Array(n).fill(size);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i++) phase[i] = Math.random() * 10;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: fxUniforms.uTime, uHalfH: this.halfH, uDrift: { value: dust ? 1 : 0 } },
      vertexShader: POINT_VS,
      fragmentShader: dust ? DUST_FS : HALO_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.userData.noOcclude = true;
    this.points.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(this.v2);
      this.halfH.value = this.v2.y / 2;
    };
  }

  markColorsDirty(): void {
    (this.points.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
  }

  setCount(n: number): void {
    this.points.geometry.setDrawRange(0, n);
  }
}

/* ------------------------------------------------------------------ */
/* フィーバーの虹色スポットライト（屋根から盤面へ振れる光の帯）          */
/* ------------------------------------------------------------------ */

function buildBeams(): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  const N = 4;
  for (let i = 0; i < N; i++) {
    const g = new THREE.PlaneGeometry(1, 1, 1, 8);
    g.translate(0, -0.5, 0);
    const idx = new Float32Array(g.getAttribute('position').count).fill(i);
    g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 1));
    geos.push(g);
  }
  const geo = mergeGeometries(geos, false)!;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: fxUniforms.uTime, uFever: fxUniforms.uFever },
    vertexShader: /* glsl */ `
      attribute float aIdx;
      uniform float uTime;
      varying vec2 vUv;
      varying float vIdx;
      void main() {
        vUv = uv;
        vIdx = aIdx;
        // 上端を支点に、下へ行くほど広がる帯。左右に振れる
        float len = 8.5;
        float w = mix(0.25, 2.4, 1.0 - uv.y);
        float ang = sin(uTime * (0.7 + aIdx * 0.13) + aIdx * 1.7) * 0.55 + (aIdx - 1.5) * 0.22;
        vec3 p = vec3(position.x * w, position.y * len, 0.0);
        float c = cos(ang), s = sin(ang);
        p = vec3(c * p.x - s * p.y, s * p.x + c * p.y, 0.0);
        // 奥の屋根から手前の盤面へ倒す
        float tilt = 0.95;
        p = vec3(p.x, p.y * cos(tilt), -p.y * sin(tilt));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFever;
      varying vec2 vUv;
      varying float vIdx;
      void main() {
        vec3 col = 0.5 + 0.5 * cos(6.28318 * (vIdx * 0.25 + uTime * 0.15 + vec3(0.0, 0.33, 0.67)));
        col = mix(col, vec3(1.0), 0.25);
        float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float a = pow(edge, 1.6) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * 0.34 * uFever;
        gl_FragColor = vec4(col * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(canopyEdge(Math.PI / 2)).add(new THREE.Vector3(0, 0.05, 0));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  mesh.userData.noOcclude = true;
  return mesh;
}

/* ------------------------------------------------------------------ */

export class Decor {
  readonly group = new THREE.Group();
  /** 電飾のハロー（Machine が電飾の色を書き込む） */
  halos!: GlowPoints;
  private horses: THREE.InstancedMesh;
  private horseBase: THREE.Vector3[] = [];
  private dust: GlowPoints;
  private dustMax: number;
  private beams: THREE.Mesh;
  private m4 = new THREE.Matrix4();
  private hc = new THREE.Color();
  private horseCol: THREE.Color[] = [];

  constructor() {
    const g = this.group;
    g.add(buildCanopy());

    // ユニコーン（奥の壁の前、看板の左右で上下に揺れる）
    const tex = unicornTexture();
    const hm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    const hg = new THREE.PlaneGeometry(0.56, 0.84);
    this.horses = new THREE.InstancedMesh(hg, hm, 4);
    const xs = [-2.42, -1.92, 1.92, 2.42];
    xs.forEach((x, i) => {
      this.horseBase.push(new THREE.Vector3(x, 1.12, WALL_Z + 0.04));
      this.horseCol.push(new THREE.Color(NEON[(i * 2 + 1) % 5]));
      this.horses.setColorAt(i, this.horseCol[i]);
    });
    this.horses.frustumCulled = false;
    this.horses.renderOrder = 2;
    g.add(this.horses);

    // キャンディ装飾
    const parts: THREE.BufferGeometry[] = [];
    const pillarX = HALF_W + 0.5;
    const pillarTop = WALL_TOP + 0.4;
    parts.push(...lollipop(-pillarX, pillarTop + 0.75, WALL_Z - 0.25, 0.34, '#ffb7d5', '#c9b6ff'));
    parts.push(...lollipop(pillarX, pillarTop + 0.75, WALL_Z - 0.25, 0.34, '#a8f0dc', '#b8dcff'));
    parts.push(...cloud(-2.2, WALL_TOP + 0.25, WALL_Z - 0.55, 0.62, '#ffd1e6'));
    parts.push(...cloud(2.25, WALL_TOP + 0.22, WALL_Z - 0.55, 0.58, '#dcd0ff'));
    parts.push(...cloud(-3.6, WALL_TOP - 0.1, WALL_Z - 0.2, 0.7, '#cfe6ff'));
    parts.push(...cloud(3.6, WALL_TOP - 0.1, WALL_Z - 0.2, 0.7, '#ffd6ea'));
    // 屋根のてっぺん：金のポールと星
    const pole = new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8);
    pole.translate(0, CANOPY.valance + CANOPY.roofH + 0.1, 0);
    pole.applyMatrix4(canopyMatrix());
    parts.push(paint(flat(pole), '#ffe3a3'));
    const star = starGeo(0.24, 0.11, 0.06);
    star.translate(0, CANOPY.valance + CANOPY.roofH + 0.42, 0);
    star.applyMatrix4(canopyMatrix());
    parts.push(paint(flat(star), '#fff3a8', 0.3));
    // カウンターの角のおかし
    const cTop = -0.2;
    const cz = FRONT_Z + 0.95;
    parts.push(...donut(-2.55, cTop, cz, 1.0, '#ffb7d5'));
    parts.push(...donut(-3.2, cTop, cz + 0.2, 0.85, '#c9b6ff'));
    parts.push(...macaron(2.55, cTop, cz, 0.95, '#a8f0dc'));
    parts.push(...macaron(2.55, cTop + 0.28, cz, 0.85, '#ffb7d5'));
    parts.push(...macaron(2.55, cTop + 0.52, cz, 0.75, '#fff3a8'));
    parts.push(...macaron(3.2, cTop, cz + 0.2, 0.85, '#c9b6ff'));
    for (const p of parts) for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'color'].includes(k)) p.deleteAttribute(k);
    const candy = new THREE.Mesh(mergeGeometries(parts, false)!, candyMaterial());
    parts.forEach((p) => p.dispose());
    // 飾りなので、うしろの考察用小物のタップは通す
    candy.userData.noOcclude = true;
    g.add(candy);

    // 星くず（常にゆっくり舞う）
    this.dustMax = 150;
    const dp = new Float32Array(this.dustMax * 3);
    for (let i = 0; i < this.dustMax; i++) {
      dp[i * 3] = (Math.random() * 2 - 1) * (HALF_W + 1.2);
      dp[i * 3 + 1] = 0;
      dp[i * 3 + 2] = WALL_Z - 1 + Math.random() * (FRONT_Z - WALL_Z + 1.5);
    }
    this.dust = new GlowPoints(dp, 0.16, true);
    for (let i = 0; i < this.dustMax; i++) {
      this.hc.set(NEON[i % 5]);
      this.dust.color.set([this.hc.r * 0.9, this.hc.g * 0.9, this.hc.b * 0.9], i * 3);
      this.dust.size[i] = 0.08 + Math.random() * 0.14;
    }
    this.dust.markColorsDirty();
    g.add(this.dust.points);

    this.beams = buildBeams();
    g.add(this.beams);
  }

  /** 電飾の位置からハローを作る（Machine から1回だけ呼ぶ） */
  initHalos(positions: THREE.Vector3[], size: number): GlowPoints {
    const arr = new Float32Array(positions.length * 3);
    positions.forEach((p, i) => arr.set([p.x, p.y, p.z], i * 3));
    this.halos = new GlowPoints(arr, size);
    this.group.add(this.halos.points);
    return this.halos;
  }

  setQuality(tier: number): void {
    const frac = [0.25, 0.55, 1, 1][tier] ?? 1;
    this.dust.setCount(Math.floor(this.dustMax * frac));
    if (this.halos) this.halos.points.visible = tier > 0;
  }

  update(time: number, fever: number): void {
    // ユニコーン：交互に上下（メリーゴーランド）
    for (let i = 0; i < this.horseBase.length; i++) {
      const b = this.horseBase[i];
      const y = b.y + Math.sin(time * (2 + fever * 2) + i * Math.PI * 0.5) * 0.09;
      const flip = b.x < 0 ? 1 : -1; // 看板の方を向く
      this.m4.makeScale(flip, 1, 1).setPosition(b.x, y, b.z);
      this.horses.setMatrixAt(i, this.m4);
      if (fever > 0.01) {
        this.hc.setHSL((time * 0.3 + i * 0.25) % 1, 0.9, 0.82);
        this.hc.lerp(this.horseCol[i], 1 - fever);
        this.horses.setColorAt(i, this.hc);
      }
    }
    this.horses.instanceMatrix.needsUpdate = true;
    if (this.horses.instanceColor) this.horses.instanceColor.needsUpdate = true;
    this.beams.visible = fever > 0.01;
  }
}
