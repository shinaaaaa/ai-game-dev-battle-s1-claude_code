import type { AudioAPI, GameAPI, SeId, StageAPI, UpgradeView } from '../core/contracts';
import { bus } from '../core/events';
import { defaultSave, store } from '../core/store';
import type { CoinKind } from '../core/types';
import { COIN_INFO, COLLECTIBLES, DIARY, PROFILE, VOICE_LINES } from '../data';
import type { CollectibleDef, DiaryEntry, ProfileEntry, VoiceLine, VoiceTrigger } from '../data/schema';
import {
  BALANCE, coinReward, computeStats, offlineReward, pickSpecialKind, rebirthRequirement, rebirthShards, rollCoinKind,
  type Stats,
} from './balance';
import { formatDuration, formatNumber } from './format';
import { findNewlyUnlocked, pickCollectible } from './items';
import { ROULETTE_PARAMS, ROULETTE_SEGMENTS, ROULETTE_SPIN_MS, pickRouletteIndex } from './roulette';
import { AFFECTION_MAX_POINTS, affectionLevel, affectionProgress, contextFromSave, describeCondition, evaluateCondition } from './unlock';
import { UPGRADES, UPGRADE_MAP, effectText, isPermanent, upgradeCost, type UpgradeId } from './upgrades';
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
}

const STATE_EMIT_INTERVAL = 100;
const SAVE_INTERVAL = 10_000;
const UNLOCK_CHECK_INTERVAL = 1000;
const IDLE_MS = 30_000;
const TALK_AFFECTION_COOLDOWN = 20_000;

interface Scheduled {
  at: number;
  fn: () => void;
}

/**
 * コアロジック（経済・成長・進行）。
 * - 時間は内部クロック（tick の dt 累積）で管理し、テストから tick() で進められる。
 * - スタミナ・待機ロックは一切なし。タップ・フィーバー・ルーレットはいつでも連続実行できる。
 */
export class Game implements GameAPI {
  private readonly data: GameData;
  private readonly rng: () => number;
  private readonly autoLoop: boolean;

  private stats!: Stats;
  private clock = 0;
  private started = false;
  private unsubs: Array<() => void> = [];
  private rafId = 0;
  private lastFrame = 0;

  // フィーバー
  private inFever = false;
  private feverEndAt = 0;
  private feverAcc = 0;

  // 投入系
  private autoAcc = 0;
  private freeAcc = 0;
  private freeQueue: CoinKind[] = [];

