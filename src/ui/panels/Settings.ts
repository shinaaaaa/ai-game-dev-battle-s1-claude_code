import { bus } from '../../core/events';
import { store } from '../../core/store';
import type { QualityLevel, Settings } from '../../core/types';
import type { UiCtx } from '../context';
import { el, button, uiPrefs, saveUiPrefs, clearUiPrefs } from '../dom';
import { ICONS } from '../icons';
import { AI_NOTICE, DISCLAIMER, GAME_SUBTITLE, GAME_TITLE, OTHER_CREDITS, VOICE_CREDITS } from '../credits';
import pkg from '../../../package.json';

export const APP_VERSION: string = (pkg as { version?: string }).version ?? '0.0.0';

function applySettings(ctx: UiCtx): void {
  store.save();
  ctx.audio.applySettings();
  bus.emit('settings:changed', {});
}

function slider(ctx: UiCtx, label: string, key: keyof Settings): HTMLElement {
  const row = el('label', 'set-row set-slider');
  const id = `set-${String(key)}`;
  const lab = el('span', 'set-label', label);
  const val = el('span', 'set-val');
  const input = el('input', 'range') as HTMLInputElement;
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.step = '1';
  input.id = id;
  input.setAttribute('aria-label', label);
  const sync = () => {
    const v = Math.round((store.settings[key] as number) * 100);
    input.value = String(v);
    val.textContent = String(v);
    input.style.setProperty('--v', `${v}%`);
  };
  sync();
  input.addEventListener('input', () => {
    (store.settings[key] as number) = Number(input.value) / 100;
    sync();
    ctx.audio.applySettings();
  });
  input.addEventListener('change', () => {
    applySettings(ctx);
    ctx.audio.playSe('button');
  });
  const top = el('div', 'set-slider-top');
  top.append(lab, val);
  row.append(top, input);
  return row;
}

function toggle(label: string, get: () => boolean, set: (v: boolean) => void, onChange: () => void): HTMLElement {
  const row = el('div', 'set-row set-toggle');
  const b = button('switch', '<i></i>', label);
  b.setAttribute('role', 'switch');
  const sync = () => {
    b.setAttribute('aria-checked', String(get()));
    b.classList.toggle('on', get());
  };
  sync();
  b.addEventListener('click', () => {
    set(!get());
    sync();
    onChange();
  });
  row.append(el('span', 'set-label', label), b);
  return row;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const s = el('section', 'set-sec');
  s.append(el('h3', 'set-sec-title', title), ...children);
  return s;
}

export function openCredits(ctx: UiCtx): void {
  const c = el('div', 'credits');
  const logo = el('div', 'credits-logo');
  logo.append(el('div', 'cl-title', GAME_TITLE), el('div', 'cl-sub', GAME_SUBTITLE), el('div', 'cl-ver', `Version ${APP_VERSION}`));
  c.append(logo);
  c.append(el('h3', 'cr-h', 'AI生成について'), el('p', 'cr-p', AI_NOTICE));
  c.append(el('h3', 'cr-h', '音声合成'));
  if (VOICE_CREDITS.length) {
    const ul = el('ul', 'cr-list');
    for (const v of VOICE_CREDITS) ul.append(el('li', '', v));
    c.append(ul);
  } else {
    c.append(el('p', 'cr-p cr-muted', '（準備中）'));
  }
  for (const sec of OTHER_CREDITS) {
    c.append(el('h3', 'cr-h', sec.heading));
    const ul = el('ul', 'cr-list');
    for (const l of sec.lines) ul.append(el('li', '', l));
    c.append(ul);
  }
  c.append(el('h3', 'cr-h', '免責事項'), el('p', 'cr-p', DISCLAIMER));
  ctx.modals.open({ title: 'このゲームについて', icon: ICONS.star, content: c, cls: 'panel-credits' });
}

