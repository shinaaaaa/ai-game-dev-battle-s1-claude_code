import type { BoardSnapshot, CoinKind, QualityLevel } from './types';

/**
 * モジュール境界のインターフェース。各担当エージェントはこれを実装する。
 * - StageAPI   : src/stage/**  （物理演算・3D描画担当）
 * - AudioAPI   : src/audio/**  （アセット/サウンド担当）
 * - GameAPI    : src/game/**   （コアロジック担当）
 * - UI は src/ui/** で GameAPI / bus を利用する（UI・エフェクト担当）
 */

export interface PusherParams {
  /** 往復速度（1.0 = 基準） */
  speed: number;
  /** 押し出しストロークの長さ（1.0 = 基準） */
  stroke: number;
}

export interface ChuckerParams {
  /** 往復速度（1.0 = 基準） */
  speed: number;
  /** 入賞口の幅（1.0 = 基準） */
  width: number;
}

export interface StageAPI {
  /** container 内に canvas を生成し、物理ワールドを初期化 */
  init(container: HTMLElement): Promise<void>;
  /** コインを投入。xNorm は投入口の左右位置 -1..1 */
  dropCoin(xNorm: number, kind: CoinKind): void;
  /** 盤上にコレクションアイテム（スイーツ等の3Dオブジェクト）を投入 */
  dropItem(itemId: string): void;
  setPusher(params: PusherParams): void;
  /** サイドガード（横落ち防止壁）の高さ。0 = なし, 1 = 最大 */
  setSideGuard(level: number): void;
  /** ほしのゲート（チャッカー）の設定。通過時は bus に 'chucker:in' を emit */
  setChucker(params: ChuckerParams): void;
  /** 払い出し演出：盤面奥（押し出し台の上）へ count 枚を勢いよく放出する（コインシャワー/ジャックポット） */
  payout(count: number, kind?: CoinKind): void;
  /** フィーバー演出（照明・パーティクル・盤面色）ON/OFF */
  setFever(on: boolean): void;
  setQuality(q: QualityLevel): void;
  /** 盤面のコイン数（パフォーマンス制御・オート投入制御用） */
  getCoinCount(): number;
  /** 画面座標(clientX/Y, px)を投入口 xNorm (-1..1) に変換。投入口外なら null */
  screenToDropX(clientX: number, clientY: number): number | null;
  getSnapshot(): BoardSnapshot;
  restoreSnapshot(s: BoardSnapshot): void;
  /** 盤面を初期配置（新規ゲーム・転生時）で埋める */
  fillInitialBoard(): void;
  /** 一時停止（タブ非表示時など） */
  setPaused(paused: boolean): void;
  /** 背景の考察用小物のヒット判定。当たったオブジェクトのキー（BACKDROP_NOTES.object）を返す */
  pickBackdrop(clientX: number, clientY: number): string | null;
  /** コイン着地などの衝突時フック（Audio の clink SE に接続する） */
  onImpact?: (intensity: number) => void;
}

export type SeId =
  | 'drop' | 'clink' | 'collect' | 'collectBig' | 'lost' | 'item' | 'star'
  | 'roulette' | 'rouletteStop' | 'jackpot' | 'feverStart' | 'feverEnd'
  | 'upgrade' | 'button' | 'open' | 'close' | 'unlock' | 'error' | 'talk';

export type BgmId = 'title' | 'main' | 'fever';

export interface AudioAPI {
  /** ユーザー操作（pointerdown 等）の中で呼び、AudioContext を解錠する */
  unlock(): Promise<void>;
  playSe(id: SeId, opts?: { volume?: number; rate?: number }): void;
  playBgm(id: BgmId): void;
  stopBgm(): void;
  /** ボイス再生。voiceId は public/assets/voice/<voiceId>.(ogg|mp3) に対応 */
  playVoice(voiceId: string): void;
  /** Settings の音量を反映 */
  applySettings(): void;
}

export interface UpgradeView {
  id: string;
  name: string;
  description: string;
  icon: string;
  level: number;
  maxLevel: number;
  cost: number;
  currency: 'sugar' | 'shards';
  affordable: boolean;
  effectText: string; // 例: "x1.5 → x2.0"
  locked: boolean;
  unlockHint?: string;
}

