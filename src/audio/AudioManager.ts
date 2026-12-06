import type { AudioAPI, BgmId, SeId } from '../core/contracts';
import { bus } from '../core/events';
import { store } from '../core/store';
import { AudioAssetLoader } from './assets';
import { BgmFilePlayer, BgmSequencer, resolveLoopPoints } from './bgm';
import { SE, SE_LIMITS, SE_PRIORITY } from './se';
import { compileSong, SONGS, type CompiledSong } from './songs';
import { makeReverbIR } from './synth';

/**
 * サウンド管理（AudioAPI 実装）。
 *
 * ノード構成:
 *   bgm(曲ごとのGain) ─→ bgmBus ─→ duck ─┐
 *   se ───────────────→ seBus ───────────┼→ master → limiter → destination
 *   voice ────────────→ voiceBus ────────┘
 *   (各 wet 送り) ─→ reverb(Convolver) ─→ master
 *
 * - SE / BGM はすべてプログラム合成（ファイル不要）
 * - public/assets/bgm/<id>.(ogg|mp3) があればそちらを優先（AI 生成 BGM への差し替え用）
 * - ボイスは public/assets/voice/<id>.(ogg|mp3|wav)。存在しなければ静かに無視
 */

type BgmPlayer = BgmSequencer | BgmFilePlayer;

const CROSSFADE_SEC = 1.2;
const MAX_SE_VOICES = 28;
/** ボイス再生中の BGM 音量倍率 */
const DUCK_LEVEL = 0.45;

export class AudioManager implements AudioAPI {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private unlockPromise: Promise<void> | null = null;

  private master!: GainNode;
  private bgmBus!: GainNode;
  private duck!: GainNode;
  private seBus!: GainNode;
  private voiceBus!: GainNode;
  private reverbIn!: GainNode;
  private bgmWet!: GainNode;
  private seWet!: GainNode;
  /** SE 用の短い残響（小部屋）。低負荷モードでは seWet と同じ */
  private seRoom!: AudioNode;
  private seRoomIn: GainNode | null = null;

  private songs = new Map<BgmId, CompiledSong>();
  private currentBgm: BgmPlayer | null = null;
  private currentBgmId: BgmId | null = null;
  /** 未解錠時に要求された BGM（解錠後に再生） */
  private pendingBgm: BgmId | null = null;
  private bgmFiles = new AudioAssetLoader('assets/bgm', ['ogg', 'mp3']);
  private bgmFileChecked = new Set<BgmId>();

  private voices = new AudioAssetLoader('assets/voice', ['ogg', 'mp3', 'wav']);
  private voiceSrc: AudioBufferSourceNode | null = null;
  private voiceToken = 0;
  private lastVoice = { id: '', at: 0 };

  private seActive = 0;
  private seLast = new Map<SeId, number>();
  private seCount = new Map<SeId, number>();

  private lowPower = false;
  private hiddenSuspended = false;

