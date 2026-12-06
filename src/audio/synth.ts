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

/** 減衰リバーブ用のインパルス応答（ノイズ×指数減衰、ステレオ） */
export function makeReverbIR(ctx: BaseAudioContext, seconds = 1.8, decay = 3.2): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // 立ち上がりを少し遅らせて“ふわっ”とした広がりに
      const pre = Math.min(1, i / (ctx.sampleRate * 0.012));
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * pre;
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
  return car;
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
