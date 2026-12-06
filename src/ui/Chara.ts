import { el, assetUrl } from './dom';

import { store } from '../core/store';

/**
 * ミルティ立ち絵の解決・表示（衣装対応）。
 * 探す順：milty_<outfit>_<expr>.webp → .png → milty_<expr>.webp → .png → .svg
 *         → 見つからなければ同じ順で expr=normal → それも無ければ CSS/SVG プレースホルダー。
 * public/assets/chara/manifest.json（ファイル名の配列、または { files: [...] }）があれば
 * それだけを見て決める（404 を出さない）。無い間は Image で存在確認し、結果をキャッシュする。
 */

const resolved = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();
const probed = new Map<string, Promise<boolean>>();

let manifestP: Promise<Set<string> | null> | null = null;
function manifest(): Promise<Set<string> | null> {
  if (!manifestP) {
    manifestP = fetch(assetUrl('assets/chara/manifest.json'), { cache: 'no-cache' })
      .then(async (r) => {
        if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return null;
        const j = await r.json();
        const files: unknown = Array.isArray(j) ? j : j?.files;
        if (!Array.isArray(files)) return null;
        return new Set(files.map((f) => String(f).replace(/^.*\//, '')));
      })
      .catch(() => null);
  }
  return manifestP;
}

function probe(url: string): Promise<boolean> {
  let p = probed.get(url);
  if (!p) {
    p = new Promise((res) => {
      const img = new Image();
      img.onload = () => res(img.naturalWidth > 0);
      img.onerror = () => res(false);
      img.src = url;
    });
    probed.set(url, p);
  }
  return p;
}

function candidates(outfit: string, expr: string): string[] {
  const out: string[] = [];
  if (outfit && outfit !== 'default') out.push(`milty_${outfit}_${expr}.webp`, `milty_${outfit}_${expr}.png`);
  out.push(`milty_${expr}.webp`, `milty_${expr}.png`, `milty_${expr}.svg`);
  return out;
}

async function resolveOne(outfit: string, expr: string): Promise<string | null> {
  const names = candidates(outfit, expr);
  const m = await manifest();
  if (m) {
    const hit = names.find((n) => m.has(n));
    return hit ? assetUrl(`assets/chara/${hit}`) : null;
  }
  for (const n of names) {
    const url = assetUrl(`assets/chara/${n}`);
    if (await probe(url)) return url;
  }
  return null;
}

/** 表情（と衣装）の画像URL。無ければ normal、それも無ければ null */
export function resolveCharaUrl(expr: string, outfit: string = store.data.outfit || 'default'): Promise<string | null> {
  const e = expr || 'normal';
  const key = `${outfit}/${e}`;
  if (resolved.has(key)) return Promise.resolve(resolved.get(key)!);
  let p = pending.get(key);
  if (!p) {
    p = (async () => {
      let url = await resolveOne(outfit, e);
      if (!url && e !== 'normal') url = await resolveCharaUrl('normal', outfit);
      resolved.set(key, url);
      return url;
    })();
    pending.set(key, p);
  }
  return p;
}

/** 画像が無いとき用の、ゆめかわプレースホルダー（自作SVG） */
export function placeholderSvg(expr = 'normal'): string {
  const eyes: Record<string, string> = {
    smile: `<path d="M84 118q8-9 16 0M140 118q8-9 16 0" stroke="#6b4f8f" stroke-width="5" fill="none" stroke-linecap="round"/>`,
    joy: `<path d="M83 120l9-7 9 7M139 120l9-7 9 7" stroke="#6b4f8f" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    wink: `<ellipse cx="92" cy="116" rx="7" ry="10" fill="#6b4f8f"/><circle cx="94" cy="112" r="3" fill="#fff"/><path d="M140 118q8-9 16 0" stroke="#6b4f8f" stroke-width="5" fill="none" stroke-linecap="round"/>`,
    sleepy: `<path d="M84 118h16M140 118h16" stroke="#6b4f8f" stroke-width="5" stroke-linecap="round"/>`,
    sad: `<ellipse cx="92" cy="118" rx="7" ry="9" fill="#6b4f8f"/><ellipse cx="148" cy="118" rx="7" ry="9" fill="#6b4f8f"/><path d="M82 104l16 4M158 104l-16 4" stroke="#6b4f8f" stroke-width="4" stroke-linecap="round"/>`,
    surprise: `<circle cx="92" cy="116" r="9" fill="#6b4f8f"/><circle cx="148" cy="116" r="9" fill="#6b4f8f"/><circle cx="95" cy="112" r="3" fill="#fff"/><circle cx="151" cy="112" r="3" fill="#fff"/>`,
  };
  const mouth: Record<string, string> = {
    joy: `<path d="M110 136q10 12 20 0z" fill="#ff7fa8"/>`,
    surprise: `<ellipse cx="120" cy="140" rx="6" ry="7" fill="#ff7fa8"/>`,
    sad: `<path d="M112 142q8-6 16 0" stroke="#c0568a" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    fever: `<path d="M110 136q10 12 20 0z" fill="#ff7fa8"/>`,
  };
  const defaultEyes = `<ellipse cx="92" cy="116" rx="7" ry="10" fill="#6b4f8f"/><ellipse cx="148" cy="116" rx="7" ry="10" fill="#6b4f8f"/><circle cx="94" cy="112" r="3" fill="#fff"/><circle cx="150" cy="112" r="3" fill="#fff"/>`;
  const e = eyes[expr] ?? defaultEyes;
  const m = mouth[expr] ?? `<path d="M112 137q8 7 16 0" stroke="#c0568a" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 240 300" class="chara-ph" aria-hidden="true">
  <defs>
    <linearGradient id="hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9c8ff"/><stop offset="1" stop-color="#a8ecd9"/></linearGradient>
    <linearGradient id="dress" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc4de"/><stop offset="1" stop-color="#d8c6ff"/></linearGradient>
  </defs>
  <path d="M46 96C10 120 14 210 40 250c10-30 6-60 22-90z" fill="url(#hair)" stroke="#fff" stroke-width="4"/>
  <path d="M194 96c36 24 32 114 6 154-10-30-6-60-22-90z" fill="url(#hair)" stroke="#fff" stroke-width="4"/>
  <path d="M52 300c4-60 30-92 68-92s64 32 68 92z" fill="url(#dress)" stroke="#fff" stroke-width="4"/>
  <path d="M92 216h56l-8 84h-40z" fill="#fff" opacity=".85"/>
  <path d="M120 222l7 8-7 8-7-8z" fill="#ffb7d5"/>
  <circle cx="120" cy="116" r="66" fill="#ffeee6" stroke="#fff" stroke-width="4"/>
  <path d="M54 112c0-46 30-68 66-68s66 22 66 68c-14-14-30-30-36-42-14 18-46 30-96 42z" fill="url(#hair)" stroke="#fff" stroke-width="4"/>
  <path d="M112 50l8-40 8 40z" fill="#fff6c8" stroke="#ffd0e6" stroke-width="3" stroke-linejoin="round"/>
  <path d="M176 64l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#fff3a8" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="80" cy="134" rx="11" ry="6" fill="#ffb7d5" opacity=".7"/>
  <ellipse cx="160" cy="134" rx="11" ry="6" fill="#ffb7d5" opacity=".7"/>
  ${e}${m}
</svg>`;
}

/** 立ち絵要素（img or placeholder）を作って expr を適用 */
export class CharaPortrait {
  readonly el: HTMLElement;
  private img: HTMLImageElement;
  private ph: HTMLElement;
  private token = 0;
  private expr = 'normal';
  /** null = セーブの着用衣装に追従 */
  private outfit: string | null = null;

  constructor(cls = 'chara-portrait', outfit: string | null = null) {
    this.outfit = outfit;
    this.el = el('div', cls);
    this.img = el('img', 'chara-img') as HTMLImageElement;
    this.img.alt = 'ミルティ';
    this.img.draggable = false;
    this.img.hidden = true;
    this.ph = el('div', 'chara-ph-wrap');
    this.el.append(this.ph, this.img);
    this.setExpression('normal');
  }

  /** 衣装を指定（null でセーブの着用衣装に追従）。着せ替えプレビュー用 */
  setOutfit(outfit: string | null): void {
    this.outfit = outfit;
    this.setExpression(this.expr);
  }

  /** 着用衣装が変わったときに呼ぶ（追従モードのものだけ描き直す） */
  refresh(): void {
    this.setExpression(this.expr);
  }

  setExpression(expr: string): void {
    this.expr = expr || 'normal';
    const tok = ++this.token;
    const outfit = this.outfit ?? (store.data.outfit || 'default');
    this.el.dataset.outfit = outfit;
    void resolveCharaUrl(this.expr, outfit).then((url) => {
      if (tok !== this.token) return;
      // 衣装の画像がまだ無い間は、いつもの立ち絵を色相だけ変えて仮表示する
      const tint = outfit !== 'default' && !(url ?? '').includes(`milty_${outfit}_`);
      this.el.classList.toggle('outfit-tint', tint);
      if (tint) {
        let h = 0;
        for (const ch of outfit) h = (h * 31 + ch.charCodeAt(0)) % 360;
        this.el.style.setProperty('--tint', `${40 + (h % 280)}deg`);
      }
      if (url) {
        this.img.src = url;
        this.img.hidden = false;
        this.ph.hidden = true;
      } else {
        this.ph.innerHTML = placeholderSvg(expr);
        this.ph.hidden = false;
        this.img.hidden = true;
      }
    });
  }
}
