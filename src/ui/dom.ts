/** 小さなDOMヘルパー */

type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return e;
}

export function button(cls: string, label: string, ariaLabel?: string): HTMLButtonElement {
  const b = el('button', cls);
  b.type = 'button';
  if (label) b.innerHTML = label;
  if (ariaLabel) b.setAttribute('aria-label', ariaLabel);
  return b;
}

/** アイコン（絵文字 or 画像パス）を描画 */
export function iconNode(icon: string, cls = 'ico'): HTMLElement {
  const isImg = /\.(png|svg|webp|jpg|jpeg|gif)$/i.test(icon) || icon.includes('/');
  if (isImg) {
    const img = el('img', cls) as HTMLImageElement;
    img.src = icon.startsWith('http') || icon.startsWith('/') ? icon : import.meta.env.BASE_URL + icon.replace(/^\.?\//, '');
    img.alt = '';
    img.draggable = false;
    return img;
  }
  const s = el('span', cls, icon || '✦');
  s.setAttribute('aria-hidden', 'true');
  return s;
}

export function assetUrl(path: string): string {
  return import.meta.env.BASE_URL + path.replace(/^\//, '');
}

/** 長押しで連続実行。fn が false を返したら止まる */
export function holdRepeat(target: HTMLElement, fn: () => boolean | void, opts: { delay?: number; interval?: number } = {}): void {
  const delay = opts.delay ?? 380;
  let interval = opts.interval ?? 110;
  let t: number | undefined;
  let running = false;
  const stop = () => {
    running = false;
    if (t !== undefined) clearTimeout(t);
    t = undefined;
  };
  const loop = () => {
    if (!running) return;
    if (fn() === false) return stop();
    interval = Math.max(45, interval * 0.92);
    t = window.setTimeout(loop, interval);
  };
  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    stop();
    running = true;
    interval = opts.interval ?? 110;
    if (fn() === false) return stop();
    t = window.setTimeout(loop, delay);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const) target.addEventListener(ev, stop);
  // click は pointerdown で処理済みなので抑止（キーボード操作は別途）
  target.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  });
}

/** UIローカル設定（契約外。localStorage に別キーで保存） */
const PREF_KEY = 'hoshikuzu-parade/ui-prefs/v1';
export interface UiPrefs {
  showChara: boolean;
  seenDiary: string[];
  seenProfile: string[];
}
let prefsCache: UiPrefs | null = null;
export function uiPrefs(): UiPrefs {
  if (prefsCache) return prefsCache;
  const def: UiPrefs = { showChara: true, seenDiary: [], seenProfile: [] };
  try {
    const raw = localStorage.getItem(PREF_KEY);
    prefsCache = raw ? { ...def, ...JSON.parse(raw) } : def;
  } catch {
    prefsCache = def;
  }
  return prefsCache!;
}
export function saveUiPrefs(): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(uiPrefs()));
  } catch {
    /* noop */
  }
}
export function clearUiPrefs(): void {
  try {
    localStorage.removeItem(PREF_KEY);
  } catch {
    /* noop */
  }
  prefsCache = null;
}
