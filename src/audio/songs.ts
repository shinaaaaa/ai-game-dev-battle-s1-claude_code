import type { BgmId } from '../core/contracts';
import { noteToMidi } from './synth';

/**
 * BGM の楽譜データ（オリジナル作曲）と、それを 16 分音符ステップのイベント列へ変換するコンパイラ。
 *
 * 表記：
 * - chords: 1 小節ごとの文字列。"Am7:8 Gm7:4 C7:4" のように `:ステップ数` で分割（省略時は等分）。
 * - melody: 1 小節ごとの文字列。"E5/4 G5/2 r/2" = 音名/長さ(16分音符単位)。r は休符。1 小節 = 16。
 */

export type LeadInst = 'musicbox' | 'glock';
export type ArpStyle = 'none' | 'broken' | 'eighth' | 'sixteenth';
export type BassStyle = 'none' | 'half' | 'pulse' | 'eighth';
export type DrumStyle = 'none' | 'soft' | 'pop' | 'four';

export interface SectionDef {
  chords: string[];
  melody: string[];
  lead: LeadInst;
  /** メロディのオクターブ重ね（+12 / -12）。0 で無し */
  double?: number;
  arp: ArpStyle;
  pad: boolean;
  bass: BassStyle;
  drums: DrumStyle;
  /** 小節頭でキラキラ（ランダムな高音ベル）を足す確率 */
  sparkle?: number;
  /** メロディの音量（0..1） */
  leadVel?: number;
}

export interface SongDef {
  id: BgmId;
  bpm: number;
  /** 0..0.3 ほど。8 分の裏を遅らせる */
  swing?: number;
  /** 曲ごとの音量補正（曲間の聴感音量をそろえる） */
  gain?: number;
  sections: Record<string, SectionDef>;
  order: string[];
}

export type Inst = 'musicbox' | 'glock' | 'arp' | 'pad' | 'bass' | 'kick' | 'hat' | 'snap' | 'sparkle';

export interface NoteEvent {
  inst: Inst;
  /** MIDI ノート（pad は和音全体を notes に入れる） */
  midi: number;
  notes?: number[];
  /** 長さ（16 分音符ステップ数） */
  dur: number;
  vel: number;
}

export interface CompiledSong {
  id: BgmId;
  bpm: number;
  swing: number;
  gain: number;
  totalSteps: number;
  /** steps[i] = そのステップで鳴るイベント */
  steps: NoteEvent[][];
  /** 小節ごとのキラキラ確率 */
  sparkle: number[];
}

// ---------------------------------------------------------------- 和音

const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14],
  maj9: [0, 4, 7, 11, 14],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
};

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pcOf(name: string): number {
  let n = PC[name[0]];
  if (name[1] === '#') n += 1;
  else if (name[1] === 'b') n -= 1;
  return (n + 12) % 12;
}

interface Chord {
  root: number; // pitch class
  bass: number; // pitch class
  intervals: number[];
}

export function parseChord(sym: string): Chord {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym.trim());
  if (!m) throw new Error(`bad chord: ${sym}`);
  const root = pcOf(m[1]);
  const intervals = QUALITY[m[2]];
  if (!intervals) throw new Error(`unknown chord quality: ${sym}`);
  return { root, intervals, bass: m[3] ? pcOf(m[3]) : root };
}

/** 和音を [lo, lo+12) の範囲に密集配置（パッド・アルペジオ用） */
function voice(ch: Chord, lo: number): number[] {
  const out = ch.intervals.map((iv) => {
    const pc = (ch.root + iv) % 12;
    return lo + ((pc - (lo % 12) + 12) % 12);
  });
  return [...new Set(out)].sort((a, b) => a - b);
}

/** ベース音：E2(40)〜D#3(51) の範囲 */
const bassNote = (ch: Chord) => 40 + ((ch.bass - 4 + 12) % 12);

// ---------------------------------------------------------------- ドラム

const DRUMS: Record<Exclude<DrumStyle, 'none'>, Partial<Record<'kick' | 'snap' | 'hat', Array<[number, number]>>>> = {
  // [ステップ, ベロシティ]
  soft: {
    kick: [[0, 0.8], [10, 0.5]],
    snap: [[4, 0.5], [12, 0.5]],
    hat: [[2, 0.35], [6, 0.35], [10, 0.35], [14, 0.35]],
  },
  pop: {
    kick: [[0, 0.9], [6, 0.55], [8, 0.75]],
    snap: [[4, 0.65], [12, 0.65]],
    hat: [[0, 0.25], [2, 0.45], [4, 0.25], [6, 0.45], [8, 0.25], [10, 0.45], [12, 0.25], [14, 0.45]],
  },
  four: {
    kick: [[0, 1], [4, 0.9], [8, 1], [12, 0.9]],
    snap: [[4, 0.7], [12, 0.7]],
    hat: [
      [1, 0.15], [2, 0.5], [3, 0.15], [5, 0.15], [6, 0.5], [7, 0.15],
      [9, 0.15], [10, 0.5], [11, 0.15], [13, 0.15], [14, 0.5], [15, 0.2],
    ],
  },
};

