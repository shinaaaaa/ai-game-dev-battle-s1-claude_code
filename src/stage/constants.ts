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
/** クランク（スライダー・クランク機構）の 半径/コンロッド長 比。大きいほど手前側の停留が長くなる */
export const PUSHER_CRANK_RATIO = 0.38;
/** 手前の端での「ため」（周期に対する比率, 秒数は PUSHER_DWELL_MIN..MAX にクランプ） */
export const PUSHER_DWELL_FRAC = 0.05;
export const PUSHER_DWELL_MIN = 0.1;
export const PUSHER_DWELL_MAX = 0.2;
export const SIDE_OPEN_Z = 1.1; // これより手前の左右はサイドガードがないと落ちる（0.6→1.1: 横落ちを減らし、手前落下の期待値を 0.75〜0.9 に）
export const DROP_Z = -4.35; // 投入位置（奥の壁の手前）
export const DROP_Y = 1.75;
export const GUTTER = 0.95; // 左右の落とし穴の幅
export const PIT_Y = -2.6; // これより下に落ちたら消去

export const GRAVITY = -24;
export const FIXED_DT = 1 / 60;
/** 1フレームの物理ステップ上限（通常時）。重いときは STEP_BUDGET_MS を超えないよう自動で 2 まで下げる */
export const MAX_STEPS_PER_FRAME = 3;
/** 1フレームで物理に使ってよい時間の目安（ms）。超えたら次フレームのステップ数を絞り、溜まった時間は捨てる（スロー化） */
export const STEP_BUDGET_MS = 9;

export const MAX_COINS = 250;
/** 生まれてからこの秒数以内のコインは上限超過時のフェード対象にしない（払い出したコインがすぐ消えないように） */
export const FRESH_COIN_SEC = 4;

/* ---- ほしのゲート（チャッカー） ---- */
/** ゲート（水平の輪）の高さ。投入口 DROP_Y と押し出し台上面 PUSHER_H の間 */
export const CHUCKER_Y = 1.08;
/** ゲート中心の z（投入コインが CHUCKER_Y を横切る平均位置） */
export const CHUCKER_Z = DROP_Z + 0.17;
/** 入賞判定の半幅（x, width=1）。コイン中心がこの内側を通れば入賞 */
export const CHUCKER_HALF_W = 0.2;
/** 入賞判定の奥行き方向の許容（z, 片側） */
export const CHUCKER_HALF_D = 0.5;
/** 枠（リム）の太さ。中心がここを通ると枠に当たって弾かれる */
export const CHUCKER_RIM = 0.16;
/** 往復の振れ幅（中心からの最大 x）。実際は CHUCKER_VIS_MAX_X で頭打ち */
export const CHUCKER_RANGE = 1.75;
/** ゲートの見た目（星の外周）の右端がここを超えないようにする（奥の壁前のユニコーン飾り x ±1.64〜 と重ねない） */
export const CHUCKER_VIS_MAX_X = 1.6;
/** 見た目の外半径（width=1）。buildChuckerMesh の星の先端まで */
export const CHUCKER_OUTER_R = CHUCKER_HALF_W + 0.12 + CHUCKER_RIM + 0.06;
/** 往復周期（秒, speed=1） */
export const CHUCKER_PERIOD = 2.0;
/** 往復の波形（0 = 正弦波, 1 に近いほど三角波）。端での停留を短くして狙う難しさを出す */
export const CHUCKER_WAVE_K = 0.9;

/* ---- 払い出し（コインシャワー/ジャックポット） ---- */
/** 払い出しキューの上限（これを超えた分は捨てずに盤上上限までに収まるよう圧縮して降らせる） */
export const PAYOUT_QUEUE_MAX = 240;
export const PAYOUT_MIN_SEC = 1.5;
export const PAYOUT_MAX_SEC = 3;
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
