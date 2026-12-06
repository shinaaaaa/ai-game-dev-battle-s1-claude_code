import * as THREE from 'three';
import type { CollectibleDef } from '../data/schema';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { candyMaterial, holoPatch } from './materials';

/**
 * コレクションアイテムのローポリ3Dモデル。
 * shape ごとにプリミティブを組み合わせ、原点を中心に揃えて返す。
 * 物理コライダーは頂点群の凸包を使う（Stage 側）。
 * 組み立てたパーツは最後に頂点カラー付きの1メッシュへまとめる（1アイテム＝1ドローコール）。
 * 見た目はクリアコートのつや＋上が明るいパステルのグラデーション。
 */
export type ItemShape = CollectibleDef['shape'] | 'gift';

const matCache = new Map<string, THREE.MeshStandardMaterial>();

function mat(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  const key = c.getHexString() + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.05, ...opts });
    matCache.set(key, m);
  }
  return m;
}

function pastel(color: string, l = 0.12): THREE.Color {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s), Math.min(0.95, hsl.l + l));
}

function shade(color: string, dl: number): THREE.Color {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + dl)));
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

function starShape(ro: number, ri: number, n = 5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function heartShape(s: number): THREE.Shape {
  const h = new THREE.Shape();
  h.moveTo(0, -s * 0.9);
  h.bezierCurveTo(-s * 1.25, -s * 0.05, -s * 0.95, s * 0.95, 0, s * 0.35);
  h.bezierCurveTo(s * 0.95, s * 0.95, s * 1.25, -s * 0.05, 0, -s * 0.9);
  return h;
}

function crescentShape(r: number): THREE.Shape {
  const s = new THREE.Shape();
  const off = r * 0.45;
  const r2 = r * 0.85;
  // 外円と内円(右にずらす)の交点
  const a = (r * r - r2 * r2 + off * off) / (2 * off);
  const hh = Math.sqrt(r * r - a * a);
  const t1 = Math.atan2(hh, a);
  const t2 = Math.atan2(-hh, a);
  const u1 = Math.atan2(hh, a - off);
  const u2 = Math.atan2(-hh, a - off);
  s.absarc(0, 0, r, t1, t2 + Math.PI * 2, false);
  s.absarc(off, 0, r2, u2, u1, true);
  return s;
}

function extrude(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -depth / 2);
  g.rotateX(-Math.PI / 2); // 寝かせる
  g.computeVertexNormals();
  return g;
}