// ---------------------------------------------------------------- コンパイル

function parseSegments(bar: string): Array<{ sym: string; len: number }> {
  const toks = bar.trim().split(/\s+/);
  const explicit = toks.map((t) => {
    const [sym, len] = t.split(':');
    return { sym, len: len ? parseInt(len, 10) : 0 };
  });
  const fixed = explicit.reduce((a, s) => a + s.len, 0);
  const free = explicit.filter((s) => !s.len).length;
  const each = free ? (16 - fixed) / free : 0;
  return explicit.map((s) => ({ sym: s.sym, len: s.len || each }));
}

export function compileSong(def: SongDef): CompiledSong {
  const bars = def.order.reduce((a, k) => a + def.sections[k].chords.length, 0);
  const totalSteps = bars * 16;
  const steps: NoteEvent[][] = Array.from({ length: totalSteps }, () => []);
  const sparkle: number[] = [];
  const push = (s: number, e: NoteEvent) => steps[s % totalSteps].push(e);

  let barIdx = 0;
  for (const key of def.order) {
    const sec = def.sections[key];
    if (sec.melody.length !== sec.chords.length) {
      console.warn(`[songs] ${def.id}/${key}: melody bars (${sec.melody.length}) != chord bars (${sec.chords.length})`);
    }
    for (let b = 0; b < sec.chords.length; b++, barIdx++) {
      const base = barIdx * 16;
      const lastBarOfSection = b === sec.chords.length - 1;
      sparkle.push(sec.sparkle ?? 0);

      // --- 和音・ベース・アルペジオ
      let pos = 0;
      for (const seg of parseSegments(sec.chords[b])) {
        const ch = parseChord(seg.sym);
        const s0 = base + pos;
        if (sec.pad) push(s0, { inst: 'pad', midi: 0, notes: voice(ch, 57), dur: seg.len, vel: 0.5 });
        const bn = bassNote(ch);
        switch (sec.bass) {
          case 'half':
            for (let i = 0; i < seg.len; i += 8) push(s0 + i, { inst: 'bass', midi: bn, dur: Math.min(7, seg.len - i), vel: 0.7 });
            break;
          case 'pulse': {
            const pat: Array<[number, number, number]> = [[0, 3, 0.8], [6, 2, 0.55], [8, 3, 0.7], [14, 2, 0.5]];
            for (const [st, d, v] of pat) if (st < seg.len) push(s0 + st, { inst: 'bass', midi: st === 14 ? bn + 7 : bn, dur: d, vel: v });
            break;
          }
          case 'eighth':
            for (let i = 0; i < seg.len; i += 2) push(s0 + i, { inst: 'bass', midi: i % 4 === 2 ? bn + 12 : bn, dur: 1.6, vel: i % 4 === 0 ? 0.8 : 0.55 });
            break;
        }
        const tones = voice(ch, 67);
        const up = [...tones, tones[0] + 12];
        switch (sec.arp) {
          case 'broken': {
            const pat = [0, 1, 2, 1];
            for (let i = 0, k = 0; i < seg.len; i += 4, k++) push(s0 + i, { inst: 'arp', midi: up[pat[k % 4] % up.length] - 12, dur: 4, vel: 0.5 });
            break;
          }
          case 'eighth': {
            const pat = [0, 2, 1, 3, 2, 4, 3, 1];
            for (let i = 0, k = 0; i < seg.len; i += 2, k++) push(s0 + i, { inst: 'arp', midi: up[pat[k % 8] % up.length], dur: 2, vel: k % 2 ? 0.35 : 0.5 });
            break;
          }
          case 'sixteenth': {
            const pat = [0, 1, 2, 3, 4, 3, 2, 1];
            for (let i = 0; i < seg.len; i++) push(s0 + i, { inst: 'arp', midi: up[pat[i % 8] % up.length], dur: 1, vel: i % 4 === 0 ? 0.45 : 0.28 });
            break;
          }
        }
        pos += seg.len;
      }
      if (pos !== 16) console.warn(`[songs] ${def.id}/${key} bar ${b + 1}: chord length ${pos} != 16`);

      // --- メロディ
      let mpos = 0;
      for (const tok of sec.melody[b]?.trim().split(/\s+/) ?? []) {
        const [n, l] = tok.split('/');
        const len = parseInt(l, 10);
        if (n !== 'r') {
          const midi = noteToMidi(n);
          const vel = sec.leadVel ?? 0.8;
          push(base + mpos, { inst: sec.lead, midi, dur: len, vel });
          if (sec.double) push(base + mpos, { inst: 'glock', midi: midi + sec.double, dur: len, vel: vel * 0.35 });
        }
        mpos += len;
      }
      if (sec.melody[b] && mpos !== 16) console.warn(`[songs] ${def.id}/${key} bar ${b + 1}: melody length ${mpos} != 16`);

      // --- ドラム
      if (sec.drums !== 'none') {
        const pat = DRUMS[sec.drums];
        for (const inst of ['kick', 'snap', 'hat'] as const) {
          for (const [st, v] of pat[inst] ?? []) push(base + st, { inst, midi: 0, dur: 1, vel: v });
        }
        // セクション最後の小節はスナップのフィル
        if (lastBarOfSection) for (const st of [13, 14, 15]) push(base + st, { inst: 'snap', midi: 0, dur: 1, vel: 0.3 + (st - 13) * 0.12 });
      }
    }
  }
  return { id: def.id, bpm: def.bpm, swing: def.swing ?? 0, gain: def.gain ?? 1, totalSteps, steps, sparkle };
}

