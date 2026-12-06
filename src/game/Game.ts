import type {
  AudioAPI, EconomyView, GameAPI, MissionView, OutfitView, SeId, StageAPI, UpgradeView,
} from '../core/contracts';
import { bus } from '../core/events';
import { defaultSave, store } from '../core/store';
import type { CoinKind } from '../core/types';
import { COIN_INFO, COLLECTIBLES, COLLECTION_SETS, DIARY, PROFILE, VOICE_LINES } from '../data';
import type { CollectibleDef, DiaryEntry, ProfileEntry, VoiceLine, VoiceTrigger } from '../data/schema';
import {
  BALANCE, computeStats, exchangeSugar, medalReward, offlineReward, pickSpecialKind, rebirthRequirement,
  rebirthShards, rollCoinKind, sugarReward, type Stats,
} from './balance';
import { formatDuration, formatNumber } from './format';
import { findNewlyUnlocked, pickCollectible } from './items';
import { migrateSave } from './migrate';
import { MISSIONS, MISSION_MAP, conditionProgress, type MissionDef } from './missions';
import { OUTFITS, isOutfitId } from './outfits';
import {
  JACKPOT_SPIN_MS, SLOT_GAP_MS, SLOT_PARAMS, SLOT_ROLE_MAP, SLOT_STOCK_MAX, makeReels, pickSlotRole, slotDuration,
  type SlotRoleId,
} from './slot';
import { missionText, outfitText } from './texts';
import { AFFECTION_MAX_POINTS, affectionLevel, affectionProgress, contextFromSave, describeCondition, evaluateCondition } from './unlock';
import { BET_TABLE, UPGRADES, UPGRADE_MAP, effectText, isPermanent, upgradeCost, type UpgradeId } from './upgrades';
import { FALLBACK_LINES, VOICE_COOLDOWN_MS, VOICE_PRIORITY, pickVoiceLine } from './voice';

export interface GameData {
  collectibles: readonly CollectibleDef[];
  diary: readonly DiaryEntry[];
  profile: readonly ProfileEntry[];
  voiceLines: readonly VoiceLine[];
}

export interface GameOptions {
  /** データ差し替え（テスト用フィクスチャ） */
  data?: Partial<GameData>;
  rng?: () => number;
  /** false で requestAnimationFrame ループと window イベントを張らない（テスト用） */
  autoLoop?: boolean;
  /**
   * true で、UI が uiStarted() を呼ぶまでスロット保留の消化・ジャックポット再開を待つ
   * （タイトル表示中に裏で演出が流れて見逃さないように）。既定 false（テストはすぐ再開）
   */
  waitForUiStart?: boolean;
}

const STATE_EMIT_INTERVAL = 100;
const SAVE_INTERVAL = 10_000;
const UNLOCK_CHECK_INTERVAL = 1000;
const IDLE_MS = 30_000;
const TALK_AFFECTION_COOLDOWN = 20_000;
const SLOT_SLOW_VOICE_COOLDOWN = 20_000;

/** 第2イテレーションで追加したボイストリガー（データが無ければ発話しない） */
type NewTrigger = 'chucker' | 'slotReach' | 'slotWin' | 'slotLose' | 'jackpot' | 'mission' | 'outfit' | 'sugarExchange';

interface Scheduled {
  at: number;
  fn: () => void;
}

/**
 * コアロジック（経済・成長・進行）。
 * - 時間は内部クロック（tick の dt 累積）で管理し、テストから tick() で進められる。
 * - スタミナ・待機ロックなし。ゆめコインが尽きても「ミルティのおまけ」でその場で補充される。
 * - 通貨: ゆめコイン（投入用・残機）／スターシュガー（強化用）／月のかけら（永続強化）
 */
export class Game implements GameAPI {
  private readonly data: GameData;
  private readonly rng: () => number;
  private readonly autoLoop: boolean;
  /** UI がゲーム画面を表示済みか（false の間はスロット・ジャックポットを始めない） */
  private uiReady: boolean;
  /** uiStarted() 待ちの、リロード前に抽選中だったジャックポット */
  private resumeJackpotOnUi = false;

  private stats!: Stats;
  private clock = 0;
  private started = false;
  private unsubs: Array<() => void> = [];
  private rafId = 0;
  private lastFrame = 0;

  // フィーバー
  private inFever = false;
  private feverEndAt = 0;
  /** 今回のフィーバーで延長された合計(ms)。無限継続を防ぐため上限を設ける */
  private feverExtendedMs = 0;
  private feverAcc = 0;

  // 投入系
  private autoAcc = 0;
  private freeAcc = 0;
  private freeQueue: CoinKind[] = [];
  private lastCollectAt = -Infinity;

  // スロット・ジャックポット
  private slotBusy = false;
  private jackpotBusy = false;
  private forcedRoles: SlotRoleId[] = [];
  private forcedJackpot: boolean | null = null;
  /** 回転中のスロットの役（セーブ時に保存し、リロード後にまわし直す） */
  private spinningRole: SlotRoleId | null = null;
  private lastSlotScreen = { x: -1, y: -1 };
  private lastSlowVoiceAt = -Infinity;

  // スケジューラ
  private scheduled: Scheduled[] = [];

  // 発話・入力
  private lastInputAt = 0;
  private lastIdleAt = 0;
  private lastVoiceAt = -Infinity;
  private lastVoiceId: string | null = null;
  private lastTalkAffectionAt = -Infinity;

  // SE 間引き
  private lastCollectSeAt = -Infinity;
  private collectWindow: number[] = [];
  private lastBigAt = -Infinity;

  // 間引き emit / 定期処理
  private dirty = false;
  private gaugeDirty = false;
  private poolDirty = false;
  private lastStateEmit = -Infinity;
  private saveAcc = 0;
  private unlockDirty = true;
  private unlockAcc = 0;
  private hiddenAt: number | null = null;

  constructor(private stage: StageAPI, private audio: AudioAPI, opts: GameOptions = {}) {
    this.data = {
      collectibles: opts.data?.collectibles ?? COLLECTIBLES,
      diary: opts.data?.diary ?? DIARY,
      profile: opts.data?.profile ?? PROFILE,
      voiceLines: opts.data?.voiceLines ?? VOICE_LINES,
    };
    this.rng = opts.rng ?? Math.random;
    this.autoLoop = opts.autoLoop ?? true;
    this.uiReady = !opts.waitForUiStart;
    this.recompute();
  }

  // ───────────────────────── ライフサイクル ─────────────────────────