function buildShape(shape: ItemShape, color: string): THREE.Group {
  const g = new THREE.Group();
  const main = mat(pastel(color, 0.04));
  const cream = mat('#fff7ee', { roughness: 0.7 });
  switch (shape) {
    case 'macaron': {
      const shell = new THREE.SphereGeometry(0.42, 22, 12);
      shell.scale(1, 0.4, 1);
      g.add(mesh(shell, main, 0, 0.13, 0));
      g.add(mesh(shell, main, 0, -0.13, 0));
      const filling = new THREE.CylinderGeometry(0.39, 0.39, 0.1, 22);
      g.add(mesh(filling, cream));
      // ピエ（フリル）
      const foot = new THREE.TorusGeometry(0.4, 0.035, 6, 22);
      foot.rotateX(Math.PI / 2);
      const footM = mat(shade(color, 0.08), { roughness: 0.8 });
      g.add(mesh(foot, footM, 0, 0.06, 0));
      g.add(mesh(foot, footM, 0, -0.06, 0));
      break;
    }
    case 'cupcake': {
      const cup = new THREE.CylinderGeometry(0.36, 0.27, 0.38, 12, 1);
      const cupM = mat(pastel(color, 0.12), { flatShading: true, roughness: 0.6 });
      g.add(mesh(cup, cupM, 0, -0.18, 0));
      const frost = mat('#fff3fa', { roughness: 0.45 });
      const f1 = new THREE.SphereGeometry(0.4, 16, 10);
      f1.scale(1, 0.45, 1);
      g.add(mesh(f1, frost, 0, 0.04, 0));
      const f2 = new THREE.SphereGeometry(0.29, 14, 8);
      f2.scale(1, 0.55, 1);
      g.add(mesh(f2, mat(pastel(color, 0.2)), 0, 0.17, 0));
      const tip = new THREE.ConeGeometry(0.15, 0.2, 12);
      g.add(mesh(tip, frost, 0, 0.32, 0));
      g.add(mesh(new THREE.SphereGeometry(0.08, 12, 8), mat('#ff5f8f', { roughness: 0.25 }), 0.03, 0.44, 0));
      // スプリンクル
      const spr = new THREE.BoxGeometry(0.06, 0.02, 0.02);
      const sprCols = ['#9be7ff', '#fff27a', '#c6a8ff', '#a8f0c6'];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const m = mesh(spr, mat(sprCols[i % 4]), Math.cos(a) * 0.27, 0.13, Math.sin(a) * 0.27);
        m.rotation.y = a * 1.7;
        g.add(m);
      }
      break;
    }
    case 'star': {
      g.add(mesh(extrude(starShape(0.52, 0.24), 0.16, 0.06), mat(pastel(color, 0.05), { emissive: new THREE.Color(color), emissiveIntensity: 0.25, roughness: 0.3 })));
      break;
    }
    case 'heart': {
      g.add(mesh(extrude(heartShape(0.46), 0.16, 0.07), mat(pastel(color, 0.04), { roughness: 0.3 })));
      break;
    }
    case 'gem': {
      const pts = [
        new THREE.Vector2(0, -0.32),
        new THREE.Vector2(0.42, 0.02),
        new THREE.Vector2(0.3, 0.17),
        new THREE.Vector2(0, 0.17),
      ];
      const geo = new THREE.LatheGeometry(pts, 8);
      geo.computeVertexNormals();
      g.add(mesh(geo, mat(pastel(color, 0.06), { flatShading: true, roughness: 0.08, metalness: 0.3, emissive: new THREE.Color(color), emissiveIntensity: 0.22 })));
      break;
    }
    case 'cake': {
      const th = Math.PI / 3.2;
      const R = 0.62;
      const layer = (h: number, y: number, m: THREE.Material) => {
        const geo = new THREE.CylinderGeometry(R, R, h, 6, 1, false, -th / 2, th);
        g.add(mesh(geo, m, 0, y, 0));
      };
      const sponge = mat('#ffe8b8', { roughness: 0.8 });
      layer(0.14, -0.13, sponge);
      layer(0.06, -0.03, mat(pastel(color, 0.1)));
      layer(0.14, 0.07, sponge);
      layer(0.06, 0.17, cream);
      const berry = new THREE.ConeGeometry(0.1, 0.18, 10);
      berry.rotateX(Math.PI);
      g.add(mesh(berry, mat('#ff6b8f', { roughness: 0.3 }), 0, 0.3, R * 0.62));
      g.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), cream, 0, 0.23, R * 0.35));
      break;
    }
    case 'candy': {
      const ball = new THREE.SphereGeometry(0.28, 16, 12);
      ball.scale(1.15, 0.85, 1);
      g.add(mesh(ball, mat(pastel(color, 0.03), { roughness: 0.15 })));
      const wrapM = mat(pastel(color, 0.2), { roughness: 0.35, flatShading: true });
      const cone = new THREE.ConeGeometry(0.2, 0.3, 7);
      const c1 = mesh(cone, wrapM, 0.43, 0, 0);
      c1.rotation.z = Math.PI / 2;
      const c2 = mesh(cone, wrapM, -0.43, 0, 0);
      c2.rotation.z = -Math.PI / 2;
      g.add(c1, c2);
      // しましま
      const band = new THREE.TorusGeometry(0.255, 0.035, 6, 18);
      band.rotateY(Math.PI / 2);
      const bm = mat('#ffffff', { roughness: 0.2 });
      g.add(mesh(band, bm, 0.12, 0, 0), mesh(band, bm, -0.12, 0, 0));
      break;
    }
    case 'key': {
      const gold = mat(pastel(color, 0.02), { metalness: 0.75, roughness: 0.25 });
      const bow = new THREE.TorusGeometry(0.2, 0.065, 8, 18);
      bow.rotateX(Math.PI / 2);
      g.add(mesh(bow, gold, -0.33, 0, 0));
      const shaft = new THREE.CylinderGeometry(0.055, 0.055, 0.62, 8);
      shaft.rotateZ(Math.PI / 2);
      g.add(mesh(shaft, gold, 0.17, 0, 0));
      const tooth = new THREE.BoxGeometry(0.07, 0.07, 0.16);
      g.add(mesh(tooth, gold, 0.38, 0, 0.1), mesh(tooth, gold, 0.25, 0, 0.08));
      g.add(mesh(extrude(heartShape(0.08), 0.04, 0.02), mat('#ff8fbf', { roughness: 0.3 }), -0.33, 0.03, 0));
      break;
    }
    case 'letter': {
      const env = new THREE.BoxGeometry(0.86, 0.07, 0.58);
      g.add(mesh(env, mat(pastel(color, 0.18), { roughness: 0.85 })));
      const flap = new THREE.Shape();
      flap.moveTo(-0.43, 0.29);
      flap.lineTo(0.43, 0.29);
      flap.lineTo(0, -0.06);
      flap.closePath();
      const fg = new THREE.ShapeGeometry(flap);
      fg.rotateX(-Math.PI / 2);
      g.add(mesh(fg, mat(shade(color, 0.05), { roughness: 0.85, side: THREE.DoubleSide }), 0, 0.037, 0));
      g.add(mesh(extrude(heartShape(0.09), 0.03, 0.015), mat('#ff6f9f', { roughness: 0.3 }), 0, 0.055, 0.04));
      break;
    }
    case 'ribbon': {
      const rm = mat(pastel(color, 0.06), { roughness: 0.35 });
      const loop = new THREE.TorusGeometry(0.18, 0.06, 8, 18);
      loop.scale(1.35, 1, 0.6);
      loop.rotateX(Math.PI / 2);
      g.add(mesh(loop, rm, -0.24, 0, -0.04), mesh(loop, rm, 0.24, 0, -0.04));
      g.add(mesh(new THREE.SphereGeometry(0.1, 12, 8), rm));
      const tail = new THREE.BoxGeometry(0.1, 0.04, 0.38);
      const t1 = mesh(tail, rm, -0.1, -0.02, 0.2);
      t1.rotation.y = 0.45;
      const t2 = mesh(tail, rm, 0.1, -0.02, 0.2);
      t2.rotation.y = -0.45;
      g.add(t1, t2);
      break;
    }
    case 'shell': {
      const geo = new THREE.SphereGeometry(0.46, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const az = Math.atan2(v.z, v.x);
        const rib = 1 + 0.07 * Math.abs(Math.cos(az * 5));
        // ホタテ型：手前側を少し尖らせる
        v.x *= rib;
        v.z *= rib * (1 - 0.18 * Math.max(0, Math.sin(az)));
        v.y *= 0.55;
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      g.add(mesh(geo, mat(pastel(color, 0.08), { roughness: 0.35, metalness: 0.15, flatShading: true })));
      const base = new THREE.CylinderGeometry(0.46, 0.46, 0.04, 16);
      g.add(mesh(base, mat(pastel(color, 0.18)), 0, -0.01, 0));
      g.add(mesh(new THREE.SphereGeometry(0.08, 12, 8), mat('#ffffff', { roughness: 0.1, metalness: 0.4 }), 0, 0.27, 0.05));
      break;
    }
    case 'moon': {
      g.add(mesh(extrude(crescentShape(0.5), 0.16, 0.06), mat(pastel(color, 0.05), { emissive: new THREE.Color(color), emissiveIntensity: 0.2, roughness: 0.35 })));
      break;
    }
    default: {
      // 汎用：リボンつきギフトボックス
      const box = new THREE.BoxGeometry(0.6, 0.45, 0.6);
      g.add(mesh(box, mat(pastel(color, 0.1), { roughness: 0.6 })));
      const rb = mat('#ffffff', { roughness: 0.4 });
      g.add(mesh(new THREE.BoxGeometry(0.62, 0.47, 0.12), rb));
      g.add(mesh(new THREE.BoxGeometry(0.12, 0.47, 0.62), rb));
      const loop = new THREE.TorusGeometry(0.1, 0.035, 6, 12);
      g.add(mesh(loop, rb, -0.09, 0.29, 0), mesh(loop, rb, 0.09, 0.29, 0));
      break;
    }
  }
  return g;
}

