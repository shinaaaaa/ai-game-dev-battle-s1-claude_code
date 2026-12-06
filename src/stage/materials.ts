import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 描画系の共通部品。
 * - fxUniforms: 全シェーダーで共有する時間・フィーバー量（Machine.update で毎フレーム更新）
 * - holoPatch: MeshStandard/Physical に「ホログラムの虹色反射」「ラメのきらめき」を足す軽量パッチ
 * - mergeStatic: 同じマテリアルの静的メッシュを1つにまとめてドローコールを減らす
 */

/** ゆめかわパレット（夜色の土台＋パステルネオン） */
export const PAL = {
  night0: '#0f0c2e',
  night1: '#1c1750',
  night2: '#2b2368',
  night3: '#3d3184',
  mint: '#a8f0dc',
  lemon: '#fff3a8',
  sky: '#b8dcff',
  pink: '#ffb7d5',
  lavender: '#c9b6ff',
  champagne: '#f7dcb4',
  rose: '#f4b6a6',
} as const;

export const NEON = [PAL.pink, PAL.mint, PAL.lemon, PAL.sky, PAL.lavender];

export const fxUniforms = {
  uTime: { value: 0 },
  uFever: { value: 0 },
  /** 0 のときホロ・ラメの計算を省く（low 画質） */
  uFxOn: { value: 1 },
};

/** 画質（0..3）。low(0) ではきらめき・粒子を大きく削る */
export const fxQuality = { tier: 2 };

export function updateFx(time: number, fever: number): void {
  fxUniforms.uTime.value = time;
  fxUniforms.uFever.value = fever;
}

export interface HoloOptions {
  /** 虹色反射の強さ（0で無効） */
  holo?: number;
  /** ラメの強さ（0で無効） */
  glitter?: number;
  /** ラメの細かさ（1ワールド単位あたりのセル数） */
  glitterScale?: number;
  /** フィーバー時に表面をオーロラが流れる強さ */
  aurora?: number;
  /** 追加のフラグメントコード（totalEmissiveRadiance に足す等） */
  extraFragment?: string;
  /** 追加の頂点コード（project_vertex の後） */
  extraVertex?: string;
  /** 追加の uniform 宣言（フラグメント） */
  extraUniforms?: Record<string, THREE.IUniform>;
  extraDecl?: string;
  extraVertexDecl?: string;
}

const HOLO_COMMON = /* glsl */ `
uniform float uTime;
uniform float uFever;
uniform float uHolo;
uniform float uGlitter;
uniform float uGlitterScale;
uniform float uAurora;
uniform float uFxOn;
varying vec3 vHoloPos;
float holoHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
vec3 holoRainbow(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}
`;

/**
 * MeshStandardMaterial / MeshPhysicalMaterial にホロ・ラメを足す。
 * 計算はフラグメントで数十命令程度（テクスチャ参照なし）。
 */