  start(): void {
    if (this.started) return;
    this.started = true;
    const d = store.data;
    const migrated = migrateSave(d);
    this.recompute();

    // 盤面
    let restored = false;
    if (d.board && (d.board.coins?.length ?? 0) > 0) {
      try {
        this.stage.restoreSnapshot(d.board);
        restored = true;
      } catch (e) {
        console.warn('[game] restoreSnapshot failed', e);
      }
    }
    if (!restored) this.stage.fillInitialBoard();
    this.applyStageParams();

    // フィーバー中にリロード／タブが破棄された場合は残り時間から再開する
    const feverRemain = d.stats.feverRemainMs ?? 0;
    if (Number.isFinite(feverRemain) && feverRemain > 0) this.resumeFever(feverRemain);

    this.unsubs.push(
      bus.on('coin:collected', (p) => this.onCoinCollected(p.kind, p.screenX, p.screenY)),
      bus.on('coin:lost', (p) => this.onCoinLost(p.kind)),
      bus.on('item:collected', (p) => this.onItemCollected(p.itemId)),
      bus.on('chucker:in', (p) => this.onChuckerIn(p.screenX, p.screenY)),
    );

    this.audio.playBgm('main');

    if (migrated) {
      bus.emit('toast', {
        text: `おかし屋さんがリニューアル！ スターシュガー ${formatNumber(migrated.sugar)} をプレゼント`,
        icon: '🍬',
      });
    }

    // オフライン報酬（時間が経たないと遊べない要素ではなく、純粋なおまけ）
    const last = store.loadedLastSavedAt;
    let returned = false;
    if (last) {
      const elapsed = (Date.now() - last) / 1000;
      if (elapsed >= BALANCE.offlineMinSeconds) returned = this.grantOffline(elapsed);
      if (returned) this.save();
    }
    if (!returned) this.say('start');

    // 保存されていたスロット保留を消化
    d.slotStock = Math.max(0, Math.min(SLOT_STOCK_MAX, Math.floor(d.slotStock || 0)));
    bus.emit('slot:stock', { count: d.slotStock });
    bus.emit('jackpot:pool', { pool: d.jackpotPool });
    // 回転中／ジャックポット抽選中に閉じた場合は、同じ役・同じ抽選をやり直す（リロードで権利が消えない・役の引き直しもできない）
    const pendingRole = d.flags.pendingSlot;
    const pendingJackpot = d.flags.pendingJackpot === true;
    delete d.flags.pendingSlot;
    delete d.flags.pendingJackpot;
    if (typeof pendingRole === 'string' && (pendingRole === 'miss' || SLOT_ROLE_MAP[pendingRole as SlotRoleId])) {
      this.forcedRoles.push(pendingRole as SlotRoleId);
      d.slotStock += 1;
      bus.emit('slot:stock', { count: d.slotStock });
    }
    if (pendingJackpot) {
      this.jackpotBusy = true;
      this.resumeJackpotOnUi = true;
    }
    if (this.uiReady) this.resumePending();

    this.checkUnlocks(true);
    this.flushState();

    if (this.autoLoop && typeof window !== 'undefined') {
      this.bindWindow();
      this.lastFrame = performance.now();
      const loop = (t: number) => {
        const dt = Math.min(250, Math.max(0, t - this.lastFrame));
        this.lastFrame = t;
        this.tick(dt);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  /** UI がタイトルを閉じてゲーム画面を見せはじめた（GameAPI） */
  uiStarted(): void {
    if (this.uiReady) return;
    this.uiReady = true;
    if (this.started) this.resumePending();
  }

  /** 保存されていたジャックポット抽選／スロット保留を、少し間をおいて再開する */
  private resumePending(): void {
    if (this.resumeJackpotOnUi) {
      this.resumeJackpotOnUi = false;
      this.schedule(1200, () => this.startJackpot(true));
    } else if (store.data.slotStock > 0) this.schedule(1200, () => this.startNextSpin());
  }

  /** テスト・再生成用：購読と各種ループを解除 */
  dispose(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    if (this.rafId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.started = false;
  }

  private bindWindow(): void {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        this.save();
        this.hiddenAt = Date.now();
        this.stage.setPaused(true);
      } else {
        this.stage.setPaused(false);
        this.lastFrame = performance.now();
        if (this.hiddenAt !== null) {
          const sec = (Date.now() - this.hiddenAt) / 1000;
          this.hiddenAt = null;
          if (sec >= BALANCE.offlineMinSeconds && this.grantOffline(sec)) this.save();
        }
      }
    };
    const onHide = () => this.save();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    this.unsubs.push(
      () => document.removeEventListener('visibilitychange', onVis),
      () => window.removeEventListener('pagehide', onHide),
    );
  }

  /** 1フレーム分の更新（dt はミリ秒） */
  tick(dt: number): void {
    this.clock += dt;
    const sec = dt / 1000;

    // スケジュール済み処理
    if (this.scheduled.length) {
      const due = this.scheduled.filter((s) => s.at <= this.clock);
      if (due.length) {
        this.scheduled = this.scheduled.filter((s) => s.at > this.clock);
        due.sort((a, b) => a.at - b.at).forEach((s) => s.fn());
      }
    }

    // フィーバー（無料コインが降る）
    if (this.inFever) {
      if (this.clock >= this.feverEndAt) this.endFever();
      else {
        this.feverAcc += sec * BALANCE.feverDropsPerSec;
        while (this.feverAcc >= 1) {
          if (this.stage.getCoinCount() >= BALANCE.freeCoinCap) {
            this.feverAcc = Math.min(this.feverAcc, 1);
            break;
          }
          this.feverAcc -= 1;
          this.dropFree(this.rollKind());
        }
      }
    }

    // オート投入（ゆめコインを消費。残りが少ないと止まる）
    if (this.stats.autoRate > 0) {
      this.autoAcc += sec * this.stats.autoRate;
      while (this.autoAcc >= 1) {
        const bet = this.stats.bet;
        if (this.stage.getCoinCount() >= BALANCE.autoCoinCap || store.data.coins < bet * BALANCE.autoReserveDrops) {
          this.autoAcc = Math.min(this.autoAcc, 1);
          break;
        }
        this.autoAcc -= 1;
        this.spendDrop(1);
        this.addStat('autoDropped', 1);
        this.dropFree(this.rollKind());
        if (this.rng() < this.stats.itemRate * 0.3) this.dropRandomItem();
      }
    }

    // 無料コインキュー（払い出しの溢れ分など）
    if (this.freeQueue.length) {
      this.freeAcc += sec * BALANCE.freeQueuePerSec;
      while (this.freeAcc >= 1 && this.freeQueue.length) {
        if (this.stage.getCoinCount() >= BALANCE.freeCoinCap) {
          this.freeAcc = Math.min(this.freeAcc, 1);
          break;
        }
        this.freeAcc -= 1;
        this.dropFree(this.freeQueue.shift()!);
      }
    } else this.freeAcc = 0;

    // 放置つぶやき
    if (this.clock - this.lastInputAt >= IDLE_MS && this.clock - this.lastIdleAt >= IDLE_MS) {
      this.lastIdleAt = this.clock;
      this.say('idle');
    }

    // 解放チェック（間引き）
    this.unlockAcc += dt;
    if (this.unlockDirty && this.unlockAcc >= UNLOCK_CHECK_INTERVAL) {
      this.unlockAcc = 0;
      this.checkUnlocks();
    }

    // 定期セーブ
    this.saveAcc += dt;
    if (this.saveAcc >= SAVE_INTERVAL) {
      this.saveAcc = 0;
      this.save();
    }

    if ((this.dirty || this.gaugeDirty || this.poolDirty) && this.clock - this.lastStateEmit >= STATE_EMIT_INTERVAL) this.flushState();
  }

  private flushState(): void {
    this.lastStateEmit = this.clock;
    if (this.gaugeDirty) {
      this.gaugeDirty = false;
      bus.emit('fever:gauge', { value: store.data.feverGauge });
    }
    if (this.poolDirty) {
      this.poolDirty = false;
      bus.emit('jackpot:pool', { pool: store.data.jackpotPool });
    }
    this.dirty = false;
    bus.emit('state:changed', {});
  }

  private markDirty(immediate = false): void {
    this.dirty = true;
    if (immediate) this.flushState();
  }

  private recompute(): void {
    this.stats = computeStats({ ...store.data, completedSets: this.completedSets() });
  }

  /** そろえたコレクションセット */
  private completedSets(): string[] {
    const c = store.data.collection;
    return COLLECTION_SETS.filter((s) => s.itemIds.length > 0 && s.itemIds.every((id) => (c[id]?.count ?? 0) > 0)).map((s) => s.id);
  }

  private applyStageParams(): void {
    const s = this.stats;
    this.stage.setPusher({ speed: s.pusherSpeed, stroke: s.pusherStroke });
    this.stage.setSideGuard(s.sideGuard);
    this.stage.setChucker({
      speed: s.chuckerSpeed,
      width: s.chuckerWidth * (this.inFever ? BALANCE.feverGateWidth : 1),
    });
  }

  // ───────────────────────── 投入 ─────────────────────────

  private effectiveSpecialRate(): number {
    const r = this.stats.specialRate * (this.inFever ? BALANCE.feverSpecialMult : 1);
    return Math.min(BALANCE.maxSpecialRate, r);
  }

  private rollKind(): CoinKind {
    return rollCoinKind(this.effectiveSpecialRate(), this.rng, this.stats.unicornWeight);
  }

  private randomX(): number {
    return (this.rng() * 2 - 1) * 0.85;
  }

  private dropFree(kind: CoinKind, x = this.randomX()): void {
    this.stage.dropCoin(x, kind);
    bus.emit('coin:dropped', { kind, xNorm: x });
  }

  /** n 回分の投入コストを払い、統計とジャックポットプールを進める */
  private spendDrop(n: number): void {
    const d = store.data;
    const bet = this.stats.bet;
    d.coins -= n * bet;
    d.totalDropped += n;
    this.addStat('dropped', n);
    d.jackpotPool += n * bet * BALANCE.jackpotPoolPerDrop * this.stats.poolRate;
    this.poolDirty = true;
    this.unlockDirty = true;
  }

  requestDrop(xNorm: number): void {
    const d = store.data;
    this.lastInputAt = this.clock;
    const bet = this.stats.bet;
    if (d.coins < bet && !this.giveOmake()) {
      this.se('error');
      return;
    }
    const n = Math.max(1, Math.min(this.stats.perTap, Math.floor(d.coins / bet)));
    this.spendDrop(n);
    const spread = 0.13;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * spread + (this.rng() - 0.5) * 0.04;
      const x = Math.max(-1, Math.min(1, xNorm + off));
      const kind = this.rollKind();
      this.stage.dropCoin(x, kind);
      bus.emit('coin:dropped', { kind, xNorm: x });
    }
    if (this.rng() < this.stats.itemRate) this.dropRandomItem();
    this.se('drop', { rate: 0.95 + this.rng() * 0.1 });
    this.markDirty();
  }

  /** 盤面が落ち着いているか（おまけを出してよいか） */
  private boardSettled(): boolean {
    return (
      !this.slotBusy && !this.jackpotBusy && store.data.slotStock <= 0 && !this.inFever &&
      this.freeQueue.length === 0 && this.clock - this.lastCollectAt >= BALANCE.omakeSettleMs
    );
  }

  /**
   * ミルティのおまけ：投入できないとき、盤面が落ち着いていればその場で補充（待ち時間なし）。
   * 盤面がまだ動いている（払い出し・スロット・フィーバー中）なら補充しない＝連打の抜け道にならない。
   */
  private giveOmake(): boolean {
    const d = store.data;
    if (!this.boardSettled()) {
      bus.emit('toast', { text: 'まだコインがうごいてるよ。ちょっとだけ見ててね', icon: '👀' });
      return false;
    }
    const amount = BALANCE.omakeDrops * BET_TABLE[this.stats.betMaxLevel];
    d.coins += amount;
    this.addStat('omake', 1);
    this.unlockDirty = true;
    bus.emit('coins:empty', {});
    bus.emit('toast', { text: `ミルティのおまけ！ ゆめコイン +${formatNumber(amount)}`, icon: '🎀' });
    this.say('empty');
    return true;
  }

  private dropRandomItem(): boolean {
    const def = pickCollectible(this.data.collectibles, contextFromSave(store.data), this.rng);
    if (!def) return false;
    this.stage.dropItem(def.id);
    return true;
  }

  // ───────────────────────── 獲得 ─────────────────────────

  private addCoins(amount: number): void {
    const d = store.data;
    d.coins += amount;
    d.totalEarned += amount;
    d.stats.runEarned = (d.stats.runEarned ?? 0) + amount;
    this.unlockDirty = true;
  }

  /** スターシュガーを得る（screenX < 0 は位置なし＝HUD 付近に表示） */
  private addSugar(amount: number, screenX = -1, screenY = -1): void {
    if (!(amount > 0)) return;
    const d = store.data;
    const a = Math.floor(amount);
    if (a <= 0) return;
    d.sugar += a;
    this.addStat('sugarEarned', a);
    this.addStat('runSugar', a);
    bus.emit('reward:sugar', { amount: a, screenX, screenY });
    this.unlockDirty = true;
  }

  private runSugar(): number {
    return store.data.stats.runSugar ?? 0;
  }

  private addStat(key: string, n: number): void {
    const s = store.data.stats;
    s[key] = (s[key] ?? 0) + n;
  }

  private addGauge(v: number): void {
    if (this.inFever || v <= 0) return;
    const d = store.data;
    const before = d.feverGauge;
    d.feverGauge = Math.min(1, d.feverGauge + v);
    if (d.feverGauge !== before) {
      this.gaugeDirty = true;
      if (before < 1 && d.feverGauge >= 1) {
        this.se('unlock');
        bus.emit('toast', { text: 'スターシャワーのじゅんびOK！', icon: '🌠' });
      }
    }
  }

  private onCoinCollected(kind: CoinKind, screenX: number, screenY: number): void {
    this.lastCollectAt = this.clock;
    const medals = medalReward(kind, this.stats, this.inFever);
    this.addCoins(medals);
    this.addStat('collected', 1);
    this.addStat(`collected_${kind}`, 1);
    bus.emit('reward:coins', { amount: medals, screenX, screenY, kind });
    const sugar = sugarReward(kind, this.stats, this.inFever);
    if (sugar > 0) this.addSugar(sugar, screenX, screenY);

    const g = this.stats.gaugeMult;
    switch (kind) {
      case 'dream':
        this.addGauge(BALANCE.gaugePerDream * g);
        break;
      case 'star':
        // ほしコイン：スロットの保留 +1
        this.addGauge(BALANCE.gaugePerSpecial * g);
        this.se('star');
        this.addSlotStock(screenX, screenY);
        break;
      case 'moon':
        if (this.inFever) this.extendFever(1000);
        else this.addGauge(BALANCE.gaugePerMoon * g);
        this.se('star', { rate: 0.8 });
        break;
      case 'heart':
        this.addGauge(BALANCE.gaugePerSpecial * g);
        this.addAffection(BALANCE.affectionPerHeart * this.stats.affectionMult);
        break;
      case 'unicorn':
        this.addGauge(BALANCE.gaugePerSpecial * g);
        this.se('collectBig');
        this.say('collectBig');
        break;
      case 'rainbow': {
        this.addGauge(BALANCE.gaugePerSpecial * g);
        const shards = Math.max(1, Math.round(this.stats.shardMult));
        this.addStat('pendingShards', shards);
        bus.emit('reward:shards', { amount: shards });
        bus.emit('toast', { text: `${COIN_INFO.rainbow?.name ?? 'にじコイン'}！ 月のかけら +${shards}（次の満ち欠けで確定）`, icon: '🌈' });
        this.se('jackpot', { volume: 0.6 });
        break;
      }
    }
    this.collectSe();
    this.markDirty();
  }

  /** 獲得SEの間引き：短時間に大量なら collectBig を1回 */
  private collectSe(): void {
    const now = this.clock;
    this.collectWindow.push(now);
    while (this.collectWindow.length && this.collectWindow[0] < now - 1000) this.collectWindow.shift();
    if (this.collectWindow.length >= 10 && now - this.lastBigAt > 1500) {
      this.lastBigAt = now;
      this.se('collectBig');
      if (this.collectWindow.length >= 18) this.say('collectBig');
      return;
    }
    if (now - this.lastCollectSeAt >= 60) {
      this.lastCollectSeAt = now;
      this.se('collect', { rate: 0.9 + this.rng() * 0.25 });
    }
  }

  private onCoinLost(kind: CoinKind): void {
    // 統計のみ（ロスで嫌な気持ちにさせない）
    this.addStat('lost', 1);
    this.addStat(`lost_${kind}`, 1);
  }

  private onItemCollected(itemId: string): void {
    const d = store.data;
    const entry = d.collection[itemId];
    this.addStat('itemsCollected', 1);
    if (entry && entry.count > 0) {
      entry.count += 1;
      this.se('item', { volume: 0.6 });
    } else {
      d.collection[itemId] = { count: 1, firstAt: Date.now() };
      bus.emit('collection:new', { itemId });
      this.se('item');
      this.say('newItem');
      this.addAffection(1 * this.stats.affectionMult);
      this.checkSetComplete(itemId);
    }
    this.unlockDirty = true;
    this.markDirty();
  }

  /** アイテム入手でセットがそろったら効果を反映して知らせる */
  private checkSetComplete(itemId: string): void {
    const c = store.data.collection;
    for (const s of COLLECTION_SETS) {
      if (!s.itemIds.includes(itemId)) continue;
      if (s.itemIds.every((id) => (c[id]?.count ?? 0) > 0)) {
        this.addStat('setsCompleted', 1);
        bus.emit('toast', { text: `セット「${s.name}」がそろった！ ${s.bonusText}`, icon: '🎁' });
        this.se('unlock');
        this.recompute();
        this.applyStageParams();
      }
    }
  }

  // ───────────────────────── ほしのゲート・スロット ─────────────────────────

  private onChuckerIn(screenX: number, screenY: number): void {
    this.addStat('chuckerIn', 1);
    this.unlockDirty = true;
    this.se('star', { rate: 1.2, volume: 0.8 });
    this.addSlotStock(screenX, screenY);
    if (this.clock - this.lastSlowVoiceAt >= SLOT_SLOW_VOICE_COOLDOWN && this.rng() < 0.25) {
      if (this.sayNew('chucker')) this.lastSlowVoiceAt = this.clock;
    }
  }

  /** スロットの保留 +1（最大 SLOT_STOCK_MAX。溢れた分は消える） */
  private addSlotStock(screenX = -1, screenY = -1): void {
    const d = store.data;
    if (screenX >= 0) this.lastSlotScreen = { x: screenX, y: screenY };
    if (d.slotStock >= SLOT_STOCK_MAX) {
      this.addStat('slotOverflow', 1);
      return;
    }
    d.slotStock += 1;
    bus.emit('slot:stock', { count: d.slotStock });
    this.startNextSpin();
    this.markDirty();
  }

  private startNextSpin(): void {
    const d = store.data;
    // タイトル表示中は保留をためるだけ（uiStarted() で消化を始める）
    if (!this.uiReady || this.slotBusy || this.jackpotBusy || d.slotStock <= 0) return;
    d.slotStock -= 1;
    bus.emit('slot:stock', { count: d.slotStock });
    this.slotBusy = true;
    const role = this.forcedRoles.length ? this.forcedRoles.shift()! : pickSlotRole(this.stats.slotLuck, this.rng);
    this.spinningRole = role;
    const { reels, reach } = makeReels(role, this.rng);
    this.addStat('slotSpins', 1);
    this.unlockDirty = true;
    bus.emit('slot:start', { reels, reach, resultId: role });
    this.se('roulette', { volume: 0.7 });
    if (reach) this.sayNew('slotReach');
    this.schedule(slotDuration(reach), () => {
      this.spinningRole = null;
      const label = this.applySlot(role);
      this.se(role === 'miss' ? 'rouletteStop' : 'collectBig', role === 'miss' ? { volume: 0.6 } : undefined);
      bus.emit('slot:result', { resultId: role, label });
      this.slotBusy = false;
      if (role === 'jackpot') this.startJackpot();
      else this.schedule(SLOT_GAP_MS, () => this.startNextSpin());
      this.markDirty();
    });
  }

  /** スロットの役を適用し、表示ラベルを返す */
  private applySlot(role: SlotRoleId): string {
    const s = this.stats;
    const P = SLOT_PARAMS;
    const unit = s.sugarUnit * s.slotRewardMult;
    const pos = this.lastSlotScreen;
    if (role !== 'miss') {
      this.addStat('slotWins', 1);
      if (role !== 'jackpot') this.sayNew('slotWin');
    }
    switch (role) {
      case 'sugarS': {
        const a = Math.max(1, Math.round(P.sugarS * unit));
        this.addSugar(a, pos.x, pos.y);
        return `スターシュガー +${formatNumber(a)}`;
      }
      case 'sugarM': {
        const a = Math.max(1, Math.round(P.sugarM * unit));
        this.addSugar(a, pos.x, pos.y);
        return `スターシュガー たくさん！ +${formatNumber(a)}`;
      }
      case 'coins': {
        const n = Math.max(1, Math.round(P.coinsPayout * s.slotRewardMult));
        this.payout(n);
        return `コインシャワー ${n}まい！`;
      }
      case 'fever':
        if (this.inFever) {
          const added = this.extendFever(5000);
          return added > 0 ? `スターシャワー +${Math.round(added / 1000)}秒！` : 'スターシャワー ちゅう！';
        }
        this.startFever();
        return 'スターシャワー はじまるよ！';
      case 'heart': {
        this.addAffection(P.heartAffection * s.affectionMult);
        const a = Math.max(1, Math.round(P.heartSugar * unit));
        this.addSugar(a, pos.x, pos.y);
        return `なかよし度アップ ＆ シュガー +${formatNumber(a)}`;
      }
      case 'item': {
        const a = Math.max(1, Math.round(P.itemSugar * unit));
        this.addSugar(a, pos.x, pos.y);
        return this.dropRandomItem() ? 'たからものが ころがってくるよ！' : `スターシュガー +${formatNumber(a)}`;
      }
      case 'jackpot':
        return 'ムーンジャックポット チャンス！';
      default:
        if (this.clock - this.lastSlowVoiceAt >= SLOT_SLOW_VOICE_COOLDOWN && this.rng() < 0.3) {
          if (this.sayNew('slotLose')) this.lastSlowVoiceAt = this.clock;
        }
        return 'ざんねん…';
    }
  }

  /** 盤面へコインを払い出す（盤面上限を超える分は無料キューへ） */
  private payout(count: number): void {
    const room = Math.max(0, BALANCE.freeCoinCap - this.stage.getCoinCount());
    const now = Math.min(count, room);
    if (now > 0) this.stage.payout(now, 'dream');
    for (let i = now; i < count; i++) this.freeQueue.push('dream');
    this.lastCollectAt = this.clock;
  }

  // ───────────────────────── ムーンジャックポット ─────────────────────────

  /** resumed = リロード前に始まっていた抽選のやり直し（回数は数え直さない） */
  private startJackpot(resumed = false): void {
    const d = store.data;
    this.jackpotBusy = true;
    if (!resumed) this.addStat('jackpotStarts', 1);
    this.unlockDirty = true;
    const bet = this.stats.bet;
    d.jackpotPool = Math.max(d.jackpotPool, BALANCE.jackpotSeed * bet);
    bus.emit('jackpot:start', { pool: d.jackpotPool });
    this.se('jackpot', { volume: 0.7 });
    this.say('jackpot');
    this.schedule(JACKPOT_SPIN_MS, () => {
      const win = this.forcedJackpot ?? this.rng() < this.stats.jackpotWinRate;
      this.forcedJackpot = null;
      if (win) {
        const amount = Math.floor(Math.max(d.jackpotPool, BALANCE.jackpotSeed * bet));
        const physical = Math.min(BALANCE.jackpotPhysicalMax, Math.floor(amount / bet));
        this.payout(physical);
        // 盤面に出した分（拾うとベット倍で戻る）を除いた残りは直接加算
        this.addCoins(Math.max(0, amount - physical * bet));
        d.jackpotPool = BALANCE.jackpotSeed * bet;
        this.addStat('jackpotWins', 1);
        this.se('jackpot');
        bus.emit('toast', { text: `ムーンジャックポット！！ ゆめコイン ${formatNumber(amount)}`, icon: '🌕' });
        bus.emit('jackpot:result', { win: true, amount });
        this.sayNew('jackpot');
      } else {
        const sugar = Math.max(1, Math.round(BALANCE.jackpotConsolation * this.stats.sugarUnit));
        this.addSugar(sugar);
        bus.emit('toast', { text: `おしい！ ざんねん賞 スターシュガー +${formatNumber(sugar)}`, icon: '🍬' });
        bus.emit('jackpot:result', { win: false, amount: sugar });
        this.sayNew('slotLose');
      }
      this.poolDirty = true;
      this.jackpotBusy = false;
      this.schedule(SLOT_GAP_MS * 2, () => this.startNextSpin());
      this.markDirty(true);
    });
  }

  // ───────────────────────── なかよし度 ─────────────────────────

  private addAffection(points: number): void {
    if (points <= 0) return;
    const d = store.data;
    const before = affectionLevel(d.affection);
    d.affection = Math.min(d.affection + points, Math.max(AFFECTION_MAX_POINTS * 4, 1e5));
    const level = affectionLevel(d.affection);
    bus.emit('affection:changed', { value: d.affection, level });
    if (level > before) {
      this.se('unlock');
      this.say('affectionUp');
    }
    this.unlockDirty = true;
    this.markDirty();
  }

  /** UI 用：なかよし度の詳細 */
  getAffection(): { value: number; level: number; name: string; progress: number; next: number | null } {
    return { value: store.data.affection, ...affectionProgress(store.data.affection) };
  }

  // ───────────────────────── フィーバー ─────────────────────────

  triggerFever(): boolean {
    this.lastInputAt = this.clock;
    if (this.inFever || store.data.feverGauge < 1) {
      this.se('error');
      return false;
    }
    store.data.feverGauge = 0;
    this.startFever();
    return true;
  }

  /** フィーバー開始（ゲージは呼び出し側で消費する。スロット役ではゲージを使わない） */
  private startFever(): void {
    const d = store.data;
    this.inFever = true;
    this.feverEndAt = this.clock + this.stats.feverDurationMs;
    this.feverExtendedMs = 0;
    this.feverAcc = 0;
    d.feverCount += 1;
    this.gaugeDirty = true;
    this.stage.setFever(true);
    this.applyStageParams();
    this.audio.playBgm('fever');
    this.se('feverStart');
    bus.emit('fever:start', { durationMs: this.stats.feverDurationMs });
    this.say('feverStart');
    this.unlockDirty = true;
    this.markDirty(true);
  }

  /**
   * フィーバー延長。1回のフィーバーで延長できるのは基本時間の50%まで
   * （つきコインやスロット役で延長され続けて終わらなくなるのを防ぐ）。実際に延長した ms を返す。
   */
  private extendFever(ms: number): number {
    const cap = this.stats.feverDurationMs * 0.5;
    const add = Math.max(0, Math.min(ms, cap - this.feverExtendedMs));
    this.feverExtendedMs += add;
    this.feverEndAt += add;
    return add;
  }

  /** セーブから復元したフィーバーを残り時間で再開（回数・ゲージは変更しない） */
  private resumeFever(remainMs: number): void {
    this.inFever = true;
    this.feverEndAt = this.clock + Math.min(remainMs, this.stats.feverDurationMs * 1.5);
    this.feverExtendedMs = this.stats.feverDurationMs * 0.5;
    this.feverAcc = 0;
    this.stage.setFever(true);
    this.applyStageParams();
    this.audio.playBgm('fever');
    bus.emit('fever:start', { durationMs: this.feverEndAt - this.clock });
  }

  private endFever(): void {
    if (!this.inFever) return;
    this.inFever = false;
    this.stage.setFever(false);
    this.applyStageParams();
    this.audio.playBgm('main');
    this.se('feverEnd');
    bus.emit('fever:end', {});
    this.say('feverEnd');
    this.addAffection(0.5 * this.stats.affectionMult);
    this.markDirty(true);
  }

  private schedule(delayMs: number, fn: () => void): void {
    this.scheduled.push({ at: this.clock + delayMs, fn });
  }

  // ───────────────────────── 両替・ベット ─────────────────────────

  exchange(amountCoins: number): number {
    this.lastInputAt = this.clock;
    const d = store.data;
    const s = this.stats;
    const reserve = this.exchangeReserve();
    const max = Math.max(0, Math.floor(d.coins - reserve));
    const want = Math.floor(Math.min(Number.isFinite(amountCoins) ? amountCoins : 0, max));
    const sugar = exchangeSugar(want, s);
    if (sugar < 1) {
      this.se('error');
      return 0;
    }
    // シュガーに換算されない端数は手元に残す
    const used = Math.min(want, Math.ceil((sugar * s.exchangeRate) / (s.sugarMult * s.exchangeMult)));
    d.coins -= used;
    this.addStat('exchanged', used);
    this.addSugar(sugar);
    this.se('upgrade', { rate: 1.2 });
    this.sayNew('sugarExchange');
    this.unlockDirty = true;
    this.markDirty(true);
    return sugar;
  }

  private exchangeReserve(): number {
    return BALANCE.exchangeReserveDrops * this.stats.bet;
  }

  setBet(level: number): boolean {
    this.lastInputAt = this.clock;
    if (!Number.isFinite(level)) return false;
    const lv = Math.floor(level);
    if (lv < 0 || lv > this.stats.betMaxLevel) {
      this.se('error');
      return false;
    }
    store.data.flags.betLevel = lv;
    this.recompute();
    this.se('button');
    this.markDirty(true);
    return true;
  }

  getEconomy(): EconomyView {
    const d = store.data;
    const s = this.stats;
    return {
      coins: d.coins,
      sugar: d.sugar,
      bet: s.bet,
      betLevel: s.betLevel,
      betMaxLevel: s.betMaxLevel,
      betOptions: BET_TABLE.slice(0, s.betMaxLevel + 1),
      exchangeRate: s.exchangeRate,
      sugarPerCoin: (s.sugarMult * s.exchangeMult) / s.exchangeRate,
      exchangeMax: Math.max(0, Math.floor(d.coins - this.exchangeReserve())),
      exchangeReserve: this.exchangeReserve(),
      slotStock: d.slotStock,
      slotStockMax: SLOT_STOCK_MAX,
      slotBusy: this.slotBusy || this.jackpotBusy,
      jackpotPool: d.jackpotPool,
      jackpotWinRate: s.jackpotWinRate,
      runSugar: this.runSugar(),
    };
  }

  // ───────────────────────── アップグレード ─────────────────────────

  private isUpgradeLocked(id: UpgradeId): { locked: boolean; hint?: string } {
    const def = UPGRADE_MAP[id];
    const d = store.data;
    if (d.flags.debugUnlockAll) return { locked: false };
    if (def.currency === 'shards' && d.rebirths === 0 && d.moonShards <= 0) {
      return { locked: true, hint: 'はじめての「月の満ち欠け」で解放' };
    }
    if (def.unlock && !evaluateCondition(def.unlock, contextFromSave(d))) {
      return { locked: true, hint: def.unlockHint ?? describeCondition(def.unlock) };
    }
    return { locked: false };
  }

  getUpgrades(): UpgradeView[] {
    const d = store.data;
    return UPGRADES.map((def) => {
      const level = Math.min(def.maxLevel, d.upgrades[def.id] ?? 0);
      const maxed = level >= def.maxLevel;
      const cost = maxed ? 0 : upgradeCost(def, level);
      const wallet = def.currency === 'sugar' ? d.sugar : d.moonShards;
      const { locked, hint } = this.isUpgradeLocked(def.id);
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        icon: def.icon,
        level,
        maxLevel: def.maxLevel,
        cost,
        currency: def.currency,
        affordable: !locked && !maxed && wallet >= cost,
        effectText: effectText(def, level),
        locked,
        unlockHint: locked ? hint : undefined,
      };
    });
  }

