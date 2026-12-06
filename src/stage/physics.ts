import RAPIER from '@dimforge/rapier3d-compat';
import type { CoinSpec } from './constants';

/**
 * 物理チューニング値（Rapier）。盤面バランス（獲得：横落ち）とコストの両方に効く。
 * 値を変えたら `stage.debugPerf(600)` と獲得率の計測をやり直すこと。
 */
export const PHYS = {
  /** ソルバー反復（Rapier 0.21 では「サブステップ数」に近い）。4→2 で物理コストがほぼ半減し、積み重ねも安定 */
  solverIterations: 2,
  internalPgsIterations: 1,
  /** コイン */
  coinFriction: 0.32,
  coinRestitution: 0.18,
  coinLinDamping: 0.15,
  coinAngDamping: 0.5,
  /** 落下中だけ使うソフト CCD の予測距離。着地したら 0 にして広域判定の AABB を小さく保つ */
  coinSoftCcd: 0.2,
  /** コイン形状: round = ラウンドシリンダー, cyl = 円柱, hull = N角柱（凸包） */
  coinShape: 'round' as 'round' | 'cyl' | 'hull',
  /** ラウンドシリンダーの角丸半径 */
  coinBorder: 0.012,
  /** hull のときの角数 */
  coinHullSides: 10,
  /** テーブル・押し出し台 */
  tableFriction: 0.32,
  pusherFriction: 0.55,
};

/** ワールドの共通設定（反復回数など） */
export function tuneWorld(world: RAPIER.World): void {
  const ip = world.integrationParameters;
  ip.numSolverIterations = PHYS.solverIterations;
  ip.numInternalPgsIterations = PHYS.internalPgsIterations;
}

/** コインのコライダー（角を少し丸めた円柱：エッジで引っかからず、転がりも自然） */
export function coinColliderDesc(spec: CoinSpec): RAPIER.ColliderDesc {
  const b = PHYS.coinBorder;
  let desc: RAPIER.ColliderDesc | null = null;
  if (PHYS.coinShape === 'hull') desc = RAPIER.ColliderDesc.convexHull(prismPoints(spec, PHYS.coinHullSides));
  else if (PHYS.coinShape === 'cyl') desc = RAPIER.ColliderDesc.cylinder(spec.h / 2, spec.r);
  desc ??= RAPIER.ColliderDesc.roundCylinder(spec.h / 2 - b, spec.r - b, b);
  return desc.setDensity(spec.density).setFriction(PHYS.coinFriction).setRestitution(PHYS.coinRestitution);
}

const hullCache = new Map<string, Float32Array>();
function prismPoints(spec: CoinSpec, sides: number): Float32Array {
  const key = `${spec.r}:${spec.h}:${sides}`;
  let pts = hullCache.get(key);
  if (!pts) {
    pts = new Float32Array(sides * 6);
    // 外接ではなく面積が等しくなるよう半径を少しだけ補正
    const r = spec.r * Math.sqrt((2 * Math.PI) / (sides * Math.sin((2 * Math.PI) / sides)));
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pts.set([x, spec.h / 2, z, x, -spec.h / 2, z], i * 6);
    }
    hullCache.set(key, pts);
  }
  return pts;
}