// ================================================================ 楽曲

/**
 * タイトル「ねむりの月のオルゴール」 F major / 80BPM / 32小節
 * 子守歌のようなオルゴール。2周目はグロッケン＋8分アルペジオで少しだけ明るく。
 * 15〜16小節目で B♭m6（同主短調の借用和音）を挟み、ほんのり切なさ（＝物語の裏テーマ）を出す。
 */
const TITLE_CHORDS = [
  'Fmaj7', 'Dm7', 'Bbmaj7', 'C7', 'Am7', 'Dm7', 'Gm7', 'C7sus4:8 C7:8',
  'Fmaj7', 'A7', 'Dm7', 'Cm7:8 F7:8', 'Bbmaj7', 'Bbm6', 'F/A:8 Gm7:8', 'C7sus4',
];
const TITLE_MELODY = [
  'A5/6 C6/2 E6/4 C6/4', 'D6/6 C6/2 A5/8', 'Bb5/6 A5/2 F5/4 D6/4', 'C6/12 r/4',
  'E6/6 D6/2 C6/4 A5/4', 'F6/6 E6/2 D6/8', 'D6/4 C6/4 Bb5/4 A5/4', 'G5/8 r/4 C6/2 Bb5/2',
  'A5/6 C6/2 E6/4 F6/4', 'E6/6 C#6/2 A5/8', 'D6/6 E6/2 F6/4 A6/4', 'G6/4 Eb6/4 A6/4 F6/4',
  'F6/6 D6/2 Bb5/8', 'Db6/6 C6/2 Bb5/4 G5/4', 'A5/4 C6/4 Bb5/4 D6/4', 'C6/8 r/8',
];

/**
 * メイン「ソルベール夜市のパレード」 C major / 112BPM / 32小節 (A-B-A'-B')
 * A：オルゴールで静かに → B：グロッケン＋やさしいビート → A'：オクターブ重ね＋ポップなビート → B'：全員で。
 * B の最後で Fm6（サブドミナントマイナー）→ G7 を通り、ちょっと胸がきゅっとなるドリーミーな戻り。
 */
const MAIN_A_CHORDS = ['Cmaj7', 'Am7', 'Fmaj7', 'G7sus4:8 G7:8', 'Cmaj7', 'E7', 'Am7:8 Gm7:4 C7:4', 'Fmaj7:8 G7:8'];
const MAIN_A_MELODY = [
  'E5/4 G5/2 B5/2 A5/4 G5/4',
  'E5/6 D5/2 C5/4 E5/4',
  'F5/4 A5/2 C6/2 B5/4 A5/4',
  'G5/8 r/4 D5/2 E5/2',
  'E5/4 G5/2 B5/2 D6/4 C6/4',
  'B5/4 G#5/4 E5/4 D5/4',
  'C5/4 E5/4 A5/2 G5/2 Bb5/4',
  'A5/8 G5/4 r/4',
];
const MAIN_A2_MELODY = [...MAIN_A_MELODY.slice(0, 7), 'F5/2 E5/2 D5/4 G5/4 r/4'];
const MAIN_B_CHORDS = ['Fmaj7', 'Em7', 'Dm7', 'G7', 'Em7', 'A7', 'Dm7', 'Fm6:8 G7:8'];
const MAIN_B_MELODY = [
  'A5/2 A5/2 C6/4 A5/2 G5/2 F5/4',
  'G5/2 G5/2 B5/4 G5/2 E5/2 D5/4',
  'F5/2 E5/2 F5/2 A5/2 D6/4 C6/4',
  'B5/6 A5/2 G5/4 F5/4',
  'E5/4 G5/4 B5/4 E6/4',
  'C#6/6 B5/2 A5/4 G5/4',
  'F5/4 A5/4 D6/2 C6/2 A5/4',
  'Ab5/8 G5/4 D5/2 F5/2',
];
const MAIN_B2_CHORDS = [...MAIN_B_CHORDS.slice(0, 7), 'G7sus4:8 G7:8'];
const MAIN_B2_MELODY = [...MAIN_B_MELODY.slice(0, 7), 'G5/4 A5/4 B5/4 D6/4'];