  buyUpgrade(id: string): boolean {
    this.lastInputAt = this.clock;
    const def = UPGRADE_MAP[id as UpgradeId];
    const d = store.data;
    if (!def) return false;
    const level = d.upgrades[id] ?? 0;
    if (level >= def.maxLevel || this.isUpgradeLocked(def.id).locked) {
      this.se('error');
      return false;
    }
    const cost = upgradeCost(def, level);
    if (def.currency === 'sugar') {
      if (d.sugar < cost) return this.fail();
      d.sugar -= cost;
    } else {
      if (d.moonShards < cost) return this.fail();
      d.moonShards -= cost;
    }
    d.upgrades[id] = level + 1;
    // ベットを買ったら新しいベットに切り替える（あとから下げられる）
    if (id === 'bet') d.flags.betLevel = level + 1;
    this.recompute();
    this.applyStageParams();
    this.addStat('upgradesBought', 1);
    this.se('upgrade');
    bus.emit('upgrade:bought', { id, level: level + 1 });
    this.say('upgrade');
    this.unlockDirty = true;
    this.markDirty(true);
    return true;
  }

  private fail(): false {
    this.se('error');
    return false;
  }

  // ───────────────────────── ミッション ─────────────────────────

  private missionReward(def: MissionDef): { sugar: number; shards: number; outfit?: string } {
    const s = this.stats;
    const unit = BET_TABLE[s.betMaxLevel] * s.sugarMult * s.missionRewardMult;
    return {
      sugar: def.reward.sugarUnits ? Math.max(1, Math.round(def.reward.sugarUnits * unit)) : 0,
      shards: def.reward.shards ?? 0,
      outfit: def.reward.outfit,
    };
  }

