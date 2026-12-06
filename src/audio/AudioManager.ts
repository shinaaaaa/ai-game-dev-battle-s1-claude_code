import type { AudioAPI, BgmId, SeId } from '../core/contracts';

/** STUB: アセット/サウンド担当が Web Audio で実装する */
export class AudioManager implements AudioAPI {
  async unlock(): Promise<void> {}
  playSe(_id: SeId, _opts?: { volume?: number; rate?: number }): void {}
  playBgm(_id: BgmId): void {}
  stopBgm(): void {}
  playVoice(_voiceId: string): void {}
  applySettings(): void {}
}
