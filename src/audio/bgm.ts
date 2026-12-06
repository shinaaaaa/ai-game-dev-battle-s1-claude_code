import { bell, mtof, noise, tone } from './synth';
import type { CompiledSong, NoteEvent } from './songs';

/**
 * Web Audio の先読みスケジューラ（"A Tale of Two Clocks" 方式）。
 * setInterval で 25ms ごとに起き、AudioContext の時計で 0.2 秒先までのノートを予約する。
 * 1 曲 = 1 インスタンス。クロスフェードのため複数同時に存在できる。
 */
export class BgmSequencer {
  readonly out: GainNode;
  /** リバーブ送り（曲ごとのフェードに追従させるため個別に持つ） */
  private wet: GainNode;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private readonly stepDur: number;
  private stopped = false;
  /** 低負荷モード（アルペジオ間引き・パッド簡略化） */
  lowPower = false;

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
    wetDest: AudioNode,
    private song: CompiledSong,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.wet.connect(wetDest);
    this.stepDur = 60 / song.bpm / 4;
  }

  get id() {
    return this.song.id;
  }

  /** フェードインしながら開始 */
  start(fadeSec: number, volume = 1): void {
    const t = this.ctx.currentTime;
    for (const g of [this.out.gain, this.wet.gain]) powerFade(g, t, fadeSec, 0, volume * this.song.gain);
    this.nextTime = t + 0.08;
    this.step = 0;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  /** フェードアウトして停止。ノードは自動で切断 */
  stop(fadeSec: number): void {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    for (const g of [this.out.gain, this.wet.gain]) powerFade(g, t, fadeSec, g.value, 0);
    window.setTimeout(() => {
      if (this.timer !== null) window.clearInterval(this.timer);
      this.timer = null;
      try {
        this.out.disconnect();
        this.wet.disconnect();
      } catch {
        /* noop */
      }
    }, (fadeSec + 0.4) * 1000);
  }

  private tick(): void {
    if (this.stopped && this.timer === null) return;
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // タブ復帰などで大きく遅れた場合は、溜まった分を一気に鳴らさず現在時刻から再開
    if (this.nextTime < now - 0.1) this.nextTime = now + 0.05;
    const ahead = now + 0.2;
    while (this.nextTime < ahead) {
      this.scheduleStep(this.step, this.nextTime);
      // スウィング：8分の裏（16分ステップ 2,6,10,14）を少し遅らせる
      const swing = this.song.swing;
      const sw = swing ? (this.step % 4 === 1 ? swing : this.step % 4 === 2 ? -swing : 0) : 0;
      this.nextTime += this.stepDur * (1 + sw);
      this.step = (this.step + 1) % this.song.totalSteps;
    }
  }

  private scheduleStep(step: number, t: number): void {
    const evs = this.song.steps[step];
    for (const e of evs) this.play(e, t);
    if (step % 16 === 0) {
      const p = this.song.sparkle[(step / 16) | 0] ?? 0;
      if (p > 0 && Math.random() < p) this.sparkle(t);
    }
  }

  private play(e: NoteEvent, t: number): void {
    const ctx = this.ctx;
    const out = this.out;
    const wet = this.wet;
    const sd = this.stepDur;
    switch (e.inst) {
      case 'musicbox': {
        // オルゴール：やや低い FM 比で丸く、長く鳴り残る
        const f = mtof(e.midi);
        const ring = Math.max(0.9, e.dur * sd * 1.6);
        // 本体は少しデチューンした 2 本で櫛の歯のうなりを出す。リバーブ側は 1 オクターブ上の倍音をわずかに
        bell(ctx, out, t, f, ring, 0.1 * e.vel, { ratio: 3.0, index: 1.1, shimmer: this.lowPower ? 0 : 5 });
        bell(ctx, wet, t, f, ring * 0.8, 0.05 * e.vel, { ratio: 3.0, index: 0.6 });
        if (!this.lowPower) bell(ctx, wet, t + 0.003, f * 2, ring * 0.45, 0.018 * e.vel, { ratio: 1.41, index: 0.4 });
        break;
      }
      case 'glock': {
        const f = mtof(e.midi);
        const ring = Math.max(0.6, e.dur * sd * 1.3);
        bell(ctx, out, t, f, ring, 0.09 * e.vel, { ratio: 3.5, index: 1.8, shimmer: this.lowPower ? 0 : -4 });
        bell(ctx, wet, t, f, ring, 0.05 * e.vel, { ratio: 3.5, index: 0.8 });
        break;
      }
      case 'arp': {
        if (this.lowPower && e.dur <= 1 && Math.random() < 0.5) break;
        const pan = ((e.midi % 7) / 3 - 1) * 0.5;
        bell(ctx, Math.random() < 0.5 ? out : wet, t, mtof(e.midi), Math.max(0.25, e.dur * sd * 1.5), 0.06 * e.vel, { ratio: 2, index: 0.7, pan });
        break;
      }
      case 'pad':
        this.pad(e.notes ?? [], t, e.dur * sd, e.vel);
        break;
      case 'bass': {
        const f = mtof(e.midi);
        const d = e.dur * sd;
        tone(ctx, out, t, f, d, 0.16 * e.vel, { type: 'sine', attack: 0.008 });
        if (!this.lowPower) tone(ctx, out, t, f * 2, d * 0.6, 0.03 * e.vel, { type: 'triangle', attack: 0.008 });
        break;
      }
      case 'kick':
        // やさしいキック：低すぎないサインのピッチドロップ
        tone(ctx, out, t, 150, 0.14, 0.24 * e.vel, { glideTo: 48, glideTime: 0.11, attack: 0.002 });
        break;
      case 'snap':
        // フィンガースナップ風（バンドパスノイズ＋ほんの少しの胴鳴り）
        noise(ctx, wet, t, 0.07, 0.1 * e.vel, { filter: 'bandpass', freq: 2200, q: 1.4 });
        noise(ctx, out, t, 0.05, 0.08 * e.vel, { filter: 'bandpass', freq: 3200, q: 2 });
        break;
      case 'hat':
        noise(ctx, out, t, 0.035, 0.06 * e.vel, { filter: 'highpass', freq: 8500 });
        break;
      case 'sparkle':
        this.sparkle(t);
        break;
    }
  }

  /** やわらかいパッド：三角波＋左右に振ったデチューンのノコギリ波 2 本（コーラス感）を 1 つのローパスに通す */
  private pad(notes: number[], t: number, dur: number, vel: number): void {
    if (!notes.length) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1500, t + Math.min(dur, 1.5));
    f.Q.value = 0.3;
    const peak = (0.05 * vel) / Math.sqrt(notes.length);
    const atk = Math.min(0.4, dur * 0.4);
    const rel = 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + Math.max(atk, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
    f.connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    const end = t + dur + rel + 0.05;
    for (const n of notes) {
      const fr = mtof(n);
      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.value = fr;
      o1.connect(f);
      o1.start(t);
      o1.stop(end);
      if (!this.lowPower) {
        for (const side of [-1, 1]) {
          const o2 = ctx.createOscillator();
          o2.type = 'sawtooth';
          o2.frequency.value = fr;
          o2.detune.value = side * (6 + (n % 3));
          const og = ctx.createGain();
          og.gain.value = 0.22;
          let tail: AudioNode = og;
          if (ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = side * 0.45;
            og.connect(p);
            tail = p;
          }
          o2.connect(og);
          tail.connect(f);
          o2.start(t);
          o2.stop(end);
        }
      }
    }
  }

  /** 小節頭のランダムなキラキラ（ペンタトニックの高音 2〜3 粒） */
  private sparkle(t: number): void {
    const pent = [0, 2, 4, 7, 9];
    const n = 2 + ((Math.random() * 2) | 0);
    const key = this.song.id === 'fever' ? 86 : this.song.id === 'title' ? 89 : 84; // D / F / C
    for (let i = 0; i < n; i++) {
      const m = key + pent[(Math.random() * 5) | 0] + (Math.random() < 0.4 ? 12 : 0);
      bell(this.ctx, this.wet, t + i * this.stepDur * (1 + Math.random()), mtof(m), 0.4, 0.035, { ratio: 3.5, index: 1.2, pan: Math.random() * 1.6 - 0.8 });
    }
  }
}