  getMissions(): MissionView[] {
    const d = store.data;
    const ctx = contextFromSave(d);
    return MISSIONS.map((def) => {
      const st = d.missions[def.id];
      const t = missionText(def.id);
      const p = conditionProgress(def.condition, ctx);
      const reward = this.missionReward(def);
      const parts: string[] = [];
      if (reward.sugar) parts.push(`スターシュガー ${formatNumber(reward.sugar)}`);
      if (reward.shards) parts.push(`月のかけら ${reward.shards}`);
      if (reward.outfit) parts.push(`いしょう「${outfitText(reward.outfit).name}」`);
      return {
        id: def.id,
        name: t.name,
        description: t.description || describeCondition(def.condition, this.itemName, (id) => missionText(id).name, (id) => outfitText(id).name),
        category: def.category,
        done: !!st?.done,
        claimed: !!st?.claimed,
        current: Math.min(p.current, p.target),
        target: p.target,
        reward,
        rewardText: parts.join(' ＋ '),
      };
    });
  }

  private itemName = (id: string): string => this.data.collectibles.find((c) => c.id === id)?.name ?? '？？？';

  claimMission(id: string): boolean {
    this.lastInputAt = this.clock;
    const def = MISSION_MAP[id];
    const d = store.data;
    const st = d.missions[id];
    if (!def || !st?.done || st.claimed) {
      this.se('error');
      return false;
    }
    const r = this.missionReward(def);
    st.claimed = true;
    if (r.sugar) this.addSugar(r.sugar);
    if (r.shards) {
      d.moonShards += r.shards;
      bus.emit('reward:shards', { amount: r.shards });
    }
    if (r.outfit) this.unlockOutfit(r.outfit);
    this.addStat('missionsClaimed', 1);
    this.se('upgrade');
    this.unlockDirty = true;
    this.markDirty(true);
    return true;
  }

