/**
 * Web Audio の軽量シンセ部品。
 * すべて「その場で生成 → stop() 予約 → ended で自動 GC」の使い捨てノードで構成し、
 * 常駐ノードを増やさない（モバイルの CPU 負荷対策）。
 */

export const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C#5" / "Bb4" / "E6" → MIDI ノート番号 */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`bad note: ${name}`);
  let n = NOTE_INDEX[m[1]];
  if (m[2] === '#') n += 1;
  else if (m[2] === 'b') n -= 1;
  return n + (parseInt(m[3], 10) + 1) * 12;
}

/** 共有ホワイトノイズバッファ（1秒）。毎回生成しない */
const noiseCache: WeakMap<BaseAudioContext, AudioBuffer> = new WeakMap();
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

export interface ReverbOpts {
  /** プリディレイ（秒） */
  preDelay?: number;
  /** 高域の減衰（0..1。大きいほど残響の後半が暗くなる＝実際の部屋に近い） */
  damping?: number;
  /** 初期反射の本数（0 で無し） */
  early?: number;
  /** 乱数シード（テストで同じ IR を作るため） */
  seed?: number;
}

/** 決定的な疑似乱数（mulberry32） */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * リバーブ用のインパルス応答（ステレオ）。
 * 初期反射（左右で違う時刻の数本のタップ）＋ 指数減衰ノイズの後部残響。
 * 後部残響は 1 次ローパスの係数を時間とともに強めて「高域ほど早く消える」ようにする。
 * 左右は別系列の乱数で、広がりのある（相関の低い）残響になる。
 */
export function makeReverbIR(ctx: BaseAudioContext, seconds = 1.8, decay = 3.2, o: ReverbOpts = {}): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const ir = ctx.createBuffer(2, len, sr);
  const pre = Math.floor(sr * (o.preDelay ?? 0.012));
  const damping = Math.max(0, Math.min(0.98, o.damping ?? 0.55));
  const early = o.early ?? 6;
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    const r = rng((o.seed ?? 0x5eed) + ch * 7919);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // プリディレイ後になめらかに立ち上がる
      const fadeIn = i < pre ? 0 : Math.min(1, (i - pre) / (sr * 0.008));
      const n = r() * 2 - 1;
      // 時間とともにローパスを強める（a: 0 → damping）
      const a = damping * Math.min(1, t * 2.2);
      lp = lp * a + n * (1 - a);
      // ローパスで落ちた音量を補う
      const comp = 1 / Math.sqrt(Math.max(0.05, (1 - a) / (1 + a)));
      d[i] = lp * comp * Math.pow(1 - t, decay) * fadeIn * 0.6;
    }
    // 初期反射：5〜45ms に減衰していくタップ（左右で時刻と極性を変える）
    for (let k = 0; k < early; k++) {
      const at = Math.floor(sr * (0.005 + 0.04 * ((k + r() * 0.8) / Math.max(1, early))));
      if (at >= len) continue;
      d[at] += (r() < 0.5 ? -1 : 1) * 0.5 * Math.pow(0.72, k);
    }
  }
  return ir;
}

/** ADSR 風の簡易エンベロープ（attack → exp decay）。peak<=0 の時は無音 */
function env(g: GainNode, t: number, peak: number, attack: number, dur: number): void {
  const p = Math.max(0.0001, peak);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(p, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
}

export interface BellOpts {
  /** モジュレータ周波数比（3.5=グロッケン, 2=オルゴール寄り, 1.4=ガラス風） */
  ratio?: number;
  /** FM の深さ（倍音の量） */
  index?: number;
  attack?: number;
  /** パン -1..1 */
  pan?: number;
  /** 2 本目のキャリアのデチューン（cent）。0 なら 1 本。わずかなうねりで音が太く・きらめく */
  shimmer?: number;
}

/**
 * FM ベル（オルゴール/グロッケン/チャリン）。2オシレータのみの軽量実装。
 * 戻り値はキャリア（ended 監視用）。
 */
export function bell(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  freq: number,
  dur: number,
  vol: number,
  o: BellOpts = {},
): OscillatorNode {
  const ratio = o.ratio ?? 3.5;
  const index = o.index ?? 1.6;
  const attack = o.attack ?? 0.002;
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const g = ctx.createGain();
  car.type = 'sine';
  mod.type = 'sine';
  car.frequency.setValueAtTime(freq, t);
  mod.frequency.setValueAtTime(freq * ratio, t);
  // 打鍵直後だけ倍音が多く、すぐ丸いサインに戻る＝ベルらしさ
  modGain.gain.setValueAtTime(freq * index, t);
  modGain.gain.exponentialRampToValueAtTime(Math.max(0.01, freq * 0.02), t + Math.min(dur, 0.35));
  mod.connect(modGain).connect(car.frequency);
  env(g, t, vol, attack, dur);
  let tail: AudioNode = g;
  if (o.pan && (ctx as AudioContext).createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan));
    g.connect(p);
    tail = p;
  }
  car.connect(g);
  tail.connect(out);
  const end = t + attack + dur + 0.02;
  car.start(t);
  mod.start(t);
  car.stop(end);
  mod.stop(end);
  if (o.shimmer) {
    // 同じモジュレータを共有した 2 本目のキャリア（オシレータ 1 本の追加だけで済む）
    const car2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    car2.frequency.setValueAtTime(freq, t);
    car2.detune.setValueAtTime(o.shimmer, t);
    modGain.connect(car2.frequency);
    g2.gain.value = 0.55;
    car2.connect(g2).connect(g);
    car2.start(t);
    car2.stop(end);
  }
  return car;
}

