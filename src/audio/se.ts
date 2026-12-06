import type { SeId } from '../core/contracts';
import { bell, metal, mtof, noise, tone } from './synth';

/**
 * 効果音のプログラム合成。すべてファイル不要。
 * 音色の方針：ゆめかわ＝高めのベル・ガラス・ぽよん系。耳に痛い矩形波や大きい低音は使わない。
 */

export interface SeCtx {
  ctx: BaseAudioContext;
  /** SE の出力先（ドライ） */
  out: AudioNode;
  /** リバーブ送り（無い場合は out と同じ） */
  wet: AudioNode;
  /** 短い残響（小部屋。コインの金属音用）。無い場合は wet */
  room?: AudioNode;
  /** 開始時刻 */
  t: number;
  /** 音量倍率 */
  vol: number;
  /** ピッチ倍率 */
  rate: number;
}

/** 戻り値：この SE が鳴り終わるまでのおおよその秒数（同時発音数管理用） */
type SeFn = (c: SeCtx) => number;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: readonly T[]): T => arr[(Math.random() * arr.length) | 0];

/** C メジャー・ペンタトニック（どの組み合わせでも濁らない） */
const PENTA = [0, 2, 4, 7, 9];
const penta = (base: number, i: number) => base + PENTA[((i % 5) + 5) % 5] + Math.floor(i / 5) * 12;

let collectStreak = 0;
let lastCollectAt = 0;