/**
 * フィーバー「スターシャワー・ラッシュ」 D major / 140BPM / 32小節
 * 4つ打ち＋16分アルペジオで一気に高揚。メロディは跳躍の多いキラキラしたフレーズ。
 */
const FEVER_A_CHORDS = ['D', 'Bm', 'G', 'A', 'D', 'F#m', 'G', 'A'];
const FEVER_A_MELODY = [
  'F#5/2 A5/2 D6/2 A5/2 F#5/2 A5/2 D6/4',
  'F#6/4 E6/2 D6/2 B5/4 D6/4',
  'B5/2 D6/2 G6/2 D6/2 B5/2 D6/2 G6/4',
  'A6/4 G6/2 F#6/2 E6/8',
  'F#5/2 A5/2 D6/2 A5/2 F#5/2 A5/2 D6/4',
  'A6/4 F#6/2 C#6/2 A5/4 C#6/4',
  'B5/2 D6/2 G6/4 F#6/2 G6/2 B6/4',
  'A6/6 E6/2 C#6/4 E6/4',
];
const FEVER_B_CHORDS = ['Bm', 'G', 'D', 'A', 'G', 'A', 'Bm', 'A7'];
const FEVER_B_MELODY = [
  'D6/4 F#6/4 B6/4 A6/2 F#6/2',
  'G6/4 D6/4 B5/4 D6/4',
  'F#6/2 E6/2 D6/2 E6/2 F#6/4 A6/4',
  'E6/8 C#6/4 A5/4',
  'B5/2 D6/2 G6/2 B6/2 A6/4 G6/4',
  'A5/2 C#6/2 E6/4 C#6/4 A5/4',
  'B5/2 D6/2 F#6/2 B6/2 A6/4 F#6/4',
  'G6/4 E6/4 C#6/4 A5/4',
];

export const SONGS: Record<BgmId, SongDef> = {
  title: {
    id: 'title',
    bpm: 80,
    gain: 1.7,
    sections: {
      A: { chords: TITLE_CHORDS, melody: TITLE_MELODY, lead: 'musicbox', arp: 'broken', pad: true, bass: 'none', drums: 'none', sparkle: 0.25 },
      A2: { chords: TITLE_CHORDS, melody: TITLE_MELODY, lead: 'glock', leadVel: 0.65, arp: 'eighth', pad: true, bass: 'half', drums: 'none', sparkle: 0.4 },
    },
    order: ['A', 'A2'],
  },
  main: {
    id: 'main',
    bpm: 112,
    swing: 0.06,
    sections: {
      A: { chords: MAIN_A_CHORDS, melody: MAIN_A_MELODY, lead: 'musicbox', arp: 'eighth', pad: true, bass: 'half', drums: 'none', sparkle: 0.2 },
      B: { chords: MAIN_B_CHORDS, melody: MAIN_B_MELODY, lead: 'glock', leadVel: 0.7, arp: 'none', pad: true, bass: 'pulse', drums: 'soft', sparkle: 0.3 },
      A2: { chords: MAIN_A_CHORDS, melody: MAIN_A2_MELODY, lead: 'glock', leadVel: 0.7, double: 12, arp: 'eighth', pad: true, bass: 'pulse', drums: 'pop', sparkle: 0.3 },
      B2: { chords: MAIN_B2_CHORDS, melody: MAIN_B2_MELODY, lead: 'musicbox', double: 12, arp: 'sixteenth', pad: true, bass: 'pulse', drums: 'pop', sparkle: 0.5 },
    },
    order: ['A', 'B', 'A2', 'B2'],
  },
  fever: {
    id: 'fever',
    bpm: 140,
    sections: {
      A: { chords: FEVER_A_CHORDS, melody: FEVER_A_MELODY, lead: 'glock', leadVel: 0.75, double: -12, arp: 'sixteenth', pad: true, bass: 'eighth', drums: 'four', sparkle: 0.5 },
      B: { chords: FEVER_B_CHORDS, melody: FEVER_B_MELODY, lead: 'glock', leadVel: 0.75, double: -12, arp: 'sixteenth', pad: true, bass: 'eighth', drums: 'four', sparkle: 0.8 },
      A2: { chords: FEVER_A_CHORDS, melody: FEVER_A_MELODY, lead: 'musicbox', double: -12, arp: 'sixteenth', pad: true, bass: 'eighth', drums: 'four', sparkle: 0.6 },
    },
    order: ['A', 'B', 'A2', 'B'],
  },
};