  private checkMissions(): void {
    const d = store.data;
    const ctx = contextFromSave(d);
    for (const def of MISSIONS) {
      const st = d.missions[def.id];
      if (st?.done) continue;
      if (evaluateCondition(def.condition, ctx)) {
        d.missions[def.id] = { done: true, claimed: false };
        bus.emit('mission:complete', { missionId: def.id });
        this.se('unlock');
        this.sayNew('mission');
        this.unlockDirty = true;
        this.markDirty();
      }
    }
  }

  // ───────────────────────── 衣装 ─────────────────────────

  getOutfits(): OutfitView[] {
    const d = store.data;
    return OUTFITS.map((o) => {
      const t = outfitText(o.id);
      return {
        id: o.id,
        name: t.name,
        description: t.description,
        icon: o.icon,
        unlocked: d.outfits.includes(o.id),
        equipped: d.outfit === o.id,
        hint: o.hint,
      };
    });
  }

  setOutfit(id: string): boolean {
    this.lastInputAt = this.clock;
    const d = store.data;
    if (!isOutfitId(id) || !d.outfits.includes(id)) {
      this.se('error');
      return false;
    }
    if (d.outfit === id) return true;
    d.outfit = id;
    bus.emit('outfit:changed', { outfitId: id });
    this.se('button');
    this.markDirty(true);
    return true;
  }

