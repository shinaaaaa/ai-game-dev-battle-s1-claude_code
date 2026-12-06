import type { AudioAPI, GameAPI, StageAPI, UpgradeView } from '../core/contracts';
import { bus } from '../core/events';
import { store } from '../core/store';

/** STUB: コアロジック担当が経済・アップグレード・フィーバー等を実装する */
export class Game implements GameAPI {
  constructor(private stage: StageAPI, private audio: AudioAPI) {}

  start(): void {}

  requestDrop(xNorm: number): void {
    const d = store.data;
    if (d.coins <= 0) return;
    d.coins -= 1;
    this.stage.dropCoin(xNorm, 'dream');
    this.audio.playSe('drop');
    bus.emit('state:changed', {});
  }
  triggerFever(): boolean { return false; }
  getUpgrades(): UpgradeView[] { return []; }
  buyUpgrade(_id: string): boolean { return false; }
  getRebirthPreview() { return { available: false, shards: 0, requirement: '' }; }
  rebirth(): boolean { return false; }
  talkToChara(): void {}
  getDerived() {
    return { coinValue: 1, autoDropPerSec: 0, specialRate: 0, feverReady: false, inFever: false, feverRemainMs: 0 };
  }
  save(): void { store.save(); }
  resetAll(): void { store.reset(); }
  debug = {
    addCoins: (n: number) => { store.data.coins += n; bus.emit('state:changed', {}); },
    addShards: (_n: number) => {},
    forceFever: () => {},
    forceRoulette: () => {},
    unlockAll: () => {},
    dropSpecial: (_k: import('../core/types').CoinKind) => {},
    setTimeSkip: (_s: number) => {},
    maxAffection: () => {},
  };
}
