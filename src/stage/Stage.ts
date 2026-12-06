import type { PusherParams, StageAPI } from '../core/contracts';
import type { BoardSnapshot, CoinKind, QualityLevel } from '../core/types';

/** STUB: 物理演算・3D描画担当が Three.js + Rapier で実装する */
export class Stage implements StageAPI {
  private container!: HTMLElement;
  async init(container: HTMLElement): Promise<void> {
    this.container = container;
  }
  dropCoin(_xNorm: number, _kind: CoinKind): void {}
  dropItem(_itemId: string): void {}
  setPusher(_p: PusherParams): void {}
  setSideGuard(_level: number): void {}
  setFever(_on: boolean): void {}
  setQuality(_q: QualityLevel): void {}
  getCoinCount(): number { return 0; }
  screenToDropX(clientX: number, _clientY: number): number | null {
    const r = this.container.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * 2 - 1;
  }
  getSnapshot(): BoardSnapshot { return { coins: [], items: [] }; }
  restoreSnapshot(_s: BoardSnapshot): void {}
  fillInitialBoard(): void {}
  setPaused(_p: boolean): void {}
}
