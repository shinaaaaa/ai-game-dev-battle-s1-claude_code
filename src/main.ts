import './styles/base.css';
import { store } from './core/store';
import { Stage } from './stage/Stage';
import { AudioManager } from './audio/AudioManager';
import { Game } from './game/Game';
import { UI } from './ui/UI';
import { mountDebugPanel } from './debug/DebugPanel';

async function boot() {
  store.load();
  const app = document.getElementById('app')!;
  const stageEl = document.getElementById('stage')!;
  const uiEl = document.getElementById('ui')!;

  const stage = new Stage();
  await stage.init(stageEl);
  // 保存済みの画質設定を反映（未反映だと「かるい」を選んでもリロードで auto に戻っていた）
  stage.setQuality(store.settings.quality);
  const audio = new AudioManager();
  stage.onImpact = (v) => audio.playSe('clink', { volume: 0.25 + 0.75 * v, rate: 0.9 + Math.random() * 0.3 });
  const game = new Game(stage, audio);
  const ui = new UI(uiEl, game, stage, audio);
  ui.mount();
  game.start();
  mountDebugPanel(uiEl, game, stage);

  app.classList.add('ready');
  // デバッグ用にグローバル公開（本番でも害はない。QAが Playwright から操作する）
  (window as any).__game = { game, stage, audio, store };
}

boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#c33;padding:1em">起動に失敗しました: ${String(e)}</pre>`);
});
