import { store } from '../../core/store';
import { DIARY } from '../../data';
import type { UiCtx } from '../context';
import { el, button, uiPrefs, saveUiPrefs } from '../dom';
import { ICONS } from '../icons';

export function unseenDiaryCount(): number {
  const seen = new Set(uiPrefs().seenDiary);
  return (store.data.diaryUnlocked ?? []).filter((id) => !seen.has(id) && DIARY.some((d) => d.id === id)).length;
}

export function openDiary(ctx: UiCtx, focusId?: string): void {
  const unlocked = () => new Set(store.data.diaryUnlocked ?? []);
  const content = el('div', 'diary');
  const book = el('div', 'diary-book');
  const rings = el('div', 'diary-rings');
  for (let i = 0; i < 7; i++) rings.append(el('i'));
  const page = el('article', 'diary-page');
  book.append(rings, page);
  const nav = el('div', 'diary-nav');
  const prev = button('btn btn-round', '‹', 'まえのページ');
  const next = button('btn btn-round', '›', 'つぎのページ');
  const counter = el('div', 'diary-counter');
  nav.append(prev, counter, next);
  const dots = el('div', 'diary-dots');
  content.append(book, nav, dots);

  if (!DIARY.length) {
    page.append(el('div', 'diary-empty', 'まだ なにも かかれていない にっきちょう。'));
    nav.hidden = true;
    ctx.modals.open({ title: 'にっき', icon: ICONS.book, content, cls: 'panel-diary' });
    return;
  }

  let idx = 0;
  if (focusId) idx = Math.max(0, DIARY.findIndex((d) => d.id === focusId));
  else {
    const seen = new Set(uiPrefs().seenDiary);
    const u = unlocked();
    const firstNew = DIARY.findIndex((d) => u.has(d.id) && !seen.has(d.id));
    if (firstNew >= 0) idx = firstNew;
  }

  const dotBtns: HTMLButtonElement[] = DIARY.map((_d, i) => {
    const b = button('diary-dot', '', `${i + 1}ページめ`);
    b.addEventListener('click', () => go(i));
    dots.append(b);
    return b;
  });

  const draw = () => {
    const d = DIARY[idx];
    const u = unlocked();
    const open = u.has(d.id);
    page.innerHTML = '';
    page.classList.toggle('locked', !open);
    const pnum = el('div', 'diary-pnum', `- ${idx + 1} -`);
    if (open) {
      page.append(el('div', 'diary-date', d.dateLabel), el('h3', 'diary-title', d.title));
      const body = el('div', 'diary-body');
      for (const para of d.body.split(/\n{2,}/)) body.append(el('p', '', para));
      page.append(body, pnum);
      const seen = uiPrefs().seenDiary;
      if (!seen.includes(d.id)) {
        seen.push(d.id);
        saveUiPrefs();
      }
    } else {
      const lock = el('div', 'diary-lock');
      lock.innerHTML = ICONS.lock;
      page.append(
        el('div', 'diary-date', '？？？'),
        lock,
        el('div', 'diary-locked-title', 'このページは まだ ひらけない'),
        el('p', 'diary-hint', `ヒント：${d.hint || '？？？'}`),
        pnum,
      );
    }
    counter.textContent = `${idx + 1} / ${DIARY.length}`;
    prev.disabled = idx <= 0;
    next.disabled = idx >= DIARY.length - 1;
    dotBtns.forEach((b, i) => {
      b.classList.toggle('active', i === idx);
      b.classList.toggle('open', u.has(DIARY[i].id));
    });
  };

  let busy = false;
  const go = (to: number) => {
    if (to < 0 || to >= DIARY.length || to === idx || busy) return;
    const dir = to > idx ? 'next' : 'prev';
    busy = true;
    ctx.audio.playSe('button');
    page.classList.add(`flip-out-${dir}`);
    window.setTimeout(() => {
      idx = to;
      page.classList.remove(`flip-out-${dir}`);
      draw();
      page.classList.add(`flip-in-${dir}`);
      window.setTimeout(() => {
        page.classList.remove(`flip-in-${dir}`);
        busy = false;
      }, 230);
    }, 200);
  };
  prev.addEventListener('click', () => go(idx - 1));
  next.addEventListener('click', () => go(idx + 1));

  // スワイプでページめくり
  let sx: number | null = null;
  book.addEventListener('pointerdown', (e) => (sx = e.clientX));
  book.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) go(idx + (dx < 0 ? 1 : -1));
  });

  ctx.modals.open({ title: 'にっき', icon: ICONS.book, content, cls: 'panel-diary', onClose: () => ctx.refreshPrefs() });
  draw();
}
