import type { AudioAPI, GameAPI, StageAPI } from '../core/contracts';
import { bus } from '../core/events';
import { store } from '../core/store';

/** STUB: UI・エフェクト担当が HUD / モーダル / キャラ表示を実装する */
export class UI {
  constructor(private root: HTMLElement, private game: GameAPI, private stage: StageAPI, private audio: AudioAPI) {}

  mount(): void {
    const hud = document.createElement('div');
    hud.className = 'hud-stub';
    this.root.appendChild(hud);
    const render = () => (hud.textContent = `ゆめコイン: ${store.data.coins}`);
    bus.on('state:changed', render);
    render();
    this.root.addEventListener('pointerdown', (e) => {
      void this.audio.unlock();
      const x = this.stage.screenToDropX(e.clientX, e.clientY);
      if (x !== null) this.game.requestDrop(x);
    });
  }
}