export const SE: Record<SeId, SeFn> = {
  /** コイン投入：ぽとん＋小さなきらり */
  drop: ({ ctx, out, wet, room, t, vol, rate }) => {
    tone(ctx, out, t, 980 * rate, 0.09, 0.22 * vol, { glideTo: 420 * rate, glideTime: 0.08 });
    bell(ctx, wet, t + 0.01, rnd(2600, 3000) * rate, 0.12, 0.05 * vol, { ratio: 2.76, index: 0.8 });
    // 着地の小さな金属音
    metal(ctx, room ?? wet, t + 0.012, rnd(2200, 2600) * rate, 0.08, 0.05 * vol, { click: 0.4, pan: rnd(-0.3, 0.3) });
    return 0.15;
  },

  /** コイン同士の接触：金属のカチン（非整数倍音＋打撃クリック＋短い残響。連打前提で軽量） */
  clink: ({ ctx, out, wet, room, t, vol, rate }) => {
    const f = rnd(1900, 2900) * rate;
    const pan = rnd(-0.45, 0.45);
    const d = rnd(0.1, 0.18);
    metal(ctx, out, t, f, d, 0.075 * vol, { click: 0.5, pan, tilt: 0.75 });
    // ごく少量だけ小部屋の残響に送る（乾きすぎず、にじまない）
    metal(ctx, room ?? wet, t, f, d * 0.7, 0.02 * vol, { ratios: [1, 2.33, 3.91], pan });
    return d + 0.04;
  },

  /** 回収：チャリン（連続回収でピッチが少しずつ上がる＝気持ちいい） */
  collect: ({ ctx, out, wet, t, vol, rate }) => {
    const now = performance.now();
    collectStreak = now - lastCollectAt < 450 ? Math.min(collectStreak + 1, 12) : 0;
    lastCollectAt = now;
    // C6 からペンタトニックで最大8段まで上がる
    const n1 = penta(84, Math.min(collectStreak, 7));
    const f1 = mtof(n1) * rate;
    const pan = rnd(-0.3, 0.3);
    bell(ctx, out, t, f1, 0.12, 0.085 * vol, { ratio: 3.5, index: 1.2, pan, shimmer: 6 });
    bell(ctx, wet, t + 0.045, f1 * 1.498, 0.18, 0.08 * vol, { ratio: 3.5, index: 1.0, pan });
    // チャリンの「チャ」＝コインの金属音
    metal(ctx, out, t, f1 * 0.52, 0.16, 0.032 * vol, { click: 0.35, pan });
    return 0.25;
  },

  /** 大量回収・高額：キラキラ4連アルペジオ＋シャララ */
  collectBig: ({ ctx, out, wet, t, vol, rate }) => {
    const notes = [84, 88, 91, 96];
    notes.forEach((n, i) => {
      bell(ctx, out, t + i * 0.055, mtof(n) * rate, 0.25, 0.11 * vol, { ratio: 3.5, index: 1.3, pan: -0.3 + i * 0.2 });
      bell(ctx, wet, t + i * 0.055 + 0.02, mtof(n + 12) * rate, 0.3, 0.05 * vol, { ratio: 2, index: 0.6 });
    });
    noise(ctx, wet, t + 0.05, 0.45, 0.05 * vol, { filter: 'highpass', freq: 8000, attack: 0.05 });
    return 0.6;
  },

  /** 横落ち：ぽよ〜ん（残念だけどやさしく） */
  lost: ({ ctx, out, t, vol, rate }) => {
    tone(ctx, out, t, 520 * rate, 0.28, 0.12 * vol, { glideTo: 260 * rate, glideTime: 0.26, vibRate: 9, vibDepth: 35 });
    return 0.32;
  },

  /** アイテム（スイーツ等）獲得：魔法の上昇アルペジオ */
  item: ({ ctx, out, wet, t, vol, rate }) => {
    const seq = [0, 1, 2, 3, 4, 5, 7].map((i) => penta(79, i));
    seq.forEach((n, i) => {
      bell(ctx, i % 2 ? wet : out, t + i * 0.045, mtof(n) * rate, 0.3, 0.09 * vol, { ratio: 2, index: 1.0, pan: -0.5 + i * 0.16 });
    });
    noise(ctx, wet, t + 0.15, 0.5, 0.04 * vol, { filter: 'bandpass', freq: 9000, q: 1.5, attack: 0.1 });
    return 0.8;
  },

  /** ほし：トゥインクル */
  star: ({ ctx, out, wet, t, vol, rate }) => {
    for (let i = 0; i < 3; i++) {
      const n = penta(91, (Math.random() * 7) | 0);
      bell(ctx, i === 1 ? wet : out, t + i * 0.07, mtof(n) * rate, 0.25, 0.08 * vol, { ratio: 3.5, index: 1.4, pan: rnd(-0.6, 0.6) });
    }
    return 0.45;
  },

  /** ルーレット回転中の1ティック（短く軽い） */
  roulette: ({ ctx, out, t, vol, rate }) => {
    tone(ctx, out, t, 1760 * rate, 0.03, 0.08 * vol, { type: 'triangle' });
    return 0.05;
  },

  /** ルーレット停止：ディン！（長三和音） */
  rouletteStop: ({ ctx, out, wet, t, vol, rate }) => {
    [72, 76, 79, 84].forEach((n, i) => {
      bell(ctx, out, t + i * 0.012, mtof(n) * rate, 0.7, 0.08 * vol, { ratio: 3.5, index: 1.5 });
      bell(ctx, wet, t + i * 0.012, mtof(n + 12) * rate, 0.8, 0.035 * vol, { ratio: 2, index: 0.5 });
    });
    return 0.8;
  },

  /** ジャックポット：ファンファーレ＋和音＋キラキラの雨 */
  jackpot: ({ ctx, out, wet, t, vol, rate }) => {
    // 上昇アルペジオ（2オクターブ）
    const arp = [60, 64, 67, 72, 76, 79, 84, 88];
    arp.forEach((n, i) => {
      bell(ctx, out, t + i * 0.06, mtof(n) * rate, 0.35, 0.09 * vol, { ratio: 3.5, index: 1.4, pan: -0.6 + i * 0.17 });
    });
    // ファンファーレ和音（柔らかいノコギリ＋ローパス）
    const t2 = t + arp.length * 0.06;
    [60, 64, 67, 72].forEach((n, i) => {
      tone(ctx, out, t2, mtof(n) * rate, 1.1, 0.05 * vol, { type: 'sawtooth', attack: 0.02, lowpass: 2400, detune: i % 2 ? 6 : -6 });
      tone(ctx, wet, t2, mtof(n + 12) * rate, 1.3, 0.03 * vol, { type: 'triangle', attack: 0.03 });
    });
    bell(ctx, out, t2, mtof(96) * rate, 1.2, 0.08 * vol, { ratio: 3.5, index: 2 });
    // キラキラの雨
    for (let i = 0; i < 14; i++) {
      const n = penta(84, (Math.random() * 10) | 0);
      bell(ctx, wet, t2 + 0.08 + i * rnd(0.05, 0.09), mtof(n) * rate, 0.3, 0.045 * vol, { ratio: 3.5, index: 1.2, pan: rnd(-0.9, 0.9) });
    }
    noise(ctx, wet, t2, 1.2, 0.05 * vol, { filter: 'highpass', freq: 9000, attack: 0.1 });
    return 2.4;
  },

  /** スターシャワー突入：ウーッシュ（上昇）＋グリッサンド＋和音の花 */
  feverStart: ({ ctx, out, wet, t, vol, rate }) => {
    noise(ctx, wet, t, 0.7, 0.1 * vol, { filter: 'bandpass', freq: 600, freqTo: 9000, q: 2.5, attack: 0.4 });
    for (let i = 0; i < 12; i++) {
      const n = penta(72, i);
      bell(ctx, out, t + 0.2 + i * 0.035, mtof(n) * rate, 0.25, 0.07 * vol, { ratio: 2, index: 1, pan: -0.8 + i * 0.14 });
    }
    const t2 = t + 0.2 + 12 * 0.035;
    [62, 66, 69, 74, 78].forEach((n) => {
      tone(ctx, wet, t2, mtof(n) * rate, 1.4, 0.035 * vol, { type: 'sawtooth', attack: 0.05, lowpass: 3000 });
      bell(ctx, out, t2, mtof(n + 12) * rate, 1.0, 0.06 * vol, { ratio: 3.5, index: 1.6 });
    });
    for (let i = 0; i < 10; i++) {
      bell(ctx, wet, t2 + 0.1 + i * 0.07, mtof(penta(86, (Math.random() * 8) | 0)) * rate, 0.25, 0.04 * vol, { pan: rnd(-1, 1) });
    }
    return 2.2;
  },

  /** フィーバー終了：やさしく下降して余韻 */
  feverEnd: ({ ctx, out, wet, t, vol, rate }) => {
    [91, 88, 84, 79, 76, 72].forEach((n, i) => {
      bell(ctx, i % 2 ? wet : out, t + i * 0.09, mtof(n) * rate, 0.45, 0.07 * vol, { ratio: 2, index: 0.8, pan: 0.5 - i * 0.2 });
    });
    tone(ctx, wet, t + 0.5, mtof(60) * rate, 1.2, 0.04 * vol, { type: 'triangle', attack: 0.1 });
    return 1.8;
  },

  /** アップグレード：ぴろりん↑＋きらり */
  upgrade: ({ ctx, out, wet, t, vol, rate }) => {
    [76, 79, 84].forEach((n, i) => {
      tone(ctx, out, t + i * 0.07, mtof(n) * rate, 0.16, 0.09 * vol, { type: 'triangle' });
      bell(ctx, wet, t + i * 0.07, mtof(n + 12) * rate, 0.2, 0.04 * vol, { ratio: 3.5, index: 1 });
    });
    bell(ctx, out, t + 0.22, mtof(91) * rate, 0.5, 0.07 * vol, { ratio: 3.5, index: 1.6 });
    return 0.75;
  },

  /** ボタン：ぽっ（小さく丸い） */
  button: ({ ctx, out, t, vol, rate }) => {
    tone(ctx, out, t, 620 * rate, 0.06, 0.14 * vol, { glideTo: 980 * rate, glideTime: 0.04 });
    return 0.08;
  },

  /** モーダルを開く：ふわっ↑ */
  open: ({ ctx, out, wet, t, vol, rate }) => {
    tone(ctx, out, t, mtof(79) * rate, 0.1, 0.08 * vol, { type: 'triangle' });
    tone(ctx, out, t + 0.06, mtof(86) * rate, 0.14, 0.08 * vol, { type: 'triangle' });
    noise(ctx, wet, t, 0.18, 0.03 * vol, { filter: 'bandpass', freq: 2000, freqTo: 6000, q: 1.2, attack: 0.05 });
    return 0.25;
  },

  /** モーダルを閉じる：ふわっ↓ */
  close: ({ ctx, out, t, vol, rate }) => {
    tone(ctx, out, t, mtof(84) * rate, 0.08, 0.07 * vol, { type: 'triangle' });
    tone(ctx, out, t + 0.05, mtof(77) * rate, 0.12, 0.07 * vol, { type: 'triangle' });
    return 0.2;
  },

  /** 解放（日記・新コレクション）：魔法のチャイム（maj9 分散和音） */
  unlock: ({ ctx, out, wet, t, vol, rate }) => {
    [72, 76, 79, 83, 86, 91].forEach((n, i) => {
      bell(ctx, out, t + i * 0.08, mtof(n) * rate, 0.9, 0.07 * vol, { ratio: 3.5, index: 1.3, pan: -0.5 + i * 0.2 });
      bell(ctx, wet, t + i * 0.08 + 0.03, mtof(n + 12) * rate, 1.0, 0.03 * vol, { ratio: 2, index: 0.5 });
    });
    return 1.5;
  },

  /** エラー：やさしい「ぶぶ」（低すぎず耳に痛くない） */
  error: ({ ctx, out, t, vol, rate }) => {
    tone(ctx, out, t, 330 * rate, 0.08, 0.1 * vol, { type: 'triangle', lowpass: 1500 });
    tone(ctx, out, t + 0.11, 311 * rate, 0.12, 0.1 * vol, { type: 'triangle', lowpass: 1500 });
    return 0.28;
  },

  /** 会話のぽわん（吹き出し1文字ごと等に使える。ランダムピッチ） */
  talk: ({ ctx, out, t, vol, rate }) => {
    const f = mtof(pick([79, 81, 84, 86, 88])) * rate;
    tone(ctx, out, t, f, 0.06, 0.07 * vol, { glideTo: f * 1.12, glideTime: 0.05, vibRate: 22, vibDepth: 30 });
    return 0.08;
  },
};

/** 連打される SE の間引き設定：最小間隔(ms)と同時発音数上限 */
export const SE_LIMITS: Partial<Record<SeId, { minIntervalMs: number; maxVoices: number }>> = {
  clink: { minIntervalMs: 28, maxVoices: 5 },
  collect: { minIntervalMs: 40, maxVoices: 6 },
  drop: { minIntervalMs: 30, maxVoices: 5 },
  roulette: { minIntervalMs: 30, maxVoices: 2 },
  talk: { minIntervalMs: 45, maxVoices: 2 },
  star: { minIntervalMs: 60, maxVoices: 3 },
  collectBig: { minIntervalMs: 120, maxVoices: 2 },
  button: { minIntervalMs: 30, maxVoices: 3 },
};

/** 重要 SE（全体の同時発音上限に達していても鳴らす） */
export const SE_PRIORITY: ReadonlySet<SeId> = new Set<SeId>(['jackpot', 'feverStart', 'feverEnd', 'rouletteStop', 'unlock', 'upgrade', 'error']);
