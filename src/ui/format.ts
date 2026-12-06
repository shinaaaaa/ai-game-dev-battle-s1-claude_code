/**
 * 表示用フォーマッタ。数値・時間は game 側（src/game/format.ts）に一本化し、ここでは再 export のみ。
 */
export { formatNumber, formatMult, formatPercent, formatDuration } from '../game/format';

/** フィーバー残り時間用 "12.3" */
export function formatSecShort(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(1);
}