export function openSettings(ctx: UiCtx): void {
  const s = store.settings;
  const content = el('div', 'settings');

  const audioSec = section(
    'おと',
    slider(ctx, 'ぜんたいの音量', 'masterVolume'),
    toggle('BGM', () => s.bgmEnabled, (v) => (s.bgmEnabled = v), () => applySettings(ctx)),
    slider(ctx, 'BGMの音量', 'bgmVolume'),
    toggle('こうかおん', () => s.seEnabled, (v) => (s.seEnabled = v), () => {
      applySettings(ctx);
      ctx.audio.playSe('button');
    }),
    slider(ctx, 'こうかおんの音量', 'seVolume'),
    toggle('ミルティのこえ', () => s.voiceEnabled, (v) => (s.voiceEnabled = v), () => applySettings(ctx)),
    slider(ctx, 'こえの音量', 'voiceVolume'),
  );

  // 画質
  const qRow = el('div', 'set-row set-seg-row');
  qRow.append(el('span', 'set-label', 'がしつ'));
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', '画質');
  const qs: Array<[QualityLevel, string]> = [
    ['auto', 'おまかせ'],
    ['high', 'きれい'],
    ['low', 'かるい'],
  ];
  const qBtns: Array<[QualityLevel, HTMLButtonElement]> = [];
  const syncQ = () => qBtns.forEach(([q, b]) => {
    b.classList.toggle('active', s.quality === q);
    b.setAttribute('aria-checked', String(s.quality === q));
  });
  for (const [q, label] of qs) {
    const b = button('seg-btn', label, `画質：${label}`);
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => {
      s.quality = q;
      ctx.stage.setQuality(q);
      syncQ();
      ctx.audio.playSe('button');
      applySettings(ctx);
    });
    qBtns.push([q, b]);
    seg.append(b);
  }
  syncQ();
  qRow.append(seg);

  const viewSec = section(
    'みため・そうさ',
    qRow,
    toggle('ぶるぶる（振動）', () => s.vibration, (v) => (s.vibration = v), () => {
      applySettings(ctx);
      if (s.vibration) ctx.vibrate(20);
    }),
    toggle('ミルティを表示', () => uiPrefs().showChara, (v) => {
      uiPrefs().showChara = v;
      saveUiPrefs();
    }, () => {
      ctx.audio.playSe('button');
      ctx.refreshPrefs();
    }),
  );

  // その他
  const creditsBtn = button('btn btn-sub btn-wide', '🌙 このゲームについて・クレジット', 'このゲームについて・クレジット');
  creditsBtn.addEventListener('click', () => openCredits(ctx));
  const resetBtn = button('btn btn-danger-soft btn-wide', 'データをリセットする', 'データをリセットする');
  resetBtn.addEventListener('click', async () => {
    const ok1 = await ctx.modals.confirm({
      title: 'データのリセット',
      message: 'ゆめコイン・コレクション・日記など、すべてのデータが消えてしまうよ。\nほんとうにリセットする？',
      ok: 'リセットする',
      cancel: 'やめる',
      danger: true,
    });
    if (!ok1) return;
    const ok2 = await ctx.modals.confirm({
      title: 'さいごの確認',
      message: 'もとには もどせないよ。\nほんとうに、ほんとうに いいの？',
      ok: 'すべて消す',
      cancel: 'やっぱりやめる',
      danger: true,
    });
    if (!ok2) return;
    ctx.game.resetAll();
    clearUiPrefs();
    location.reload();
  });
  const otherSec = section('そのほか', creditsBtn, resetBtn);

  // バージョン（7回タップでデバッグ）
  const ver = button('set-version', `Version ${APP_VERSION}`, `バージョン ${APP_VERSION}`);
  let taps = 0;
  let tapTimer: number | undefined;
  ver.addEventListener('click', () => {
    taps++;
    clearTimeout(tapTimer);
    tapTimer = window.setTimeout(() => (taps = 0), 1500);
    if (taps >= 7) {
      taps = 0;
      if (!store.settings.debugEnabled) {
        store.settings.debugEnabled = true;
        store.save();
        bus.emit('settings:changed', {});
        ctx.audio.playSe('unlock');
        ctx.toast('デバッグモードON', '🛠');
      } else {
        ctx.toast('デバッグモードはONになっているよ', '🛠');
      }
    }
  });
  const footNote = el('div', 'set-foot');
  footNote.append(ver, el('p', 'set-ai', AI_NOTICE));

  content.append(audioSec, viewSec, otherSec, footNote);
  ctx.modals.open({ title: 'せってい', icon: ICONS.gear, content, cls: 'panel-settings' });
}