  constructor() {
    if (typeof window === 'undefined') return;
    // UI 側が unlock() を呼び忘れても、最初のユーザー操作で解錠されるように保険をかける
    const auto = () => {
      void this.unlock();
    };
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, auto, opts);
    this.removeAutoUnlock = () => {
      for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.removeEventListener(ev, auto, opts);
    };
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('pagehide', () => this.onVisibility(true));
    bus.on('settings:changed', () => this.applySettings());
    // キャラのセリフ → ボイス（voice 未指定なら lineId をファイル名として使う）
    bus.on('chara:say', (p) => this.playVoice(p.voice ?? p.lineId));
  }

  private removeAutoUnlock: () => void = () => {};

  // ------------------------------------------------------------------ 解錠

  async unlock(): Promise<void> {
    if (this.unlocked && this.ctx?.state === 'running') return;
    if (this.unlockPromise) return this.unlockPromise;
    this.unlockPromise = this.doUnlock().finally(() => {
      this.unlockPromise = null;
    });
    return this.unlockPromise;
  }

  private async doUnlock(): Promise<void> {
    try {
      if (!this.ctx) this.createGraph();
      const ctx = this.ctx!;
      // iOS Safari: ユーザー操作の同期処理内で無音バッファを鳴らすと確実に解錠される
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
      // iOS では resume() が解決しないことがあるため、タイムアウトを付けて次のタップで再試行できるようにする
      if (ctx.state !== 'running') {
        await Promise.race([ctx.resume(), new Promise<void>((r) => setTimeout(r, 800))]);
      }
      if ((ctx.state as string) === 'running') {
        const first = !this.unlocked;
        this.unlocked = true;
        this.removeAutoUnlock();
        if (first) {
          void this.voices.loadManifest();
          if (this.pendingBgm) {
            const id = this.pendingBgm;
            this.pendingBgm = null;
            this.playBgm(id);
          }
        }
      }
    } catch (e) {
      console.warn('[audio] unlock failed', e);
    }
  }

  private createGraph(): void {
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) throw new Error('Web Audio API is not supported');
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const q = store.settings.quality;
    const cores = navigator.hardwareConcurrency ?? 4;
    this.lowPower = q === 'low' || (q === 'auto' && cores <= 2);

    this.master = ctx.createGain();
    // 軽いリミッター（ジャックポット等の重なりで音割れしないように）
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);

    this.bgmBus = ctx.createGain();
    this.duck = ctx.createGain();
    this.bgmBus.connect(this.duck).connect(this.master);
    this.seBus = ctx.createGain();
    this.seBus.connect(this.master);
    this.voiceBus = ctx.createGain();
    this.voiceBus.connect(this.master);

    // リバーブ（低負荷モードでは短いフィードバックディレイで代用）
    this.reverbIn = ctx.createGain();
    if (this.lowPower) {
      const d = ctx.createDelay(1);
      d.delayTime.value = 0.23;
      const fb = ctx.createGain();
      fb.gain.value = 0.32;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3500;
      this.reverbIn.connect(d);
      d.connect(lp).connect(fb).connect(d);
      const outG = ctx.createGain();
      outG.gain.value = 0.6;
      lp.connect(outG).connect(this.master);
    } else {
      const conv = ctx.createConvolver();
      conv.buffer = makeReverbIR(ctx, 2.2, 3, { preDelay: 0.018, damping: 0.6, early: 6 });
      const outG = ctx.createGain();
      outG.gain.value = 0.55;
      this.reverbIn.connect(conv).connect(outG).connect(this.master);
    }
    // BGM / SE の wet はそれぞれの音量設定に追従させる
    this.bgmWet = ctx.createGain();
    this.bgmWet.connect(this.reverbIn);
    this.seWet = ctx.createGain();
    this.seWet.connect(this.reverbIn);
    if (this.lowPower) {
      this.seRoom = this.seWet;
    } else {
      // コインの金属音用の小部屋（0.35 秒・明るめ）。SE 音量に追従させるため seWet の後ろではなく横に置き、
      // 入口のゲインは SE 音量で seWet と一緒に動かす
      const room = ctx.createConvolver();
      room.buffer = makeReverbIR(ctx, 0.35, 2.4, { preDelay: 0.004, damping: 0.3, early: 4, seed: 77 });
      const roomIn = ctx.createGain();
      const roomOut = ctx.createGain();
      roomOut.gain.value = 0.7;
      roomIn.connect(room).connect(roomOut).connect(this.master);
      this.seRoomIn = roomIn;
      this.seRoom = roomIn;
    }

    this.applySettings();
  }

  private onVisibility(forceHidden = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (forceHidden || document.visibilityState === 'hidden') {
      if (ctx.state === 'running') {
        this.hiddenSuspended = true;
        void ctx.suspend().catch(() => {});
      }
    } else if (this.hiddenSuspended && this.unlocked) {
      this.hiddenSuspended = false;
      void ctx.resume().catch(() => {});
    }
  }

  private get ready(): boolean {
    return !!this.ctx && this.unlocked && this.ctx.state === 'running';
  }

  // ------------------------------------------------------------------ 設定

  applySettings(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = store.settings;
    const t = ctx.currentTime;
    const set = (g: GainNode, v: number) => {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(Math.max(0, Math.min(1.5, v)), t, 0.03);
    };
    // 人間の聴感に合わせて二乗カーブ
    const curve = (v: number) => Math.max(0, Math.min(1, v)) ** 2;
    const bgm = s.bgmEnabled ? curve(s.bgmVolume) : 0;
    const se = s.seEnabled ? curve(s.seVolume) : 0;
    const voice = s.voiceEnabled ? curve(s.voiceVolume) : 0;
    set(this.master, curve(s.masterVolume) * 1.6);
    set(this.bgmBus, bgm);
    set(this.bgmWet, bgm);
    set(this.seBus, se);
    set(this.seWet, se);
    if (this.seRoomIn) set(this.seRoomIn, se);
    set(this.voiceBus, voice);
    if (!s.voiceEnabled) this.stopVoice();
    // 画質設定に連動した低負荷モード（'auto' のときは起動時の判定を維持）
    if (s.quality !== 'auto') {
      this.lowPower = s.quality === 'low';
      if (this.currentBgm instanceof BgmSequencer) this.currentBgm.lowPower = this.lowPower;
    }
  }

  // ------------------------------------------------------------------ SE

  playSe(id: SeId, opts?: { volume?: number; rate?: number }): void {
    if (!this.ready) return;
    const s = store.settings;
    if (!s.seEnabled || s.seVolume <= 0 || s.masterVolume <= 0) return;
    const fn = SE[id];
    if (!fn) return;

    const now = performance.now();
    const lim = SE_LIMITS[id];
    const active = this.seCount.get(id) ?? 0;
    if (lim) {
      // 間引き：短時間の連打と、同種の同時発音数を制限
      const last = this.seLast.get(id) ?? -1e9;
      if (now - last < lim.minIntervalMs) return;
      if (active >= lim.maxVoices) return;
    }
    if (this.seActive >= MAX_SE_VOICES && !SE_PRIORITY.has(id)) return;
    this.seLast.set(id, now);

    const ctx = this.ctx!;
    const rate = (opts?.rate ?? 1) * (id === 'clink' || id === 'drop' ? 0.97 + Math.random() * 0.06 : 1);
    try {
      const dur = fn({ ctx, out: this.seBus, wet: this.seWet, room: this.seRoom, t: ctx.currentTime + 0.005, vol: opts?.volume ?? 1, rate });
      this.seActive++;
      this.seCount.set(id, active + 1);
      window.setTimeout(() => {
        this.seActive = Math.max(0, this.seActive - 1);
        this.seCount.set(id, Math.max(0, (this.seCount.get(id) ?? 1) - 1));
      }, dur * 1000);
    } catch (e) {
      console.warn('[audio] se failed', id, e);
    }
  }

  // ------------------------------------------------------------------ BGM

  playBgm(id: BgmId): void {
    if (!this.ready) {
      this.pendingBgm = id;
      return;
    }
    if (this.currentBgmId === id && this.currentBgm) return;
    this.currentBgmId = id;
    const fileBuf = this.bgmFileCache.get(id);
    let next: BgmPlayer;
    if (fileBuf) {
      next = this.makeFilePlayer(id, fileBuf);
    } else {
      next = this.makeSequencer(id);
      this.probeBgmFile(id);
    }
    this.swapBgm(next);
  }

  stopBgm(): void {
    this.pendingBgm = null;
    this.currentBgmId = null;
    if (this.currentBgm) {
      this.currentBgm.stop(0.8);
      this.currentBgm = null;
    }
  }

  private makeSequencer(id: BgmId): BgmSequencer {
    let song = this.songs.get(id);
    if (!song) {
      song = compileSong(SONGS[id]);
      this.songs.set(id, song);
    }
    const seq = new BgmSequencer(this.ctx!, this.bgmBus, this.bgmWet, song);
    seq.lowPower = this.lowPower;
    return seq;
  }

  private swapBgm(next: BgmPlayer): void {
    const prev = this.currentBgm;
    this.currentBgm = next;
    next.start(prev ? CROSSFADE_SEC : 0.6);
    if (prev) prev.stop(CROSSFADE_SEC);
  }

  private bgmFileCache = new Map<BgmId, AudioBuffer>();

  /** 差し替え BGM ファイルがあれば読み込み、再生中ならクロスフェードで切り替える */
  private probeBgmFile(id: BgmId): void {
    if (this.bgmFileChecked.has(id) || !this.ctx) return;
    this.bgmFileChecked.add(id);
    void this.bgmFiles.load(this.ctx, id).then((buf) => {
      if (!buf) return;
      this.bgmFileCache.set(id, buf);
      if (this.currentBgmId === id && this.currentBgm instanceof BgmSequencer && this.ctx) {
        this.swapBgm(this.makeFilePlayer(id, buf));
      }
    });
  }

  /** ファイル版 BGM。manifest.json の loops[id]（秒）があれば loopStart/loopEnd で継ぎ目なくループ */
  private makeFilePlayer(id: BgmId, buf: AudioBuffer): BgmFilePlayer {
    const loops = this.bgmFiles.getManifest()?.loops as Record<string, unknown> | undefined;
    const loop = resolveLoopPoints(loops?.[id], buf.duration);
    return new BgmFilePlayer(this.ctx!, this.bgmBus, buf, id, loop);
  }

  // ------------------------------------------------------------------ ボイス

  playVoice(voiceId: string): void {
    if (!voiceId || !this.ready) return;
    const s = store.settings;
    if (!s.voiceEnabled || s.voiceVolume <= 0) return;
    if (this.voices.knownMissing(voiceId)) return;
    // 同じボイスの二重要求（bus 経由と直接呼び出しの重複など）を無視
    const now = performance.now();
    if (this.lastVoice.id === voiceId && now - this.lastVoice.at < 250) return;
    this.lastVoice = { id: voiceId, at: now };

    const token = ++this.voiceToken;
    const ctx = this.ctx!;
    void this.voices.load(ctx, voiceId).then((buf) => {
      // 読み込み中に別のボイスが要求されたら古い方は捨てる
      if (!buf || token !== this.voiceToken || !this.ready) return;
      this.stopVoice();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.voiceBus);
      const t = ctx.currentTime + 0.01;
      src.start(t);
      this.voiceSrc = src;
      this.setDuck(true);
      src.onended = () => {
        if (this.voiceSrc === src) {
          this.voiceSrc = null;
          this.setDuck(false);
        }
      };
    });
  }

  private stopVoice(): void {
    const v = this.voiceSrc;
    if (!v) return;
    this.voiceSrc = null;
    v.onended = null;
    try {
      v.stop();
    } catch {
      /* noop */
    }
    this.setDuck(false);
  }

  private setDuck(on: boolean): void {
    if (!this.ctx) return;
    const g = this.duck.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(on ? DUCK_LEVEL : 1, t, on ? 0.04 : 0.25);
  }

  // ------------------------------------------------------------------ デバッグ/QA 用

  /** QA（Playwright）向けの状態取得 */
  debugState() {
    return {
      contextState: this.ctx?.state ?? 'none',
      unlocked: this.unlocked,
      bgm: this.currentBgmId,
      bgmKind: this.currentBgm ? (this.currentBgm instanceof BgmFilePlayer ? 'file' : 'synth') : null,
      bgmLoop: this.currentBgm instanceof BgmFilePlayer ? this.currentBgm.loop : null,
      seActive: this.seActive,
      lowPower: this.lowPower,
      sampleRate: this.ctx?.sampleRate ?? 0,
      currentTime: this.ctx?.currentTime ?? 0,
      voicePlaying: !!this.voiceSrc,
    };
  }
}