/** 小さな金属板（コイン）の固有振動の比。円板の自由振動モード (2,0),(0,1),(3,0),(1,1),(4,0),(2,1) に近い非整数倍 */
export const COIN_PARTIALS: readonly number[] = [1, 1.73, 2.33, 3.03, 3.91, 4.67];

export interface MetalOpts {
  /** 基本周波数に対する部分音の比（非整数倍＝金属らしさ） */
  ratios?: readonly number[];
  /** 部分音ごとの相対音量（省略時は 1/√(i+1)） */
  amps?: readonly number[];
  /** 高い部分音ほど早く消える度合い（減衰時間 ∝ ratio^-tilt） */
  tilt?: number;
  /** 部分音ごとのランダムなずれ（比の割合、毎回少し違う響きにする） */
  jitter?: number;
  /** 打撃のクリック（ハイパスノイズ）の音量。0 で無し */
  click?: number;
  pan?: number;
  /** 乱数（テスト用に差し替え可能） */
  random?: () => number;
}

/**
 * 金属の打撃音（コインのチャリン・カチン）。非整数倍の正弦波を部分音ごとに違う速さで減衰させ、
 * 打撃の瞬間だけ短いノイズを足す。FM ベルより「硬い金属」に聞こえる。
 * 戻り値は最も長く鳴る部分音のオシレータ。
 */
export function metal(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  freq: number,
  dur: number,
  vol: number,
  o: MetalOpts = {},
): OscillatorNode {
  const ratios = o.ratios ?? COIN_PARTIALS;
  const tilt = o.tilt ?? 0.7;
  const jitter = o.jitter ?? 0.012;
  const rand = o.random ?? Math.random;
  const nyq = ctx.sampleRate * 0.45;
  const bus = ctx.createGain();
  bus.gain.value = 1;
  let tail: AudioNode = bus;
  if (o.pan && (ctx as AudioContext).createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan));
    bus.connect(p);
    tail = p;
  }
  tail.connect(out);
  let first: OscillatorNode | null = null;
  let norm = 0;
  ratios.forEach((_, i) => (norm += o.amps?.[i] ?? 1 / Math.sqrt(i + 1)));
  ratios.forEach((r, i) => {
    const f = freq * r * (1 + (rand() * 2 - 1) * jitter);
    if (f >= nyq) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t);
    const d = dur * Math.pow(r, -tilt);
    const a = ((o.amps?.[i] ?? 1 / Math.sqrt(i + 1)) / norm) * vol;
    env(g, t, a, 0.0008, d);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + d + 0.02);
    if (!first) first = osc;
  });
  if (o.click) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = Math.min(nyq, freq * 2.5);
    const g = ctx.createGain();
    env(g, t, o.click * vol, 0.0005, 0.006);
    src.connect(f).connect(g).connect(bus);
    src.start(t, rand() * 0.5);
    src.stop(t + 0.03);
  }
  return first ?? tone(ctx, out, t, freq, dur, 0, {});
}

export interface ToneOpts {
  type?: OscillatorType;
  attack?: number;
  /** 終端周波数（グライド） */
  glideTo?: number;
  glideTime?: number;
  /** ビブラート（Hz, 深さcent） */
  vibRate?: number;
  vibDepth?: number;
  /** ローパス（Hz） */
  lowpass?: number;
  pan?: number;
  detune?: number;
}

/** 汎用オシレータ1音 */
export function tone(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  freq: number,
  dur: number,
  vol: number,
  o: ToneOpts = {},
): OscillatorNode {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.detune) osc.detune.setValueAtTime(o.detune, t);
  if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo, t + (o.glideTime ?? dur));
  let lfo: OscillatorNode | null = null;
  if (o.vibRate && o.vibDepth) {
    lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = o.vibRate;
    lg.gain.value = o.vibDepth;
    lfo.connect(lg).connect(osc.detune);
  }
  const attack = o.attack ?? 0.005;
  env(g, t, vol, attack, dur);
  let node: AudioNode = osc;
  if (o.lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lowpass;
    f.Q.value = 0.5;
    osc.connect(f);
    node = f;
  }
  node.connect(g);
  let tail: AudioNode = g;
  if (o.pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = o.pan;
    g.connect(p);
    tail = p;
  }
  tail.connect(out);
  const end = t + attack + dur + 0.02;
  osc.start(t);
  osc.stop(end);
  if (lfo) {
    lfo.start(t);
    lfo.stop(end);
  }
  return osc;
}

export interface NoiseOpts {
  filter?: BiquadFilterType;
  freq?: number;
  freqTo?: number;
  q?: number;
  attack?: number;
  pan?: number;
}

/** フィルタ付きノイズバースト（ハイハット・シャララ・ウーッシュ） */
export function noise(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  dur: number,
  vol: number,
  o: NoiseOpts = {},
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  // 毎回違うオフセットから読む（同じ質感の繰り返しを避ける）
  const offset = Math.random() * 0.5;
  const f = ctx.createBiquadFilter();
  f.type = o.filter ?? 'highpass';
  f.frequency.setValueAtTime(o.freq ?? 7000, t);
  if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
  f.Q.value = o.q ?? 0.7;
  const g = ctx.createGain();
  env(g, t, vol, o.attack ?? 0.002, dur);
  src.connect(f).connect(g);
  let tail: AudioNode = g;
  if (o.pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = o.pan;
    g.connect(p);
    tail = p;
  }
  tail.connect(out);
  src.loop = true;
  src.start(t, offset);
  src.stop(t + (o.attack ?? 0.002) + dur + 0.05);
  return src;
}