export interface LoopPoints {
  /** 秒。AudioBufferSourceNode.loopStart */
  start: number;
  /** 秒。AudioBufferSourceNode.loopEnd */
  end: number;
}

/**
 * manifest.json の loops[id] を検証してループ点にする。
 * 不正値（範囲外・短すぎ）は null（＝バッファ全体をループ）。
 */
export function resolveLoopPoints(raw: unknown, duration: number): LoopPoints | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { start?: unknown; end?: unknown };
  const start = Number(r.start);
  const end = Number(r.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start || end - start < 4) return null;
  // デコード後の長さはエンコーダの都合で数ms ずれることがあるので少しだけ許容
  if (end > duration + 0.05) return null;
  return { start, end: Math.min(end, duration) };
}

/**
 * ほぼ等パワーのフェード（中点で 0.7 倍＝-3dB）。setValueCurveAtTime は他のイベントと重なると
 * 例外になり、Firefox には cancelAndHoldAtTime が無いため、直線ランプ 2 本で近似する。
 */
export function powerFade(g: AudioParam, t: number, dur: number, from: number, to: number): void {
  const d = Math.max(0.01, dur);
  const mid = to > from ? from + (to - from) * 0.7 : to + (from - to) * 0.7;
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(0.0001, from), t);
  g.linearRampToValueAtTime(mid, t + d / 2);
  g.linearRampToValueAtTime(to, t + d);
}

/**
 * 音声ファイル版 BGM（public/assets/bgm/<id>.(ogg|mp3)）のループ再生。
 * - manifest の loops があれば loopStart/loopEnd で継ぎ目なくループ（イントロは最初の 1 回だけ）
 * - フェードはほぼ等パワー（powerFade）
 */
export class BgmFilePlayer {
  readonly out: GainNode;
  private src: AudioBufferSourceNode;
  private stopped = false;
  private started = false;
  readonly loop: LoopPoints | null;
  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
    buffer: AudioBuffer,
    readonly id: string,
    loop: LoopPoints | null = null,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.src = ctx.createBufferSource();
    this.src.buffer = buffer;
    this.src.loop = true;
    this.loop = loop;
    if (loop) {
      this.src.loopStart = loop.start;
      this.src.loopEnd = loop.end;
    }
    this.src.connect(this.out);
  }
  start(fadeSec: number, volume = 1): void {
    if (this.started) return;
    this.started = true;
    const t = this.ctx.currentTime;
    powerFade(this.out.gain, t, fadeSec, 0, volume);
    this.src.start(t);
  }
  stop(fadeSec: number): void {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    const d = Math.max(0.01, fadeSec);
    powerFade(this.out.gain, t, d, this.out.gain.value, 0);
    try {
      if (this.started) this.src.stop(t + d + 0.05);
    } catch {
      /* noop */
    }
    window.setTimeout(() => {
      try {
        this.out.disconnect();
      } catch {
        /* noop */
      }
    }, (d + 0.3) * 1000);
  }
}
