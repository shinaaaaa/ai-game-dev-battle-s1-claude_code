import '../styles/ui.css';
import '../styles/night.css';
import '../styles/iter2.css';
import type { AudioAPI, GameAPI, StageAPI } from '../core/contracts';
import { bus } from '../core/events';
import { store } from '../core/store';
import { BACKDROP_NOTES, COLLECTIBLES } from '../data';
import { CharaPortrait } from './Chara';
import type { PanelId, UiCtx } from './context';
import { el, button, iconNode, uiPrefs } from './dom';
import { Effects } from './Effects';
import { formatDuration, formatNumber } from './format';
import { Hud } from './Hud';
import { ICONS } from './icons';
import { ModalHost } from './Modals';
import { feverCutin, noticeCard, Notices, rebirthCutin, Title, Toasts } from './Overlays';
import { openCollection } from './panels/Collection';
import { openDiary, unseenDiaryCount } from './panels/Diary';
import { affectionStage, openProfile, unseenProfileCount } from './panels/Profile';
import { openCredits, openSettings } from './panels/Settings';
import { openUpgrades } from './panels/Upgrades';
import { openMissions } from './panels/Missions';
import { chuckerIn, SlotMachine, slotWinBanner } from './Slot';
import { JackpotShow } from './Jackpot';
import { claimableCount, missionName, outfitName, slotRole } from './views';
import { openBet } from './panels/Bet';
import { assetUrl } from './dom';

/**
 * UI・エフェクト本体。
 * 依存は contracts（GameAPI / StageAPI / AudioAPI）と bus / store / data のみ。
 */
export class UI {
  private fx!: Effects;
  private hud!: Hud;
  private modals!: ModalHost;
  private toasts!: Toasts;
  private notices!: Notices;
  private slot!: SlotMachine;
  private jackpot!: JackpotShow;
  private reachEdge!: HTMLElement;
  private charaWrap!: HTMLElement;
  private chara!: CharaPortrait;
  private bubble!: HTMLElement;
  private bubbleText!: HTMLElement;
  private nav!: HTMLElement;
  private badges = new Map<string, HTMLElement>();
  private title: Title | null = null;
  private started = false;
  private afterStart: Array<() => void> = [];
  private hudPending = false;
  private sayTimer: number | undefined;
  private typeTimer: number | undefined;
  private exprTimer: number | undefined;
  private lastAffLevel: number | null = null;
  private pendingSay: { text: string; expression?: string } | null = null;
  private ctx!: UiCtx;
  /** 長押し中のポインタ */
  private holds = new Map<number, { x: number; y: number }>();

  constructor(private root: HTMLElement, private game: GameAPI, private stage: StageAPI, private audio: AudioAPI) {}