  private unlockOutfit(id: string): boolean {
    const d = store.data;
    if (!isOutfitId(id) || d.outfits.includes(id)) return false;
    d.outfits.push(id);
    bus.emit('outfit:unlocked', { outfitId: id });
    this.se('unlock');
    this.sayNew('outfit');
    this.unlockDirty = true;
    this.markDirty();
    return true;
  }

  private checkOutfits(): void {
    const ctx = contextFromSave(store.data);
    for (const o of OUTFITS) {
      if (o.condition && evaluateCondition(o.condition, ctx)) this.unlockOutfit(o.id);
    }
  }

  // ───────────────────────── 転生（月の満ち欠け） ─────────────────────────

  getRebirthPreview(): { available: boolean; shards: number; requirement: string } {
    const d = store.data;
    const req = rebirthRequirement(d.rebirths);
    const run = this.runSugar();
    const pending = d.stats.pendingShards ?? 0;
    const available = run >= req;
    const shards = (available ? rebirthShards(run, d.rebirths, this.stats.shardMult) : 0) + pending;
    const requirement = available
      ? `月が満ちたよ！ 月のかけら ${formatNumber(shards)}こ を手に入れて、はじめからやりなおせるよ`
      : `この夜のあいだに スターシュガーを ${formatNumber(req)} 集めると月が満ちるよ（いま ${formatNumber(run)}）`;
    return { available, shards, requirement };
  }

