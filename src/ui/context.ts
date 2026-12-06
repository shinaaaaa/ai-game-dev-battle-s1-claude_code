import type { AudioAPI, GameAPI, StageAPI } from '../core/contracts';
import type { Effects } from './Effects';
import type { ModalHost } from './Modals';

export type PanelId = 'upgrades' | 'missions' | 'collection' | 'diary' | 'profile' | 'settings' | 'credits';

/** パネル実装に渡す共有コンテキスト */
export interface UiCtx {
  game: GameAPI;
  stage: StageAPI;
  audio: AudioAPI;
  modals: ModalHost;
  fx: Effects;
  toast(text: string, icon?: string): void;
  vibrate(ms: number | number[]): void;
  openPanel(id: PanelId, arg?: string): void;
  /** 要素の中心（root座標） */
  centerOf(elm: Element): { x: number; y: number };
  /** キャラ表示の切替などUI側の再レイアウト */
  refreshPrefs(): void;
}
