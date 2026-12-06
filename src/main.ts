import './styles/base.css';
import { store } from './core/store';
import { StageProxy } from './stage/StageProxy';
import { AudioManager } from './audio/AudioManager';
import { Game } from './game/Game';
import { UI } from './ui/UI';
import { mountDebugPanel } from './debug/DebugPanel';

async function boot() {
  store.load();
  // 盤面（three.js + Rapier WASM, JS の大半を占める）は別チャンクにして、タイトル表示と並行して読み込む
  const stageModule = import('./stage/Stage');
  const app = document.getElementById('app')!;
  const stageEl = document.getElementById('stage')!;
  const uiEl = document.getElementById('ui')!;

  const stage = new StageProxy();
  // 保存済みの画質設定を反映（未反映だと「かるい」を選んでもリロードで auto に戻っていた）
  stage.setQuality(store.settings.quality);
  const audio = new AudioManager();
  stage.onImpact = (v) => audio.playSe('clink', { volume: 0.25 + 0.75 * v, rate: 0.9 + Math.random() * 0.3 });
  // スロット保留・ジャックポットの再開は、UI がタイトルを閉じてから（ui → game.uiStarted()）
  const game = new Game(stage, audio, { waitForUiStart: true });
  const ui = new UI(uiEl, game, stage, audio);
  ui.mount();
  ui.setLoading(true);
  app.classList.add('ready');

  const { Stage } = await stageModule;
  const real = new Stage();
  await real.init(stageEl);
  stage.attach(real);
  game.start();
  ui.setLoading(false);
  mountDebugPanel(uiEl, game, stage);

  // デバッグ用にグローバル公開（本番でも害はない。QAが Playwright から操作する）
  (window as any).__game = { game, stage: real, stageProxy: stage, audio, store, ui };
}

boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#c33;padding:1em">起動に失敗しました: ${String(e)}</pre>`);
});
