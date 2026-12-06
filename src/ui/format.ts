/**
 * 表示用フォーマッタ（UI専用）。
 * NOTE: 将来 game 側に同等関数ができたらそちらへ寄せる。
 */

const JP_UNITS: Array<[number, string]> = [
  [1e68, '無量大数'],
  [1e64, '不可思議'],
  [1e60, '那由他'],
  [1e56, '阿僧祇'],
  [1e52, '恒河沙'],
  [1e48, '極'],
  [1e44, '載'],
  [1e40, '正'],
  [1e36, '澗'],
  [1e32, '溝'],
  [1e28, '穣'],
  [1e24, '秭'],
  [1e20, '垓'],
  [1e16, '京'],
  [1e12, '兆'],
  [1e8, '億'],
  [1e4, '万'],
];

/** 有効数字4桁程度で切り捨て（表示が実額より多く見えないように） */
function trimSig(v: number): string {
  if (v >= 1000) return String(Math.floor(v));
  if (v >= 100) return (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
  if (v >= 10) return (Math.floor(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
  return (Math.floor(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
}

/**
 * 日本語単位（万/億/兆/京…）で数値を整形する。
 * 1万未満はカンマ区切りの整数、それ以上は有効数字4桁＋単位。
 * 無量大数の1万倍を超えたら指数表記。
 */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '0';
  const neg = n < 0;
  const a = Math.abs(n);
  let s: string;
  if (a < 1e4) {
    s = Math.floor(a).toLocaleString('ja-JP');
  } else if (a >= 1e72) {
    s = a.toExponential(2).replace('e+', 'e');
  } else {
    s = '';
    for (const [u, name] of JP_UNITS) {
      if (a >= u) {
        s = trimSig(a / u) + name;
        break;
      }
    }
  }
  return neg ? '-' + s : s;
}

/** 秒数を「3時間12分」「45秒」などに */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}日${h}時間`;
  if (h > 0) return `${h}時間${m}分`;
  if (m > 0) return `${m}分${sec}秒`;
  return `${sec}秒`;
}

/** フィーバー残り時間用 "12.3" */
export function formatSecShort(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(1);
}
