import * as THREE from 'three';
import type { ChuckerParams } from '../core/contracts';
import { CHUCKER_HALF_D, CHUCKER_HALF_W, CHUCKER_OUTER_R, CHUCKER_PERIOD, CHUCKER_RANGE, CHUCKER_RIM, CHUCKER_VIS_MAX_X, CHUCKER_WAVE_K, CHUCKER_Y, CHUCKER_Z } from './constants';

/**
 * ほしのゲート（チャッカー）の見た目。**ビジュアル担当が差し替える前提の単純なメッシュ**。
 *
 * 約束ごと（差し替え時もこれを守れば Stage 側の変更は不要）:
 * - 原点が輪の中心。輪は XZ 平面（水平）に寝かせ、上から落ちるコインが通り抜ける向き。
 * - 輪の内側の半径 ≒ `innerRadius`（= 入賞判定の半幅 + 少し）。外周（星の先端）は CHUCKER_OUTER_R 以内に収める
 *   （ゲートは外周が x = ±CHUCKER_VIS_MAX_X を超えない範囲で往復する＝奥の壁前のユニコーン飾りと重ならない）。
 * - 幅のアップグレードは Chucker が group.scale を一様に変えて反映する（メッシュ側で考慮不要）。
 * - 入賞時は Chucker.pulse が 1 → 0 に減衰する（0..1）。光らせたい場合は `onPulse` で参照できる。
 */
export function buildChuckerMesh(innerRadius: number): THREE.Object3D {
  const outer = innerRadius + CHUCKER_RIM + 0.06;
  const valley = innerRadius + CHUCKER_RIM * 0.75;
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? outer : valley;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 20 });
  geo.translate(0, 0, -0.025);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: '#fff3a8', emissive: '#ffd86b', emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.35 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'chuckerRing';
  return mesh;
}

/** 線分とゲート平面の交差判定の結果 */
export const GateHit = { None: 0, In: 1, Rim: 2, Miss: 3 } as const;
export type GateHit = (typeof GateHit)[keyof typeof GateHit];

/**
 * ほしのゲートの動きと入賞判定（幾何判定。物理ワールドには入れない＝コストゼロ）。
 * 物理ステップごとに step() → test() の順で呼ぶ。
 */
export class Chucker {
  readonly group = new THREE.Group();
  /** 入賞演出用 0..1（入賞で 1、時間で減衰） */
  pulse = 0;
  /** 交差点（test が None 以外を返したとき有効） */
  hitX = 0;
  hitZ = 0;
  /** 枠に当たったとき、ゲート中心から見た向き（-1 / +1） */
  rimSide = 1;
  private speed = 1;
  private width = 1;
  private u = 0.25; // 右端から始める
  private x = 0;
  private prevX = 0;
  private visual: THREE.Object3D;
  private baseScale = 1;

  constructor(visual?: THREE.Object3D) {
    this.visual = visual ?? buildChuckerMesh(CHUCKER_HALF_W + 0.12);
    this.group.add(this.visual);
    this.group.position.set(0, CHUCKER_Y, CHUCKER_Z);
    this.x = this.prevX = this.posAt(this.u);
    this.setParams({ speed: 1, width: 1 });
  }

  /** 見た目だけを差し替える（ビジュアル担当用） */
  setVisual(obj: THREE.Object3D): void {
    this.group.remove(this.visual);
    this.visual = obj;
    this.group.add(obj);
  }

  setParams(p: ChuckerParams): void {
    this.speed = THREE.MathUtils.clamp(Number.isFinite(p.speed) ? p.speed : 1, 0.2, 3);
    this.width = THREE.MathUtils.clamp(Number.isFinite(p.width) ? p.width : 1, 0.5, 2.2);
    this.baseScale = this.width;
  }

  get halfW(): number {
    return CHUCKER_HALF_W * this.width;
  }

  /** 現在のゲート中心 x */
  get centerX(): number {
    return this.x;
  }

  private range(): number {
    return Math.max(0.3, Math.min(CHUCKER_RANGE, CHUCKER_VIS_MAX_X - CHUCKER_OUTER_R * this.width));
  }

  /**
   * 角を丸めた三角波（k→1 で三角波, k→0 で正弦波）。端で長く止まらないので「端で待ち構える」だけでは入りにくい。
   */
  private posAt(u: number): number {
    const k = CHUCKER_WAVE_K;
    return (this.range() * Math.asin(k * Math.sin(u * Math.PI * 2))) / Math.asin(k);
  }

  step(dt: number): void {
    this.prevX = this.x;
    this.u += (dt * this.speed) / CHUCKER_PERIOD;
    if (this.u >= 1) this.u -= 1;
    this.x = this.posAt(this.u);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 1.6);
  }

  /**
   * 前ステップ→今ステップのコイン中心の移動がゲート平面（y = CHUCKER_Y）を上から下へ横切ったか。
   * 横切っていなければ None。
   */
  test(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): GateHit {
    if (!(y0 >= CHUCKER_Y && y1 < CHUCKER_Y)) return GateHit.None;
    const t = (y0 - CHUCKER_Y) / Math.max(1e-6, y0 - y1);
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    this.hitX = x;
    this.hitZ = z;
    // ステップ内でゲートも動いているので、同じ割合で補間した位置と比べる
    const gx = this.prevX + (this.x - this.prevX) * t;
    const dx = x - gx;
    const dz = z - CHUCKER_Z;
    if (Math.abs(dz) > CHUCKER_HALF_D + CHUCKER_RIM) return GateHit.Miss;
    const adx = Math.abs(dx);
    if (adx < this.halfW && Math.abs(dz) < CHUCKER_HALF_D) {
      this.pulse = 1;
      return GateHit.In;
    }
    if (adx < this.halfW + CHUCKER_RIM) {
      this.rimSide = dx >= 0 ? 1 : -1;
      return GateHit.Rim;
    }
    return GateHit.Miss;
  }

  /** 描画用（物理ステップ間の補間 alpha） */
  updateVisual(alpha: number, time: number): void {
    this.group.position.x = this.prevX + (this.x - this.prevX) * alpha;
    const s = this.baseScale * (1 + 0.18 * this.pulse);
    this.group.scale.setScalar(s);
    this.visual.rotation.y = time * 0.6;
  }
}
