import type { ChuckerParams, PusherParams, StageAPI } from '../core/contracts';
import { store } from '../core/store';
import type { BoardSnapshot, CoinKind, QualityLevel } from '../core/types';

/**
 * 本物の Stage（three.js + Rapier WASM, 数MB）を dynamic import で後から読み込むための代理。
 * - このファイルは three / Rapier を import しない（初期チャンクに入れるため）。
 * - attach() までは設定値だけ覚えておき、attach 時にまとめて反映する。
 * - attach 前の getSnapshot() は保存済みの盤面を返す（読み込み中のリロードで盤面を消さないため）。
 */
export class StageProxy implements StageAPI {
  private real: StageAPI | null = null;
  private pusher: PusherParams | null = null;
  private guard: number | null = null;
  private fever = false;
  private quality: QualityLevel | null = null;
  private paused = false;
  private impact: ((intensity: number) => void) | undefined;

  get ready(): boolean {
    return this.real !== null;
  }

  /** 読み込み済みの本物の Stage を差し込む（init 済みであること） */
  attach(real: StageAPI): void {
    this.real = real;
    real.onImpact = this.impact;
    if (this.quality) real.setQuality(this.quality);
    if (this.pusher) real.setPusher(this.pusher);
    if (this.guard !== null) real.setSideGuard(this.guard);
    if (this.fever) real.setFever(true);
    if (this.chucker) real.setChucker(this.chucker);
    if (this.paused) real.setPaused(true);
  }

  get onImpact(): ((intensity: number) => void) | undefined {
    return this.impact;
  }
  set onImpact(f: ((intensity: number) => void) | undefined) {
    this.impact = f;
    if (this.real) this.real.onImpact = f;
  }

  async init(): Promise<void> {
    /* 本物の Stage は main.ts が init してから attach する */
  }
  dropCoin(xNorm: number, kind: CoinKind): void {
    this.real?.dropCoin(xNorm, kind);
  }
  dropItem(itemId: string): void {
    this.real?.dropItem(itemId);
  }
  setPusher(params: PusherParams): void {
    this.pusher = { ...params };
    this.real?.setPusher(params);
  }
  private chucker: ChuckerParams | null = null;
  setChucker(params: ChuckerParams): void {
    this.chucker = params;
    this.real?.setChucker(params);
  }
  payout(count: number, kind?: CoinKind): void {
    this.real?.payout(count, kind);
  }
  setSideGuard(level: number): void {
    this.guard = level;
    this.real?.setSideGuard(level);
  }
  setFever(on: boolean): void {
    this.fever = on;
    this.real?.setFever(on);
  }
  setQuality(q: QualityLevel): void {
    this.quality = q;
    this.real?.setQuality(q);
  }
  getCoinCount(): number {
    return this.real?.getCoinCount() ?? 0;
  }
  screenToDropX(clientX: number, clientY: number): number | null {
    return this.real ? this.real.screenToDropX(clientX, clientY) : null;
  }
  getSnapshot(): BoardSnapshot {
    if (this.real) return this.real.getSnapshot();
    return store.data.board ?? { coins: [], items: [] };
  }
  restoreSnapshot(s: BoardSnapshot): void {
    this.real?.restoreSnapshot(s);
  }
  fillInitialBoard(): void {
    this.real?.fillInitialBoard();
  }
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.real?.setPaused(paused);
  }
  pickBackdrop(clientX: number, clientY: number): string | null {
    return this.real ? this.real.pickBackdrop(clientX, clientY) : null;
  }
}