  mount(): void {
    const root = this.root;
    root.classList.add('ui-root');
    root.innerHTML = '';

    this.fx = new Effects(root);
    this.modals = new ModalHost(root, this.audio);
    this.fx.suppressRain = () => this.modals.count > 0;
    this.toasts = new Toasts();
    this.notices = new Notices();

    this.ctx = {
      game: this.game,
      stage: this.stage,
      audio: this.audio,
      modals: this.modals,
      fx: this.fx,
      toast: (t, i) => this.toast(t, i),
      vibrate: (ms) => this.vibrate(ms),
      openPanel: (id, arg) => this.openPanel(id, arg),
      centerOf: (e) => {
        const r = e.getBoundingClientRect();
        return this.fx.toLocal(r.left + r.width / 2, r.top + r.height / 2);
      },
      refreshPrefs: () => this.refreshPrefs(),
    };

    // HUD
    this.hud = new Hud(
      this.game,
      () => this.onFeverButton(),
      () => {
        void this.audio.unlock();
        this.openPanel('settings');
      },
      () => {
        void this.audio.unlock();
        openBet(this.ctx);
      },
    );
    // キャラ
    this.buildChara();
    // 下部ナビ
    this.buildNav();
    // ルーレット
    // ほしうらないスロット＋ジャックポット
    this.slot = new SlotMachine({
      onReach: (on) => {
        this.reachEdge.classList.toggle('on', on);
        if (on) this.vibrate([30, 80, 30]);
      },
      onWin: (label, id) => {
        if (!this.started) return;
        const role = slotRole(id);
        slotWinBanner(this.root, label || role?.label || 'あたり！', role?.big ?? false);
        const p = this.ctx.centerOf(this.slot.el);
        this.fx.burst(p.x, p.y, { count: 30, speed: 260, shape: ['star', 'sparkle'], life: 1.1 });
        this.vibrate([30, 40, 60]);
      },
      onMiss: () => {},
      onStop: (i) => {
        // 最後（中リール）の停止音は結果と一緒に Game 側が鳴らす
        if (i !== 1) this.audio.playSe('rouletteStop', { volume: 0.45, rate: 1 + i * 0.08 });
        this.vibrate(8);
      },
    });
    this.reachEdge = el('div', 'reach-edge');
    this.reachEdge.setAttribute('aria-hidden', 'true');
    this.jackpot = new JackpotShow(root, {
      onBeat: () => this.vibrate(18),
      onWin: () => {
        this.fx.coinRain(3800);
        const w = this.fx.width;
        const h = this.fx.height;
        for (let i = 0; i < 5; i++) this.fx.burst(w * (0.1 + i * 0.2), h * 0.4, { count: 22, speed: 300, life: 1.3 });
        this.vibrate([60, 40, 60, 40, 120]);
      },
      onLose: () => {
        this.vibrate(40);
        this.scheduleHud();
      },
    });

    root.append(this.reachEdge, this.hud.el, this.slot.el, this.charaWrap, this.nav, this.notices.el, this.toasts.el);
    // fx canvas はモーダルより上に重ねる
    root.append(this.modals.layer, this.fx.canvas);

    this.bindTap();
    this.bindEvents();
    this.refreshPrefs();
    this.lastAffLevel = this.affection(store.data.affection ?? 0).index;
    this.fx.coinValue = this.game.getDerived().coinValue;
    this.scheduleHud();
    window.setInterval(() => {
      this.hud.update();
      this.refreshMissionBadge();
    }, 1000);
    this.slot.setStock(store.data.slotStock ?? 0);
    this.slot.setPool(store.data.jackpotPool ?? 0);

    // タイトル
    this.title = new Title(() => this.startFromTitle(), () => openCredits(this.ctx));
    root.append(this.title.el);

    // 開発時のみ：?uifixture でダミーデータを注入
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search);
      if (q.has('uifixture')) {
        void import('./__fixtures__/devFixtures').then((m) => m.installUiFixtures(this.game, () => this.scheduleHud()));
      }
      (window as any).__ui = { ui: this, bus, store };
    }
  }

  /** 盤面の読み込み中はタイトルの「タップしてはじめる」を無効化する（main.ts から呼ぶ） */
  setLoading(on: boolean): void {
    this.title?.setLoading(on);
  }

  /** なかよし段階（game.getAffection() 優先、無ければデータから算出） */
  private affection(value: number): { index: number; name: string } {
    try {
      const a = this.game.getAffection?.();
      if (a && a.name) return { index: a.level, name: a.name };
    } catch {
      /* fallthrough */
    }
    return affectionStage(value);
  }

  /* ---------------- 起動・タイトル ---------------- */
  private startFromTitle(): void {
    if (this.started) return;
    this.started = true;
    void this.audio.unlock().finally(() => {
      this.audio.playBgm(this.game.getDerived().inFever ? 'fever' : 'main');
      // タイトルコール（ボイス＋吹き出し）
      try {
        this.game.say('title');
      } catch (e) {
        console.warn('[ui] say(title) failed', e);
      }
    });
    this.audio.playSe('button');
    // HUD はセーブ移行（game.start）より前に作られるので、旧セーブの巨大な所持数からカウントダウンして見えないように合わせる
    this.hud.snapCoins();
    this.title?.close();
    this.title = null;
    window.setTimeout(() => {
      const q = this.afterStart.splice(0);
      for (const f of q) f();
      if (this.pendingSay && !this.bubble.classList.contains('show')) this.say(this.pendingSay.text, this.pendingSay.expression);
      this.pendingSay = null;
      // タイトルが閉じたので、保留していたスロット・ジャックポットの再開を Game に許可する
      this.game.uiStarted();
    }, 450);
  }

  /** トースト表示。タイトル表示中に来たものは（タイトルに隠れて見えないので）タイトル後に出す */
  private toast(text: string, icon?: string): void {
    this.whenStarted(() => this.toasts.show(text, icon));
  }

  /** タイトルが閉じてから実行 */
  private whenStarted(f: () => void): void {
    if (this.started) f();
    else this.afterStart.push(f);
  }

  /* ---------------- キャラ ---------------- */
  private buildChara(): void {
    this.charaWrap = el('div', 'chara');
    this.chara = new CharaPortrait('chara-portrait');
    const btn = button('chara-btn', '', 'ミルティにはなしかける');
    const breathe = el('div', 'chara-breathe');
    breathe.append(this.chara.el);
    btn.append(breathe);
    btn.addEventListener('click', () => {
      void this.audio.unlock();
      this.charaWrap.classList.remove('poke');
      void this.charaWrap.offsetWidth;
      this.charaWrap.classList.add('poke');
      const p = this.ctx.centerOf(btn);
      this.fx.burst(p.x, p.y - 20, { count: 6, shape: ['heart', 'sparkle'], speed: 90, life: 0.7, size: 6 });
      this.game.talkToChara();
    });
    this.bubble = el('div', 'bubble');
    this.bubble.setAttribute('aria-live', 'polite');
    this.bubbleText = el('div', 'bubble-text');
    this.bubble.append(this.bubbleText);
    this.bubble.addEventListener('click', () => this.hideBubble());
    this.charaWrap.append(this.bubble, btn);
  }

  private say(text: string, expression?: string): void {
    if (expression) {
      this.chara.setExpression(expression);
      clearTimeout(this.exprTimer);
    }
    this.charaWrap.classList.remove('talk');
    void this.charaWrap.offsetWidth;
    this.charaWrap.classList.add('talk');
    clearTimeout(this.typeTimer);
    clearTimeout(this.sayTimer);
    this.bubble.classList.add('show');
    // 全文での吹き出しの下端を先に測り、おしらせカードをその下へずらす（カードで吹き出しを隠さない）
    this.bubbleText.textContent = text;
    const bottom = this.charaWrap.offsetTop + this.bubble.offsetTop + this.bubble.offsetHeight;
    this.root.style.setProperty('--bubble-bottom', `${Math.round(bottom)}px`);
    this.root.classList.toggle('bubble-on', !this.charaWrap.classList.contains('hidden'));
    this.bubbleText.textContent = '';
    const chars = [...text];
    let i = 0;
    const type = () => {
      i = Math.min(chars.length, i + 1);
      this.bubbleText.textContent = chars.slice(0, i).join('');
      if (i < chars.length) this.typeTimer = window.setTimeout(type, 38);
    };
    type();
    const hold = Math.max(2800, chars.length * 38 + 2200);
    this.sayTimer = window.setTimeout(() => this.hideBubble(), hold);
    this.exprTimer = window.setTimeout(() => this.chara.setExpression(this.game.getDerived().inFever ? 'fever' : 'normal'), hold + 300);
  }

  private hideBubble(): void {
    clearTimeout(this.typeTimer);
    this.bubble.classList.remove('show');
    this.root.classList.remove('bubble-on');
  }

  /* ---------------- 下部ナビ ---------------- */
  private buildNav(): void {
    this.nav = el('nav', 'nav');
    this.nav.setAttribute('aria-label', 'メニュー');
    // せっていは HUD 右上の歯車へ（ナビは片手で押しやすい5つに絞る）
    const img = (f: string) => `<img src="${assetUrl(`assets/img/${f}`)}" alt="" draggable="false">`;
    const items: Array<[PanelId, string, string]> = [
      ['upgrades', 'つよくする', img('icon_upgrade.svg')],
      ['missions', 'おねがい', ICONS.wish],
      ['collection', 'コレクション', img('icon_collection.svg')],
      ['diary', 'にっき', img('icon_diary.svg')],
      ['profile', 'ミルティ', img('icon_milty.svg')],
    ];
    for (const [id, label, icon] of items) {
      const b = button(`nav-btn nav-${id}`, '', label);
      const ic = el('span', 'nav-ico');
      ic.innerHTML = icon;
      const badge = el('span', 'nav-badge');
      badge.hidden = true;
      this.badges.set(id, badge);
      b.append(ic, el('span', 'nav-label', label), badge);
      b.addEventListener('click', () => {
        void this.audio.unlock();
        this.openPanel(id);
      });
      this.nav.append(b);
    }
  }

  private openPanel(id: PanelId, arg?: string): void {
    switch (id) {
      case 'upgrades':
        return openUpgrades(this.ctx, (arg as 'sugar' | 'shards' | 'rebirth') ?? 'sugar');
      case 'missions':
        return openMissions(this.ctx, arg);
      case 'collection':
        return openCollection(this.ctx, arg);
      case 'diary':
        return openDiary(this.ctx, arg);
      case 'profile':
        return openProfile(this.ctx, arg === 'outfit' ? 'outfit' : 'profile');
      case 'settings':
        return openSettings(this.ctx);
      case 'credits':
        return openCredits(this.ctx);
    }
  }

  private refreshPrefs(): void {
    this.charaWrap.classList.toggle('hidden', !uiPrefs().showChara);
    const d = unseenDiaryCount();
    const p = unseenProfileCount();
    this.setBadge('diary', d);
    this.setBadge('profile', p);
    this.refreshMissionBadge();
    document.body.classList.toggle('q-low', store.settings.quality === 'low');
  }

  private missionBadge = -1;
  private refreshMissionBadge(): void {
    let n = 0;
    try {
      n = claimableCount(this.game);
    } catch {
      n = 0;
    }
    if (n === this.missionBadge) return;
    this.missionBadge = n;
    this.setBadge('missions', n);
    this.badges.get('missions')?.parentElement?.classList.toggle('glow', n > 0);
  }

  private setBadge(id: string, n: number): void {
    const b = this.badges.get(id);
    if (!b) return;
    b.hidden = n <= 0;
    b.textContent = n > 9 ? '9+' : String(n);
  }

  /* ---------------- タップ投入 ---------------- */
  private isFreeArea(t: EventTarget | null): boolean {
    return t === this.root || t === this.fx.canvas || (t instanceof HTMLElement && t.classList.contains('tap-through'));
  }

  private bindTap(): void {
    const root = this.root;
    const dropAt = (cx: number, cy: number, withFx: boolean) => {
      const x = this.stage.screenToDropX(cx, cy);
      if (x === null) return false;
      this.game.requestDrop(x);
      if (withFx) {
        const p = this.fx.toLocal(cx, cy);
        this.fx.tapStar(p.x, p.y);
      }
      return true;
    };
    // 長押し（連続投入・ミルティ長押し）でコンテキストメニュー／画像保存メニューが出ないように
    root.addEventListener('contextmenu', (e) => {
      if (!(e.target instanceof HTMLElement && e.target.closest('.modal-body'))) e.preventDefault();
    });
    root.addEventListener('pointerdown', (e) => {
      if (!this.isFreeArea(e.target)) return;
      void this.audio.unlock();
      e.preventDefault();
      // 背景小物のタップ（Stage が対応していれば）。小物ならコインは投入しない
      const key = this.stage.pickBackdrop(e.clientX, e.clientY);
      if (key) {
        this.showBackdropNote(key, e.clientX, e.clientY);
        return;
      }
      const ok = dropAt(e.clientX, e.clientY, true);
      if (!ok) return;
      try {
        root.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      // 長押しの連続投入はマルチタッチでも1系統だけ（指の本数で速度が倍にならないように）。
      // 押している指のうち、いちばん新しい指の位置に投入し続ける。
      this.holds.delete(e.pointerId);
      this.holds.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.holdTimer === undefined) this.holdTimer = window.setTimeout(this.holdRepeat, 320);
    });
    root.addEventListener('pointermove', (e) => {
      const h = this.holds.get(e.pointerId);
      if (h) {
        h.x = e.clientX;
        h.y = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.holds.delete(e.pointerId)) return;
      if (this.holds.size === 0) this.stopHold();
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    // モーダルを開いたら長押し解除
    window.addEventListener('blur', () => {
      this.holds.clear();
      this.stopHold();
    });
  }

  private holdTimer: number | undefined;
  private stopHold(): void {
    if (this.holdTimer !== undefined) clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
  }
  /** 長押しの連続投入（全指で1系統） */
  private holdRepeat = (): void => {
    this.holdTimer = undefined;
    // 長押し中に別の指などでモーダルが開いたら、裏で投入し続けない
    if (this.modals.count > 0 || this.holds.size === 0) {
      this.holds.clear();
      return;
    }
    let last: { x: number; y: number } | undefined;
    for (const h of this.holds.values()) last = h;
    const x = this.stage.screenToDropX(last!.x, last!.y);
    if (x !== null) {
      this.game.requestDrop(x);
      if (Math.random() < 0.5) {
        const p = this.fx.toLocal(last!.x, last!.y);
        this.fx.tapStar(p.x, p.y);
      }
    }
    this.holdTimer = window.setTimeout(this.holdRepeat, 85);
  };

  /* ---------------- フィーバー ---------------- */
  private onFeverButton(): void {
    void this.audio.unlock();
    // 失敗時の error SE は Game 側が鳴らす
    this.game.triggerFever();
    this.scheduleHud();
  }

  /* ---------------- イベント ---------------- */
  private scheduleHud(): void {
    if (this.hudPending) return;
    this.hudPending = true;
    requestAnimationFrame(() => {
      this.hudPending = false;
      this.fx.coinValue = this.game.getDerived().coinValue;
      this.hud.update();
    });
  }

  private vibrate(ms: number | number[]): void {
    if (!store.settings.vibration) return;
    // ユーザー操作前の vibrate はブラウザに拒否され、コンソールが汚れるので呼ばない
    const ua = (navigator as any).userActivation;
    if (ua && !ua.hasBeenActive) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* noop */
    }
  }

  private local(x: number, y: number): { x: number; y: number } {
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) {
      return { x: this.fx.width / 2, y: this.fx.height * 0.78 };
    }
    return this.fx.toLocal(x, y);
  }

  private bindEvents(): void {
    bus.on('state:changed', () => this.scheduleHud());
    bus.on('settings:changed', () => this.refreshPrefs());
    bus.on('fever:gauge', ({ value }) => {
      this.hud.setGauge(value);
    });

    bus.on('reward:coins', ({ amount, screenX, screenY, kind }) => {
      this.hud.logReward(amount);
      // タイトル表示中（fx canvas はタイトルより上に重なる）やモーダル表示中はポップアップを出さない
      if (!this.started || this.modals.count > 0) return;
      const p = this.local(screenX, screenY);
      this.fx.popCoins(p.x, p.y, amount, kind);
    });

    bus.on('reward:shards', ({ amount }) => {
      if (!this.started) {
        this.scheduleHud();
        return;
      }
      const p = this.ctx.centerOf(this.hud.shardPill);
      this.fx.popLabel(p.x, p.y + 30, `+${formatNumber(amount)}`, { fill: '#ffffff', stroke: '#8f7cff', size: 22 });
      this.fx.burst(p.x, p.y, { count: 16, colors: ['#c9b6ff', '#b8dcff', '#ffffff', '#e8f7ff'], shape: ['sparkle', 'star'], speed: 140 });
      this.scheduleHud();
    });

    bus.on('collection:new', ({ itemId }) => {
      const def = COLLECTIBLES.find((c) => c.id === itemId);
      const icon = def ? iconNode(def.icon) : el('span', '', '🎁');
      const card = () =>
        noticeCard({
          badge: 'NEW!',
          title: def?.name ?? 'あたらしいアイテム',
          sub: def ? '★'.repeat(def.rarity) : 'コレクションに追加されたよ',
          icon,
          cls: 'notice-new',
          onTap: () => this.openPanel('collection', itemId),
        });
      this.notices.push(card);
      this.vibrate(25);
    });

    const diaryNotice = (title: string, sub: string, panel: PanelId, arg?: string) => {
      this.notices.push(() =>
        noticeCard({ badge: 'ひみつ', title, sub, icon: panel === 'diary' ? ICONS.book : ICONS.heart, cls: 'notice-diary', onTap: () => this.openPanel(panel, arg) }),
      );
      this.refreshPrefs();
      this.vibrate(25);
    };
    bus.on('diary:unlocked', ({ entryId }) => diaryNotice('日記の断片を見つけた', 'にっきで読めるよ', 'diary', entryId));
    bus.on('profile:unlocked', () => diaryNotice('ミルティのことが少しわかった', 'プロフィールが増えたよ', 'profile'));

    /* ---- 第2イテレーション：ゲート・スロット・ジャックポット・シュガー・おねがい・衣装 ---- */
    bus.on('chucker:in', ({ screenX, screenY }) => {
      if (!this.started) return;
      const p = this.local(screenX, screenY);
      chuckerIn(this.root, p.x, p.y);
      this.fx.burst(p.x, p.y, { count: 10, speed: 160, shape: ['star', 'sparkle'], life: 0.6, colors: ['#fff3a8', '#b5f0e0', '#ffffff', '#ffb7d5'] });
    });
    bus.on('slot:stock', ({ count }) => this.slot.setStock(count));
    bus.on('slot:start', ({ reels, reach, resultId }) => this.slot.start(reels, reach, resultId));
    bus.on('slot:result', ({ resultId, label }) => this.slot.setResult(resultId, label));
    bus.on('jackpot:pool', ({ pool }) => this.slot.setPool(pool));
    bus.on('jackpot:start', ({ pool }) => {
      if (!this.started) return;
      this.modals.closeAll();
      this.jackpot.start(pool);
    });
    bus.on('jackpot:result', ({ win, amount }) => {
      if (!this.started) return;
      this.jackpot.result(win, amount);
      this.scheduleHud();
    });
    bus.on('reward:sugar', ({ amount, screenX, screenY }) => {
      this.scheduleHud();
      if (!this.started || this.modals.count > 0 || this.jackpot.active || amount <= 0) return;
      // screenX < 0 は「位置なし」→ HUD のスターシュガーの下に出す
      const hp = this.ctx.centerOf(this.hud.sugarPill);
      const p = screenX < 0 || screenY < 0 ? { x: hp.x, y: hp.y + 34 } : this.local(screenX, screenY);
      this.fx.popLabel(p.x, p.y - 8, `+${formatNumber(amount)}`, { fill: '#ffffff', stroke: '#b07bff', size: 20 });
      this.fx.burst(p.x, p.y, { count: 8, colors: ['#ffd3ec', '#c9b6ff', '#ffffff', '#b5f0e0'], shape: ['sparkle', 'star'], speed: 120, life: 0.7 });
      const t = this.ctx.centerOf(this.hud.sugarPill);
      this.fx.burst(t.x, t.y, { count: 6, colors: ['#ffd3ec', '#ffffff'], shape: 'sparkle', speed: 80, life: 0.5, size: 5 });
    });
    bus.on('mission:complete', ({ missionId }) => {
      this.notices.push(() =>
        noticeCard({
          badge: 'かなった！',
          title: missionName(this.game, missionId),
          sub: 'おねがいごとで ごほうびを うけとってね',
          icon: ICONS.wish,
          cls: 'notice-mission',
          onTap: () => this.openPanel('missions', missionId),
        }),
      );
      this.missionBadge = -1;
      this.refreshMissionBadge();
      this.vibrate(25);
    });
    bus.on('outfit:unlocked', ({ outfitId }) => {
      this.notices.push(() =>
        noticeCard({
          badge: 'きせかえ',
          title: `「${outfitName(this.game, outfitId)}」をてにいれた！`,
          sub: 'ミルティ → きせかえ で きがえられるよ',
          icon: ICONS.dress,
          cls: 'notice-outfit',
          onTap: () => this.openPanel('profile', 'outfit'),
        }),
      );
      this.vibrate(25);
    });
    bus.on('outfit:changed', () => {
      this.chara.refresh();
      if (!this.started) return;
      const p = this.ctx.centerOf(this.charaWrap);
      this.fx.burst(p.x, p.y, { count: 16, speed: 180, shape: ['sparkle', 'heart', 'star'], life: 0.9 });
    });


    bus.on('fever:start', ({ durationMs }) => {
      this.root.classList.add('in-fever');
      this.chara.setExpression('fever');
      this.scheduleHud();
      if (!this.started) {
        // リロード後のフィーバー再開：タイトルの上に演出を出さず、開始後に残り時間ぶんの雨だけ降らせる
        this.whenStarted(() => {
          const d = this.game.getDerived();
          if (d.inFever) this.fx.rain(d.feverRemainMs);
        });
        return;
      }
      feverCutin(this.root);
      this.fx.rain(durationMs);
      const w = this.fx.width;
      const h = this.fx.height;
      for (let i = 0; i < 4; i++) this.fx.burst(w * (0.2 + i * 0.2), h * 0.45, { count: 18, speed: 260, life: 1.1 });
      this.chara.setExpression('fever');
      this.vibrate([40, 40, 60]);
      this.scheduleHud();
    });
    bus.on('fever:end', () => {
      this.root.classList.remove('in-fever');
      this.fx.stopRain();
      this.chara.setExpression('normal');
      this.toast('スターシャワーおしまい！', '🌠');
      this.scheduleHud();
    });

    bus.on('toast', ({ text, icon }) => {
      // 通知カード／全画面演出で見せているものはトーストを重ねない
      if (this.jackpot.active && /ジャックポット|ざんねん賞/.test(text)) return;
      this.toast(text, icon);
    });

    bus.on('chara:say', ({ text, expression }) => {
      if (!text) return;
      // タイトル表示中に来たセリフは、最後の1つだけタイトル後に表示
      if (!this.started) {
        this.pendingSay = { text, expression };
        return;
      }
      this.say(text, expression);
    });

    bus.on('affection:changed', ({ value }) => {
      const stage = this.affection(value);
      if (!this.started) {
        // タイトル表示中はハート演出を出さない（fx canvas がタイトルより上に重なるため）
      } else if (this.charaWrap.classList.contains('hidden')) {
        this.fx.hearts(this.fx.width * 0.8, this.fx.height * 0.25, 5);
      } else {
        const p = this.ctx.centerOf(this.charaWrap);
        this.fx.hearts(p.x, p.y - 10, 7);
      }
      if (this.lastAffLevel !== null && stage.index > this.lastAffLevel) {
        const p = this.ctx.centerOf(this.charaWrap);
        this.fx.popLabel(Math.min(p.x - 30, this.fx.width - 120), p.y - 40, `なかよし度UP！`, { stroke: '#ff6fa5', size: 18, life: 2 });
        this.toast(`ミルティと「${stage.name}」になった！`, '💗');
        this.vibrate(30);
      }
      this.lastAffLevel = stage.index;
    });

    bus.on('rebirth', ({ count }) => {
      this.modals.closeAll();
      rebirthCutin(this.root, count);
      this.fx.burst(this.fx.width / 2, this.fx.height * 0.42, { count: 60, speed: 320, life: 1.6, colors: ['#fff3a8', '#c9b6ff', '#ffffff', '#b8dcff'] });
      this.vibrate([60, 60, 120]);
      this.scheduleHud();
    });

    bus.on('offline:reward', ({ amount, seconds }) => {
      this.whenStarted(() => this.showOffline(amount, seconds));
    });
  }

  /** 背景小物のメモ（同じ object で minRebirths <= 現在の転生回数 の最大のもの） */
  private memoEl: HTMLElement | null = null;
  private memoTimer: number | undefined;
  private showBackdropNote(object: string, cx: number, cy: number): void {
    const r = store.data.rebirths ?? 0;
    let note: (typeof BACKDROP_NOTES)[number] | null = null;
    for (const n of BACKDROP_NOTES) {
      if (n.object === object && n.minRebirths <= r && (!note || n.minRebirths >= note.minRebirths)) note = n;
    }
    if (!note) return;
    this.audio.playSe('button');
    this.memoEl?.remove();
    clearTimeout(this.memoTimer);
    const memo = el('div', 'memo');
    memo.setAttribute('role', 'status');
    memo.append(el('i', 'memo-tape'), el('p', 'memo-text', note.text));
    const p = this.fx.toLocal(cx, cy);
    const w = this.fx.width;
    const h = this.fx.height;
    memo.style.left = `${Math.max(8, Math.min(w * 0.36, p.x - w * 0.3))}px`;
    const below = p.y < h * 0.5;
    if (below) memo.style.top = `${Math.min(h * 0.7, p.y + 16)}px`;
    else memo.style.bottom = `${Math.min(h * 0.7, h - p.y + 16)}px`;
    memo.addEventListener('click', () => close());
    this.root.append(memo);
    this.memoEl = memo;
    requestAnimationFrame(() => memo.classList.add('in'));
    const close = () => {
      memo.classList.remove('in');
      window.setTimeout(() => memo.remove(), 250);
      if (this.memoEl === memo) this.memoEl = null;
    };
    this.memoTimer = window.setTimeout(close, Math.max(4000, note.text.length * 110));
    this.fx.burst(p.x, p.y, { count: 6, shape: 'sparkle', speed: 80, life: 0.6, size: 5 });
  }

  private showOffline(amount: number, seconds: number): void {
    const box = el('div', 'offline');
    const portrait = new CharaPortrait('offline-chara');
    portrait.setExpression('smile');
    const amt = el('div', 'offline-amount');
    const ic = el('span', 'hud-ico');
    ic.innerHTML = ICONS.sugar;
    amt.append(ic, el('b', '', `+${formatNumber(amount)}`));
    box.append(
      portrait.el,
      el('p', 'offline-lead', `${formatDuration(seconds)} のあいだ、ミルティがおるすばんして おかしをつくっていたよ。`),
      el('div', 'offline-cap', 'つくっておいたスターシュガー'),
      amt,
    );
    const ok = button('btn btn-primary btn-big', 'ありがとう！', 'うけとる');
    const m = this.modals.open({ title: 'おかえりなさい！', kind: 'dialog', content: box, actions: [ok], noClose: true, cls: 'dialog-offline' });
    ok.addEventListener('click', () => {
      this.audio.playSe('collectBig');
      const p = this.ctx.centerOf(this.hud.sugarPill);
      this.fx.burst(this.fx.width / 2, this.fx.height / 2, { count: 40, speed: 280, life: 1.2 });
      this.fx.burst(p.x, p.y, { count: 16, speed: 120, colors: ['#ffd3ec', '#c9b6ff', '#ffffff'] });
      m.close(true);
      this.scheduleHud();
    });
  }
}
