/**
 * 数値表示ユーティリティ（UI担当も利用）。
 * 日本語の命数法（万・億・兆・京・垓…）で短縮し、極を超えたら指数表記にする。
 *
 *   formatNumber(1234)        -> "1,234"
 *   formatNumber(12345)       -> "1.234万"
 *   formatNumber(123456789)   -> "1.234億"
 *   formatNumber(1.5e60)      -> "1.50e60"
 */

const UNITS: ReadonlyArray<[number, string]> = [
  [1e48, '極'],
  [1e44, '載'],
  [1e40, '正'],
  [1e36, '澗'],
  [1e32, '溝'],
  [1e28, '穣'],
  [1e24, '𥝱'],
  [1e20, '垓'],
  [1e16, '京'],
  [1e12, '兆'],
  [1e8, '億'],
  [1e4, '万'],
];

/** 指数表記に切り替える境界（極の1万倍） */
const EXP_LIMIT = 1e52;

function withCommas(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 有効数字 digits 桁で切り捨て（「9999.9万」が「1.000億」に化けないように丸めではなく切り捨て） */
function truncSig(v: number, digits: number): string {
  if (v <= 0) return '0';
  const intDigits = Math.floor(Math.log10(v)) + 1;
  const decimals = Math.max(0, digits - intDigits);
  const p = Math.pow(10, decimals);
  // 浮動小数誤差対策に微小量を足す
  const t = Math.floor(v * p + 1e-9) / p;
  let s = t.toFixed(decimals);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

export function formatNumber(n: number, sigDigits = 4): string {
  if (Number.isNaN(n)) return '0';
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '-∞';
  if (n < 0) return '-' + formatNumber(-n, sigDigits);
  if (n < 1e4) {
    if (n < 10 && !Number.isInteger(n)) {
      // 小さい小数（倍率など）は小数1桁まで
      const t = Math.floor(n * 10 + 1e-9) / 10;
      return Number.isInteger(t) ? String(t) : t.toFixed(1);
    }
    return withCommas(String(Math.floor(n)));
  }
  if (n >= EXP_LIMIT) {
    const exp = Math.floor(Math.log10(n));
    let mant = n / Math.pow(10, exp);
    // 浮動小数誤差で 10.0 になるのを防ぐ
    if (mant >= 10) mant = 9.99;
    return `${(Math.floor(mant * 100) / 100).toFixed(2)}e${exp}`;
  }
  for (const [base, unit] of UNITS) {
    if (n >= base) return truncSig(n / base, sigDigits) + unit;
  }
  return withCommas(String(Math.floor(n)));
}

/** 倍率表示 "x1.5" / "x12" / "x1.234万" */
export function formatMult(m: number): string {
  if (m < 100) {
    const t = Math.round(m * 100) / 100;
    return 'x' + (Number.isInteger(t) ? String(t) : t.toFixed(t * 10 === Math.round(t * 10) ? 1 : 2));
  }
  return 'x' + formatNumber(m);
}

/** 割合表示 "12.5%" */
export function formatPercent(r: number): string {
  const p = r * 100;
  const t = Math.round(p * 10) / 10;
  return (Number.isInteger(t) ? String(t) : t.toFixed(1)) + '%';
}

/** 秒数を「3時間12分」「45秒」などに */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
  if (m > 0) return sec > 0 && m < 10 ? `${m}分${sec}秒` : `${m}分`;
  return `${sec}秒`;
}