  // ルーレット
  private rouletteQueue = 0;
  private rouletteBusy = false;
  private rouletteScreen = { x: 0, y: 0 };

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
    this.recompute();
  }

  // ───────────────────────── ライフサイクル ─────────────────────────

  start(): void {
    if (this.started) return;
    this.started = true;
    const d = store.data;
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
    // （発動時にゲージは 0 になっているので、再開しないとフィーバーが丸ごと失われる）
    const feverRemain = d.stats.feverRemainMs ?? 0;
    if (Number.isFinite(feverRemain) && feverRemain > 0) this.resumeFever(feverRemain);

    this.unsubs.push(
      bus.on('coin:collected', (p) => this.onCoinCollected(p.kind, p.screenX, p.screenY)),
      bus.on('coin:lost', (p) => this.onCoinLost(p.kind)),
      bus.on('item:collected', (p) => this.onItemCollected(p.itemId)),
    );

    this.audio.playBgm('main');

    // オフライン報酬（時間が経たないと遊べない要素ではなく、純粋なおまけ）
    const last = store.loadedLastSavedAt;
    let returned = false;
    if (last) {
      const elapsed = (Date.now() - last) / 1000;
      if (elapsed >= BALANCE.offlineMinSeconds) returned = this.grantOffline(elapsed);
      if (returned) this.save();
    }
    if (!returned) this.say('start');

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
          // 付与したら即セーブして lastSavedAt を進める（次の定期セーブ前に落ちると、次回起動時に同じ時間ぶん再付与されるため）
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

    // フィーバー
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

    // オートドロップ
    if (this.stats.autoRate > 0) {
      this.autoAcc += sec * this.stats.autoRate;
      while (this.autoAcc >= 1) {
        if (this.stage.getCoinCount() >= BALANCE.autoCoinCap) {
          this.autoAcc = Math.min(this.autoAcc, 1);
          break;
        }
        this.autoAcc -= 1;
        this.dropFree(this.rollKind());
        store.data.totalDropped += 1;
        this.addStat('autoDropped', 1);
        if (this.rng() < this.stats.itemRate * 0.3) this.dropRandomItem();
      }
    }

    // 無料コインキュー（コインの雨・ジャックポット等）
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

    if ((this.dirty || this.gaugeDirty) && this.clock - this.lastStateEmit >= STATE_EMIT_INTERVAL) this.flushState();
  }

  private flushState(): void {
    this.lastStateEmit = this.clock;
    if (this.gaugeDirty) {
      this.gaugeDirty = false;
      bus.emit('fever:gauge', { value: store.data.feverGauge });
    }
    this.dirty = false;
    bus.emit('state:changed', {});
  }

  private markDirty(immediate = false): void {
    this.dirty = true;
    if (immediate) this.flushState();
  }

  private recompute(): void {
    this.stats = computeStats(store.data);
  }

  private applyStageParams(): void {
    this.stage.setPusher({ speed: this.stats.pusherSpeed, stroke: this.stats.pusherStroke });
    this.stage.setSideGuard(this.stats.sideGuard);
  }

  // ───────────────────────── 投入 ─────────────────────────

  private effectiveSpecialRate(): number {
    const r = this.stats.specialRate * (this.inFever ? BALANCE.feverSpecialMult : 1);
    return Math.min(BALANCE.maxSpecialRate, r);
  }

  private rollKind(): CoinKind {
    return rollCoinKind(this.effectiveSpecialRate(), this.rng);
  }

  private randomX(): number {
    return (this.rng() * 2 - 1) * 0.85;
  }

  private dropFree(kind: CoinKind, x = this.randomX()): void {
    this.stage.dropCoin(x, kind);
    bus.emit('coin:dropped', { kind, xNorm: x });
  }

  requestDrop(xNorm: number): void {
    const d = store.data;
    this.lastInputAt = this.clock;
    const want = this.stats.perTap;
    if (d.coins < 1) this.giveOmake();
    const n = Math.max(1, Math.min(want, Math.floor(d.coins)));
    d.coins -= n;
    d.totalDropped += n;
    this.addStat('dropped', n);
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

  /** ミルティのおまけ：所持0でも即座に補充（待ち時間なし） */
  private giveOmake(): void {
    const d = store.data;
    const amount = Math.max(BALANCE.omakeCoins, this.stats.perTap * 10);
    d.coins += amount;
    this.addStat('omake', 1);
    bus.emit('coins:empty', {});
    bus.emit('toast', { text: `ミルティのおまけ！ ゆめコイン +${formatNumber(amount)}`, icon: '🎀' });
    this.say('empty');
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
    d.stats.runEarned = this.runEarned() + amount;
    this.unlockDirty = true;
  }

  private runEarned(): number {
    const d = store.data;
    return d.stats.runEarned ?? (d.rebirths === 0 ? d.totalEarned : 0);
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
    const amount = coinReward(kind, this.stats, this.inFever);
    this.addCoins(amount);
    this.addStat('collected', 1);
    this.addStat(`collected_${kind}`, 1);
    bus.emit('reward:coins', { amount, screenX, screenY, kind });

    const g = this.stats.gaugeMult;
    switch (kind) {
      case 'dream':
        this.addGauge(BALANCE.gaugePerDream * g);
        break;
      case 'star':
        this.addGauge(BALANCE.gaugePerSpecial * g);
        this.rouletteScreen = { x: screenX, y: screenY };
        this.se('star');
        this.queueRoulette();
        break;
      case 'moon':
        if (this.inFever) {
          // フィーバー中のつきコインは時間延長
          this.feverEndAt += 2000;
        } else this.addGauge(BALANCE.gaugePerMoon * g);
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
    }
    this.unlockDirty = true;
    this.markDirty();
  }

  // ───────────────────────── なかよし度 ─────────────────────────

  private addAffection(points: number): void {
    if (points <= 0) return;
    const d = store.data;
    const before = affectionLevel(d.affection);
    d.affection = Math.min(d.affection + points, AFFECTION_MAX_POINTS * 4);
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
    this.startFever();
    return true;
  }

  private startFever(): void {
    const d = store.data;
    this.inFever = true;
    this.feverEndAt = this.clock + this.stats.feverDurationMs;
    this.feverAcc = 0;
    d.feverGauge = 0;
    d.feverCount += 1;
    this.gaugeDirty = true;
    this.stage.setFever(true);
    this.audio.playBgm('fever');
    this.se('feverStart');
    bus.emit('fever:start', { durationMs: this.stats.feverDurationMs });
    this.say('feverStart');
    this.unlockDirty = true;
    this.markDirty(true);
  }

  /** セーブから復元したフィーバーを残り時間で再開（回数・ゲージは変更しない） */
  private resumeFever(remainMs: number): void {
    this.inFever = true;
    this.feverEndAt = this.clock + Math.min(remainMs, this.stats.feverDurationMs + 60_000);
    this.feverAcc = 0;
    this.stage.setFever(true);
    this.audio.playBgm('fever');
    bus.emit('fever:start', { durationMs: this.feverEndAt - this.clock });
  }

  private endFever(): void {
    if (!this.inFever) return;
    this.inFever = false;
    this.stage.setFever(false);
    this.audio.playBgm('main');
    this.se('feverEnd');
    bus.emit('fever:end', {});
    this.say('feverEnd');
    this.addAffection(0.5 * this.stats.affectionMult);
    this.markDirty(true);
  }

  // ───────────────────────── ルーレット ─────────────────────────

  private queueRoulette(): void {
    this.rouletteQueue += 1;
    if (!this.rouletteBusy) this.startNextRoulette();
  }

  private startNextRoulette(): void {
    if (this.rouletteQueue <= 0) return;
    this.rouletteQueue -= 1;
    this.rouletteBusy = true;
    const idx = pickRouletteIndex(this.rng);
    this.addStat('roulette', 1);
    bus.emit('roulette:start', { resultIndex: idx });
    this.se('roulette');
    this.schedule(ROULETTE_SPIN_MS, () => {
      const label = this.applyRoulette(idx);
      this.se('rouletteStop');
      bus.emit('roulette:result', { rewardId: ROULETTE_SEGMENTS[idx].id, label });
      this.rouletteBusy = false;
      if (this.rouletteQueue > 0) this.schedule(400, () => this.startNextRoulette());
      this.markDirty();
    });
  }

  private schedule(delayMs: number, fn: () => void): void {
    this.scheduled.push({ at: this.clock + delayMs, fn });
  }

  /** ルーレット報酬を適用し、表示ラベルを返す */
  private applyRoulette(idx: number): string {
    const seg = ROULETTE_SEGMENTS[idx];
    const P = ROULETTE_PARAMS;
    const s = this.stats;
    const pos = this.rouletteScreen;
    const giveCoins = (mult: number) => {
      const amt = Math.max(1, Math.round(s.coinValue * mult * s.rouletteMult * (this.inFever ? s.feverMult : 1)));
      this.addCoins(amt);
      bus.emit('reward:coins', { amount: amt, screenX: pos.x, screenY: pos.y, kind: 'star' });
      return amt;
    };
    let label: string;
    switch (seg.id) {
      case 'coins':
        label = `ゆめコイン +${formatNumber(giveCoins(P.coinsMult))}`;
        break;
      case 'coinsBig':
        label = `おおもうけ！ ゆめコイン +${formatNumber(giveCoins(P.coinsBigMult))}`;
        break;
      case 'rain':
        for (let i = 0; i < P.rainCount; i++) this.freeQueue.push(this.rollKindNoStar());
        label = `コインの雨 ${P.rainCount}まい！`;
        break;
      case 'gauge':
        if (this.inFever) {
          this.feverEndAt += 5000;
          label = 'スターシャワー +5秒！';
        } else {
          this.addGauge(P.gaugeAdd);
          label = `スターシャワーゲージ +${Math.round(P.gaugeAdd * 100)}%`;
        }
        break;
      case 'item':
        if (this.dropRandomItem()) label = 'たからものが ころがってくるよ！';
        else label = `ゆめコイン +${formatNumber(giveCoins(P.coinsMult))}`;
        break;
      case 'unicorn':
        for (let i = 0; i < P.unicornCount; i++) this.freeQueue.unshift('unicorn');
        label = `ユニコーンコイン ${P.unicornCount}まい！`;
        break;
      case 'heart':
        this.addAffection(P.heartAdd * s.affectionMult);
        label = `なかよし度 +${P.heartAdd}`;
        break;
      case 'jackpot': {
        const amt = giveCoins(P.jackpotMult);
        for (let i = 0; i < P.jackpotShower; i++) this.freeQueue.push(i % 10 === 0 ? 'unicorn' : this.rollKindNoStar());
        this.addStat('jackpot', 1);
        this.se('jackpot');
        this.say('jackpot');
        bus.emit('toast', { text: `ジャックポット！！ +${formatNumber(amt)}`, icon: '🌟' });
        label = `ジャックポット！ +${formatNumber(amt)} ＆ コインシャワー`;
        break;
      }
      default:
        label = '';
    }
    if (seg.id !== 'jackpot') this.say('roulette');
    return label;
  }

  /** 無料コインの種類（ルーレットの連鎖が止まらないよう、ほしコインは除外） */
  private rollKindNoStar(): CoinKind {
    const k = this.rollKind();
    return k === 'star' ? 'dream' : k;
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
      const wallet = def.currency === 'sugar' ? d.coins : d.moonShards;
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
      if (d.coins < cost) return this.fail();
      d.coins -= cost;
    } else {
      if (d.moonShards < cost) return this.fail();
      d.moonShards -= cost;
    }
    d.upgrades[id] = level + 1;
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

  // ───────────────────────── 転生（月の満ち欠け） ─────────────────────────

  getRebirthPreview(): { available: boolean; shards: number; requirement: string } {
    const d = store.data;
    const req = rebirthRequirement(d.rebirths);
    const run = this.runEarned();
    const pending = d.stats.pendingShards ?? 0;
    const available = run >= req;
    const shards = (available ? rebirthShards(run, d.rebirths, this.stats.shardMult) : 0) + pending;
    const requirement = available
      ? `月が満ちたよ！ 月のかけら ${formatNumber(shards)}こ を手に入れて、はじめからやりなおせるよ`
      : `この夜のあいだに ゆめコインを ${formatNumber(req)}まい 集めると月が満ちるよ（いま ${formatNumber(run)}）`;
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
    d.feverGauge = 0;
    d.stats.runEarned = 0;
    d.stats.pendingShards = 0;
    d.stats.shardsEarned = (d.stats.shardsEarned ?? 0) + p.shards;
    d.board = undefined;
    this.freeQueue = [];
    this.autoAcc = this.freeAcc = 0;
    this.recompute();
    d.coins = UPGRADE_MAP.m_purse.effect(d.upgrades['m_purse'] ?? 0);
    this.stage.fillInitialBoard();
    this.applyStageParams();
    this.gaugeDirty = true;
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

  /** オフライン報酬を付与（付与したら true） */
  private grantOffline(seconds: number): boolean {
    const r = offlineReward(seconds, this.stats);
    if (r.amount <= 0) return false;
    this.addCoins(r.amount);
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
    if ((newDiary.length || newProfile.length) && !silent) {
      this.se('unlock');
      if (newDiary.length) this.say('diary');
    }
    if (newDiary.length || newProfile.length) this.markDirty();
  }

  // ───────────────────────── キャラ発話・SE ─────────────────────────

  talkToChara(): void {
    this.lastInputAt = this.clock;
    this.addStat('talks', 1);
    this.se('talk');
    this.say('tap');
    if (this.clock - this.lastTalkAffectionAt >= TALK_AFFECTION_COOLDOWN) {
      this.lastTalkAffectionAt = this.clock;
      this.addAffection(0.5 * this.stats.affectionMult);
    }
  }

  /** 任意トリガーで喋らせる（UI がタイトル画面で 'title' を呼ぶ等）。喋ったら true */
  say(trigger: VoiceTrigger): boolean {
    if (!VOICE_PRIORITY.has(trigger) && this.clock - this.lastVoiceAt < VOICE_COOLDOWN_MS) return false;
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
      coinValue: s.coinValue * (this.inFever ? s.feverMult : 1),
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
      pendingShards: d.stats.pendingShards ?? 0,
      runEarned: this.runEarned(),
      offlineCapText: formatDuration(this.stats.offlineCapHours * 3600),
      rouletteQueue: this.rouletteQueue + (this.rouletteBusy ? 1 : 0),
    };
  }

  // ───────────────────────── セーブ ─────────────────────────

  save(): void {
    store.data.stats.feverRemainMs = this.inFever ? Math.max(0, Math.round(this.feverEndAt - this.clock)) : 0;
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
    this.freeQueue = [];
    this.scheduled = [];
    this.rouletteQueue = 0;
    this.rouletteBusy = false;
    this.autoAcc = this.freeAcc = this.feverAcc = 0;
    this.recompute();
    this.stage.fillInitialBoard();
    this.applyStageParams();
    this.gaugeDirty = true;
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
    forceFever: () => {
      if (this.inFever) {
        this.feverEndAt += this.stats.feverDurationMs;
        return;
      }
      store.data.feverGauge = 1;
      this.startFever();
    },
    forceRoulette: () => this.queueRoulette(),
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
    this.dropFree(pickSpecialKind(this.rng));
  }
}