  rebirth(): boolean {
    const p = this.getRebirthPreview();
    if (!p.available) {
      this.se('error');
      return false;
    }
    const d = store.data;
    if (this.inFever) this.endFever();
    d.moonShards += p.shards;
    d.rebirths += 1;
    for (const k of Object.keys(d.upgrades)) if (!isPermanent(k)) delete d.upgrades[k];
    delete d.flags.betLevel;
    d.feverGauge = 0;
    d.sugar = 0;
    d.slotStock = 0;
    d.jackpotPool = 0;
    d.stats.runEarned = 0;
    d.stats.runSugar = 0;
    d.stats.pendingShards = 0;
    d.stats.shardsEarned = (d.stats.shardsEarned ?? 0) + p.shards;
    d.board = undefined;
    this.freeQueue = [];
    this.forcedRoles = [];
    this.scheduled = [];
    this.slotBusy = this.jackpotBusy = false;
    this.resumeJackpotOnUi = false;
    this.spinningRole = null;
    this.autoAcc = this.freeAcc = 0;
    this.recompute();
    d.coins = UPGRADE_MAP.m_purse.effect(d.upgrades['m_purse'] ?? 0);
    this.stage.fillInitialBoard();
    this.applyStageParams();
    this.gaugeDirty = true;
    this.poolDirty = true;
    bus.emit('slot:stock', { count: 0 });
    bus.emit('rebirth', { count: d.rebirths });
    this.se('jackpot');
    this.say('rebirth');
    this.unlockDirty = true;
    this.checkUnlocks();
    this.markDirty(true);
    this.save();
    return true;
  }

  // ───────────────────────── オフライン ─────────────────────────

  /** オフライン報酬（スターシュガー）を付与（付与したら true） */
  private grantOffline(seconds: number): boolean {
    const r = offlineReward(seconds, this.stats);
    if (r.amount <= 0) return false;
    this.addSugar(r.amount);
    this.addStat('offlineSeconds', r.seconds);
    bus.emit('offline:reward', { amount: r.amount, seconds: r.seconds });
    this.say('return');
    this.markDirty(true);
    return true;
  }

  // ───────────────────────── 解放チェック ─────────────────────────

  private checkUnlocks(silent = false): void {
    this.unlockDirty = false;
    const d = store.data;
    const ctx = contextFromSave(d);
    const newDiary = findNewlyUnlocked(this.data.diary, d.diaryUnlocked, ctx);
    for (const id of newDiary) {
      d.diaryUnlocked.push(id);
      bus.emit('diary:unlocked', { entryId: id });
    }
    const newProfile = findNewlyUnlocked(this.data.profile, d.profileUnlocked, ctx);
    for (const id of newProfile) {
      d.profileUnlocked.push(id);
      bus.emit('profile:unlocked', { entryId: id });
    }
    d.stats.diaryCount = d.diaryUnlocked.length;
    if ((newDiary.length || newProfile.length) && !silent) {
      this.se('unlock');
      if (newDiary.length) this.say('diary');
    }
    if (newDiary.length || newProfile.length) this.markDirty();
    this.checkMissions();
    this.checkOutfits();
  }

  // ───────────────────────── キャラ発話・SE ─────────────────────────

  talkToChara(): void {
    this.lastInputAt = this.clock;
    this.addStat('talks', 1);
    this.unlockDirty = true;
    this.se('talk');
    this.say('tap');
    if (this.clock - this.lastTalkAffectionAt >= TALK_AFFECTION_COOLDOWN) {
      this.lastTalkAffectionAt = this.clock;
      this.addAffection(0.5 * this.stats.affectionMult);
    }
  }

  /** 第2イテレーションのトリガー（VoiceTrigger 型への追加はシナリオ担当）。該当行が無ければ喋らない */
  private sayNew(trigger: NewTrigger): boolean {
    return this.say(trigger);
  }

  /** 任意トリガーで喋らせる。喋ったら true（該当行もフォールバックも無ければ false） */
  say(trigger: VoiceTrigger): boolean {
    if (!VOICE_PRIORITY.has(trigger) && this.clock - this.lastVoiceAt < VOICE_COOLDOWN_MS / this.stats.talkRate) return false;
    const line = pickVoiceLine(this.data.voiceLines, trigger, store.data.affection, this.lastVoiceId, this.rng);
    if (line) {
      this.lastVoiceAt = this.clock;
      this.lastVoiceId = line.id;
      bus.emit('chara:say', { lineId: line.id, text: line.text, expression: line.expression, voice: line.id });
      this.audio.playVoice(line.id);
      return true;
    }
    const fb = FALLBACK_LINES[trigger];
    if (fb && fb.length) {
      const f = fb[Math.floor(this.rng() * fb.length)];
      this.lastVoiceAt = this.clock;
      bus.emit('chara:say', { lineId: `fallback_${trigger}`, text: f.text, expression: f.expression });
      return true;
    }
    return false;
  }