export function holoPatch<T extends THREE.MeshStandardMaterial>(mat: T, o: HoloOptions = {}): T {
  const uniforms = {
    uHolo: { value: o.holo ?? 0 },
    uGlitter: { value: o.glitter ?? 0 },
    uGlitterScale: { value: o.glitterScale ?? 7 },
    uAurora: { value: o.aurora ?? 0 },
    ...(o.extraUniforms ?? {}),
  };
  mat.userData.holo = uniforms;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = fxUniforms.uTime;
    shader.uniforms.uFever = fxUniforms.uFever;
    shader.uniforms.uFxOn = fxUniforms.uFxOn;
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vHoloPos;\n${o.extraVertexDecl ?? ''}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 hp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            hp = instanceMatrix * hp;
          #endif
          vHoloPos = (modelMatrix * hp).xyz;
        }
        ${o.extraVertex ?? ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HOLO_COMMON}\n${o.extraDecl ?? ''}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 hv = normalize(vViewPosition);
          float fres = 1.0 - abs(dot(normal, hv));
          if (uHolo * uFxOn > 0.0) {
            float ht = fres * 1.3 + dot(vHoloPos, vec3(0.16, 0.05, 0.11)) + uTime * 0.04;
            vec3 hc = mix(holoRainbow(ht), vec3(1.0), 0.35);
            totalEmissiveRadiance += hc * uHolo * (0.3 + 0.7 * fres * fres);
          }
          if (uGlitter * uFxOn > 0.0) {
            vec3 gp = vHoloPos * uGlitterScale;
            vec3 cell = floor(gp);
            float h = holoHash(cell);
            if (h > 0.55) {
              vec3 off = vec3(holoHash(cell + 3.1), holoHash(cell + 7.7), holoHash(cell + 1.9)) * 0.6 + 0.2;
              float d = length(fract(gp) - off);
              float tw = pow(max(0.0, sin(uTime * (1.2 + h * 2.5) + h * 61.0)), 10.0);
              float dotm = smoothstep(0.22, 0.0, d);
              vec3 gc = mix(holoRainbow(h * 3.0 + uTime * 0.05), vec3(1.0), 0.45);
              totalEmissiveRadiance += gc * dotm * tw * uGlitter;
            }
          }
          if (uAurora > 0.0 && uFever > 0.01) {
            float a = sin(vHoloPos.x * 0.9 + vHoloPos.z * 0.45 - uTime * 2.2) * 0.5 + 0.5;
            a = pow(a, 3.0);
            totalEmissiveRadiance += holoRainbow(vHoloPos.z * 0.08 + uTime * 0.25) * a * uAurora * uFever;
          }
          ${o.extraFragment ?? ''}
        }`,
      );
  };
  // パッチ内容ごとにプログラムを分ける（同じ設定なら共有される）
  const key = JSON.stringify([o.holo ? 1 : 0, o.glitter ? 1 : 0, o.aurora ? 1 : 0, o.extraFragment ?? '', o.extraVertex ?? '']);
  mat.customProgramCacheKey = () => key;
  return mat;
}

/**
 * group 直下（再帰）の静的メッシュを、マテリアルごとに1つのメッシュへまとめる。
 * 配列マテリアルや InstancedMesh、userData.keep のものは対象外。
 */
export function mergeStatic(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || m.userData.keep) return;
    let list = byMat.get(m.material);
    if (!list) byMat.set(m.material, (list = []));
    list.push(m);
  });
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    let cast = false;
    let receive = false;
    let order = 0;
    for (const m of meshes) {
      let g = m.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      geos.push(g);
      cast ||= m.castShadow;
      receive ||= m.receiveShadow;
      order = Math.min(order, m.renderOrder);
      m.parent?.remove(m);
    }
    // 属性をそろえる（uv / color が欠けているものには補う）
    const needUv = geos.some((g) => g.getAttribute('uv'));
    const needColor = geos.some((g) => g.getAttribute('color'));
    for (const g of geos) {
      const n = g.getAttribute('position').count;
      if (needUv && !g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      if (needColor && !g.getAttribute('color')) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.renderOrder = order;
    group.add(mesh);
  }
}

/** ジオメトリに一様な頂点カラーを付ける（mergeStatic でまとめる前の色付け用） */
export function paint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, topLighten = 0): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const arr = new Float32Array(n * 3);
  let minY = Infinity;
  let maxY = -Infinity;
  if (topLighten) {
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const tmp = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) {
    tmp.copy(c);
    if (topLighten && maxY > minY) tmp.lerp(white, topLighten * ((pos.getY(i) - minY) / (maxY - minY)));
    arr[i * 3] = tmp.r;
    arr[i * 3 + 1] = tmp.g;
    arr[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** 頂点カラー付きのつやつや（クリアコート）お菓子マテリアル。装飾とアイテムで共有 */
let candyMat: THREE.MeshPhysicalMaterial | null = null;
export function candyMaterial(): THREE.MeshPhysicalMaterial {
  if (!candyMat) {
    candyMat = holoPatch(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.9,
      }),
      { extraFragment: 'totalEmissiveRadiance += vColor.rgb * 0.1;' },
    );
  }
  return candyMat;
}
