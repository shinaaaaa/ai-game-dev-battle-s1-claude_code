import type { AudioAPI } from '../core/contracts';
import { el, button } from './dom';
import { ICONS } from './icons';

export interface ModalOptions {
  title: string;
  icon?: string; // SVG文字列
  content: HTMLElement;
  /** sheet: 下からのシート / dialog: 中央の小さなダイアログ */
  kind?: 'sheet' | 'dialog';
  cls?: string;
  closeLabel?: string;
  /** フッターに追加するボタン（閉じるボタンの左） */
  actions?: HTMLElement[];
  onClose?: () => void;
  /** 背景タップで閉じない */
  persistent?: boolean;
  /** 閉じるボタンを出さない（actions 側で閉じる） */
  noClose?: boolean;
}

export interface ModalHandle {
  close(silent?: boolean): void;
  readonly root: HTMLElement;
  readonly body: HTMLElement;
  setTitle(t: string): void;
}

export class ModalHost {
  readonly layer: HTMLElement;
  private stack: ModalHandle[] = [];

  constructor(root: HTMLElement, private audio: AudioAPI) {
    this.layer = el('div', 'modal-layer');
    root.appendChild(this.layer);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.stack.length) this.stack[this.stack.length - 1].close();
    });
  }

  get count(): number {
    return this.stack.length;
  }

  open(o: ModalOptions): ModalHandle {
    const kind = o.kind ?? 'sheet';
    const backdrop = el('div', `modal-backdrop modal-${kind}`);
    const box = el('div', `modal-box ${o.cls ?? ''}`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const titleEl = el('h2', 'modal-title', o.title);
    box.setAttribute('aria-label', o.title);
    const head = el('div', 'modal-head');
    if (o.icon) {
      const ic = el('span', 'modal-title-ico');
      ic.innerHTML = o.icon;
      head.append(ic);
    }
    head.append(titleEl);
    const x = button('modal-x', ICONS.close, 'とじる');
    head.append(x);
    const body = el('div', 'modal-body');
    body.append(o.content);
    const foot = el('div', 'modal-foot');
    for (const a of o.actions ?? []) foot.append(a);
    let closeBtn: HTMLButtonElement | null = null;
    if (!o.noClose) {
      closeBtn = button('btn btn-close', o.closeLabel ?? 'とじる', 'とじる');
      foot.append(closeBtn);
    }
    box.append(head, body, foot);
    backdrop.append(box);
    this.layer.append(backdrop);
    // 再描画を待ってから開く（アニメーション）
    requestAnimationFrame(() => backdrop.classList.add('open'));

    let closed = false;
    const handle: ModalHandle = {
      root: box,
      body,
      setTitle: (t) => {
        titleEl.textContent = t;
      },
      close: (silent = false) => {
        if (closed) return;
        closed = true;
        if (!silent) this.audio.playSe('close');
        backdrop.classList.remove('open');
        backdrop.classList.add('closing');
        const i = this.stack.indexOf(handle);
        if (i >= 0) this.stack.splice(i, 1);
        this.layer.classList.toggle('active', this.stack.length > 0);
        window.setTimeout(() => backdrop.remove(), 260);
        o.onClose?.();
      },
    };
    x.addEventListener('click', () => handle.close());
    closeBtn?.addEventListener('click', () => handle.close());
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop && !o.persistent) {
        backdrop.dataset.downOnBg = '1';
      }
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && backdrop.dataset.downOnBg === '1' && !o.persistent) handle.close();
      delete backdrop.dataset.downOnBg;
    });
    this.stack.push(handle);
    this.layer.classList.add('active');
    this.audio.playSe('open');
    window.setTimeout(() => (closeBtn ?? x).focus({ preventScroll: true }), 50);
    return handle;
  }

  closeAll(): void {
    for (const m of [...this.stack]) m.close(true);
  }

  /** はい/いいえ の確認ダイアログ */
  confirm(o: { title: string; message: string | HTMLElement; ok?: string; cancel?: string; danger?: boolean }): Promise<boolean> {
    return new Promise((resolve) => {
      let result = false;
      const content = el('div', 'confirm-msg');
      if (typeof o.message === 'string') content.textContent = o.message;
      else content.append(o.message);
      const okBtn = button(`btn ${o.danger ? 'btn-danger' : 'btn-primary'}`, o.ok ?? 'はい', o.ok ?? 'はい');
      const cancelBtn = button('btn btn-sub', o.cancel ?? 'やめておく', o.cancel ?? 'やめておく');
      const m = this.open({
        title: o.title,
        kind: 'dialog',
        content,
        actions: [cancelBtn, okBtn],
        noClose: true,
        onClose: () => resolve(result),
      });
      okBtn.addEventListener('click', () => {
        result = true;
        this.audio.playSe('button');
        m.close(true);
      });
      cancelBtn.addEventListener('click', () => m.close());
    });
  }
}