export interface ItemModel {
  object: THREE.Group;
  /** 凸包用の頂点（ローカル座標, xyz 連続） */
  hull: Float32Array;
  /** おおよその半径（キラキラ演出などに使用） */
  radius: number;
}

let glowMat: THREE.MeshPhysicalMaterial | null = null;
let metalMat: THREE.MeshStandardMaterial | null = null;

/** 光る系（星・宝石・月）：クリアコート＋ホロの虹色＋自己発光 */
function itemGlowMaterial(): THREE.MeshPhysicalMaterial {
  if (!glowMat) {
    glowMat = holoPatch(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1 }),
      { holo: 0.22, extraFragment: 'totalEmissiveRadiance += vColor.rgb * 0.3;' },
    );
  }
  return glowMat;
}

/** 金属系（鍵）：パステルメタリック */
function itemMetalMaterial(): THREE.MeshStandardMaterial {
  if (!metalMat) {
    metalMat = holoPatch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.8, roughness: 0.25, envMapIntensity: 1.2 }), {
      holo: 0.08,
      extraFragment: 'totalEmissiveRadiance += vColor.rgb * 0.06;',
    });
  }
  return metalMat;
}

/** パーツ群を頂点カラー付きの1メッシュにまとめる */
function mergeParts(inner: THREE.Group): THREE.Mesh {
  inner.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  let glow = false;
  let metal = false;
  const white = new THREE.Color(1, 1, 1);
  const tmp = new THREE.Color();
  inner.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mt = m.material as THREE.MeshStandardMaterial;
    if (mt.emissiveIntensity > 0 && mt.emissive && mt.emissive.getHex() !== 0) glow = true;
    if (mt.metalness > 0.5) metal = true;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (mt.flatShading) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = maxY > minY ? (pos.getY(i) - minY) / (maxY - minY) : 0.5;
      // 下は少し濃く、上はミルキーに明るく
      tmp.copy(mt.color).multiplyScalar(0.9 + 0.1 * k).lerp(white, 0.22 * k * k);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.applyMatrix4(m.matrixWorld);
    geos.push(g);
    m.geometry.dispose();
  });
  const merged = mergeGeometries(geos, false) ?? new THREE.BoxGeometry(0.4, 0.4, 0.4);
  geos.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(merged, metal ? itemMetalMaterial() : glow ? itemGlowMaterial() : candyMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildItemModel(def: Pick<CollectibleDef, 'shape' | 'color'> | undefined): ItemModel {
  const shape: ItemShape = def?.shape ?? 'gift';
  const color = def?.color && /^#[0-9a-f]{6}$/i.test(def.color) ? def.color : '#ffb7d5';
  const parts = buildShape(shape, color);
  const inner = mergeParts(parts);
  // 原点を中心に揃える
  inner.geometry.computeBoundingBox();
  const box = inner.geometry.boundingBox!.clone();
  const center = box.getCenter(new THREE.Vector3());
  inner.geometry.translate(-center.x, -center.y, -center.z);
  box.translate(center.clone().negate());
  const object = new THREE.Group();
  object.add(inner);
  object.updateMatrixWorld(true);
  // 凸包用頂点の収集（間引き）
  const pts: number[] = [];
  const pos = inner.geometry.getAttribute('position') as THREE.BufferAttribute;
  const step = Math.max(1, Math.floor(pos.count / 600));
  for (let i = 0; i < pos.count; i += step) pts.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  const size = box.getSize(new THREE.Vector3());
  return { object, hull: new Float32Array(pts), radius: Math.max(size.x, size.z) / 2 };
}