/** ミッション（おねがいごと）の表示用ビュー */
export interface MissionView {
  id: string;
  /** MISSION_TEXTS の name（無ければ id） */
  name: string;
  description: string;
  category: string;
  done: boolean;
  claimed: boolean;
  /** 進捗（current / target） */
  current: number;
  target: number;
  /** 受け取ったときにもらえるもの（現時点のシュガー単位で計算） */
  reward: { sugar: number; shards: number; outfit?: string };
  rewardText: string;
}

/** 着せ替え衣装の表示用ビュー */
export interface OutfitView {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
  equipped: boolean;
  /** 未解放時の入手ヒント */
  hint: string;
}

/** 通貨・ベット・両替・スロットの状態（HUD・おかし工房用） */
export interface EconomyView {
  coins: number;
  sugar: number;
  /** 現在のベット（1回の投入で消費する枚数＝払い戻し倍率） */
  bet: number;
  betLevel: number;
  betMaxLevel: number;
  /** 選べるベット（index = level） */
  betOptions: number[];
  /** 両替レート：ゆめコイン何枚でシュガー1（倍率前） */
  exchangeRate: number;
  /** ゆめコイン1枚あたりのシュガー（倍率込み） */
  sugarPerCoin: number;
  /** 両替に使える最大枚数（手元に残す分を除く） */
  exchangeMax: number;
  /** 両替で手元に残す枚数 */
  exchangeReserve: number;
  slotStock: number;
  slotStockMax: number;
  slotBusy: boolean;
  jackpotPool: number;
  jackpotWinRate: number;
  /** この夜に集めたシュガー（転生条件） */
  runSugar: number;
}

export interface GameAPI {
  /** プレイヤーのタップによる投入要求 */
  requestDrop(xNorm: number): void;
  /** フィーバー手動発動（ゲージ満タン時） */
  triggerFever(): boolean;
  getUpgrades(): UpgradeView[];
  buyUpgrade(id: string): boolean;
  /** 転生（月の満ち欠け）可能か & 得られる月のかけら */
  getRebirthPreview(): { available: boolean; shards: number; requirement: string };
  rebirth(): boolean;
  /** キャラクタータップ時の会話 */
  talkToChara(): void;
  /** 指定トリガーのセリフを喋らせる（クールダウン等で喋らなければ false） */
  say(trigger: import('../data/schema').VoiceTrigger): boolean;
  /** なかよし度の詳細（UI表示用） */
  getAffection(): { value: number; level: number; name: string; progress: number; next: number | null };
  /** 現在のコイン1枚あたり価値など、HUD表示用の派生値 */
  getDerived(): { coinValue: number; autoDropPerSec: number; specialRate: number; feverReady: boolean; inFever: boolean; feverRemainMs: number };
  // ── 第2イテレーション追加 ──
  /** おかし工房：ゆめコインをスターシュガーに両替。得たシュガーを返す（0 = 失敗） */
  exchange(amountCoins: number): number;
  /** ベット（ほしのおさら）のレベルを選ぶ（0..betMaxLevel）。成功で true */
  setBet(level: number): boolean;
  getEconomy(): EconomyView;
  getMissions(): MissionView[];
  /** 達成済みミッションの報酬を受け取る。成功で true */
  claimMission(id: string): boolean;
  getOutfits(): OutfitView[];
  /** 衣装を着替える（解放済みのみ）。成功で true、'outfit:changed' を発火 */
  setOutfit(id: string): boolean;
  save(): void;
  resetAll(): void;
  /**
   * UI がタイトルを閉じてゲーム画面を表示しはじめたことを Game に伝える。
   * Game を waitForUiStart で作った場合、これが呼ばれるまでスロット保留の消化と
   * リロード前のジャックポット抽選の再開を保留する（タイトルの裏で演出が流れないように）。何度呼んでもよい。
   */
  uiStarted(): void;
  /** デバッグ用 */
  debug: {
    addCoins(n: number): void;
    addShards(n: number): void;
    forceFever(): void;
    forceRoulette(): void;
    unlockAll(): void;
    dropSpecial(kind: import('./types').CoinKind): void;
    setTimeSkip(seconds: number): void;
    maxAffection(): void;
    addSugar(n: number): void;
    /** ほしのゲート入賞を強制（保留 +1） */
    forceChucker(): void;
    /** 指定の役でスロットを1回まわす（roleId は src/game/slot.ts の SlotRoleId） */
    forceSlot(roleId: string): void;
    /** ムーンジャックポット抽選を強制（win 指定で当否も固定） */
    forceJackpot(win?: boolean): void;
    completeAllMissions(): void;
    unlockAllOutfits(): void;
  };
}
