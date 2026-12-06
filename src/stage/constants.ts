import type { CoinKind } from '../core/types';

/**
 * 盤面の寸法（ワールド座標）。+Z が手前（カメラ側）、+Y が上。
 * テーブル上面は y = 0。
 */
export const HALF_W = 2.7; // プレイフィールド内幅の半分
export const FRONT_Z = 3.0; // テーブル手前の縁（ここから落ちたら獲得）
export const BACK_Z = -12; // テーブル奥端（押し出し台の下に隠れる）
export const WALL_Z = -5; // 奥の壁の前面
export const WALL_TOP = 1.8; // 奥の壁の高さ（構図の基準）
export const PUSHER_H = 0.45; // 押し出し台の高さ
export const PUSHER_DEPTH = 9; // 押し出し台の奥行き
export const PUSHER_MIN_FRONT = -3.45; // 押し出し台前面の最奥位置
export const PUSHER_STROKE = 1.75; // ストローク基準長
export const PUSHER_PERIOD = 3.2; // 往復周期（秒, speed=1）
export const SIDE_OPEN_Z = 0.6; // これより手前の左右はサイドガードがないと落ちる
export const DROP_Z = -4.35; // 投入位置（奥の壁の手前）
export const DROP_Y = 1.75;
export const GUTTER = 0.95; // 左右の落とし穴の幅
export const PIT_Y = -2.6; // これより下に落ちたら消去

export const GRAVITY = -24;
export const FIXED_DT = 1 / 60;
export const MAX_STEPS_PER_FRAME = 4;

export const MAX_COINS = 250;
export const MAX_ITEMS = 12;

export interface CoinSpec {
  r: number;
  h: number;
  density: number;
}

export const COIN_SPEC: Record<CoinKind, CoinSpec> = {
  dream: { r: 0.34, h: 0.11, density: 1 },
  star: { r: 0.34, h: 0.11, density: 1 },
  moon: { r: 0.34, h: 0.11, density: 1 },
  heart: { r: 0.34, h: 0.11, density: 1 },
  unicorn: { r: 0.51, h: 0.14, density: 1 },
  rainbow: { r: 0.34, h: 0.12, density: 1 },
};

/** カメラ構図：画面上のプレイフィールドの範囲（0=上端,1=下端）。上部HUD≒20%, 下部ナビ≒12% を避ける */
export const VIEW_TOP = 0.2;
export const VIEW_BOTTOM = 0.845;
/** 手前の縁の左右端が来る NDC x（これを超える縦長画面ではカメラを立てる） */
export const FRONT_EDGE_NDC_X = 0.9;
export const CAMERA_PITCH_DEG = 55;
export const CAMERA_HFOV_DEG = 20.1; // 9:16 で縦 fov ≒ 35°