  private se(id: SeId, opts?: { volume?: number; rate?: number }): void {
    this.audio.playSe(id, opts);
  }

  // ───────────────────────── 表示用 ─────────────────────────

  getDerived() {
    const s = this.stats;
    return {
      /** ゆめコイン1枚あたりの払い戻し枚数（＝ベット × フィーバー倍率） */
      coinValue: s.bet * (this.inFever ? s.feverMult : 1),
      autoDropPerSec: s.autoRate,
      specialRate: this.effectiveSpecialRate(),
      feverReady: !this.inFever && store.data.feverGauge >= 1,
      inFever: this.inFever,
      feverRemainMs: this.inFever ? Math.max(0, this.feverEndAt - this.clock) : 0,
    };
  }

  /** UI 用の追加情報 */
  getExtra() {
    const d = store.data;
    return {
      feverGauge: d.feverGauge,
      feverDurationMs: this.stats.feverDurationMs,
      feverMult: this.stats.feverMult,
      perTap: this.stats.perTap,
      bet: this.stats.bet,
      sugar: d.sugar,
      sugarUnit: this.stats.sugarUnit,
      pendingShards: d.stats.pendingShards ?? 0,
      runEarned: d.stats.runEarned ?? 0,
      runSugar: this.runSugar(),
      offlineCapText: formatDuration(this.stats.offlineCapHours * 3600),
      slotStock: d.slotStock,
      jackpotPool: d.jackpotPool,
      missionsClaimable: MISSIONS.filter((m) => d.missions[m.id]?.done && !d.missions[m.id]?.claimed).length,
    };
  }

  // ───────────────────────── セーブ ─────────────────────────

  save(): void {
    const d = store.data;
    d.stats.feverRemainMs = this.inFever ? Math.max(0, Math.round(this.feverEndAt - this.clock)) : 0;
    if (this.spinningRole) d.flags.pendingSlot = this.spinningRole;
    else delete d.flags.pendingSlot;
    if (this.jackpotBusy) d.flags.pendingJackpot = true;
    else delete d.flags.pendingJackpot;
    try {
      store.data.board = this.stage.getSnapshot();
    } catch (e) {
      console.warn('[game] getSnapshot failed', e);
    }
    store.save();
  }

  resetAll(): void {
    if (this.inFever) {
      this.inFever = false;
      this.stage.setFever(false);
      this.audio.playBgm('main');
      bus.emit('fever:end', {});
    }
    try {
      store.reset();
    } catch {
      // localStorage が使えない環境（テスト等）でもメモリ上はリセットする
      store.data = defaultSave();
      store.loadedLastSavedAt = null;
    }
    store.data.flags.econV2 = true;
    this.freeQueue = [];
    this.scheduled = [];
    this.forcedRoles = [];
    this.slotBusy = this.jackpotBusy = false;
    this.spinningRole = null;
    this.autoAcc = this.freeAcc = this.feverAcc = 0;
    this.recompute();
    this.stage.fillInitialBoard();
    this.applyStageParams();
    this.gaugeDirty = true;
    this.poolDirty = true;
    bus.emit('slot:stock', { count: 0 });
    this.markDirty(true);
    this.say('start');
  }

  // ───────────────────────── デバッグ ─────────────────────────

  debug = {
    addCoins: (n: number) => {
      this.addCoins(n);
      this.markDirty(true);
    },
    addShards: (n: number) => {
      store.data.moonShards += n;
      this.markDirty(true);
    },
    addSugar: (n: number) => {
      this.addSugar(n);
      this.markDirty(true);
    },
    forceFever: () => {
      if (this.inFever) {
        // 通常の延長と同じ上限（基本時間の1.5倍まで）を守る
        this.extendFever(this.stats.feverDurationMs);
        this.markDirty(true);
        return;
      }
      store.data.feverGauge = 0;
      this.startFever();
    },
    /** 第1イテレーションの互換：ゲート入賞と同じ */
    forceRoulette: () => this.onChuckerIn(-1, -1),
    forceChucker: () => this.onChuckerIn(-1, -1),
    forceSlot: (roleId: string) => {
      const role = (roleId === 'miss' || SLOT_ROLE_MAP[roleId as SlotRoleId]) ? (roleId as SlotRoleId) : 'miss';
      this.forcedRoles.push(role);
      const d = store.data;
      // 保留が満タンでも確実にまわす
      d.slotStock = Math.min(SLOT_STOCK_MAX + this.forcedRoles.length, d.slotStock + 1);
      bus.emit('slot:stock', { count: d.slotStock });
      this.startNextSpin();
      this.markDirty(true);
    },
    forceJackpot: (win?: boolean) => {
      if (this.jackpotBusy) return;
      this.forcedJackpot = typeof win === 'boolean' ? win : null;
      if (this.slotBusy) {
        this.forcedRoles.unshift('jackpot');
        store.data.slotStock += 1;
        return;
      }
      this.startJackpot();
    },
    completeAllMissions: () => {
      const d = store.data;
      for (const m of MISSIONS) {
        if (!d.missions[m.id]?.done) {
          d.missions[m.id] = { done: true, claimed: false };
          bus.emit('mission:complete', { missionId: m.id });
        }
      }
      this.markDirty(true);
    },
    unlockAllOutfits: () => {
      for (const o of OUTFITS) this.unlockOutfit(o.id);
      this.markDirty(true);
    },
    unlockAll: () => {
      const d = store.data;
      d.flags.debugUnlockAll = true;
      for (const c of this.data.collectibles) {
        if (!d.collection[c.id]) {
          d.collection[c.id] = { count: 1, firstAt: Date.now() };
          bus.emit('collection:new', { itemId: c.id });
        }
      }
      for (const e of this.data.diary) {
        if (!d.diaryUnlocked.includes(e.id)) {
          d.diaryUnlocked.push(e.id);
          bus.emit('diary:unlocked', { entryId: e.id });
        }
      }
      for (const e of this.data.profile) {
        if (!d.profileUnlocked.includes(e.id)) {
          d.profileUnlocked.push(e.id);
          bus.emit('profile:unlocked', { entryId: e.id });
        }
      }
      this.markDirty(true);
    },
    dropSpecial: (kind: CoinKind) => this.dropFree(kind),
    setTimeSkip: (seconds: number) => {
      this.grantOffline(seconds);
    },
    maxAffection: () => this.addAffection(Math.max(0, AFFECTION_MAX_POINTS - store.data.affection)),
  };

  /** テスト用：内部状態の参照 */
  get _clock(): number {
    return this.clock;
  }

  /** ランダムな特殊コインを落とす（デバッグパネル用） */
  debugDropRandomSpecial(): void {
    this.dropFree(pickSpecialKind(this.rng, this.stats.unicornWeight));
  }
}
