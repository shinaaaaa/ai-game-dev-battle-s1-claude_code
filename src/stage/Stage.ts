import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { ChuckerParams, PusherParams, StageAPI } from '../core/contracts';
import type { BoardSnapshot, CoinKind, QualityLevel } from '../core/types';
import { bus } from '../core/events';
import { store } from '../core/store';
import { COLLECTIBLES } from '../data/index';
import {
  BACK_Z,
  CAMERA_HFOV_DEG,
  CHUCKER_Y,
  CAMERA_PITCH_DEG,
  FRONT_EDGE_NDC_X,
  COIN_SPEC,
  DROP_Y,
  DROP_Z,
  FIXED_DT,
  FRESH_COIN_SEC,
  FRONT_Z,
  GRAVITY,
  HALF_W,
  MAX_COINS,
  MAX_ITEMS,
  MAX_STEPS_PER_FRAME,
  PAYOUT_MAX_SEC,
  PAYOUT_MIN_SEC,
  PAYOUT_QUEUE_MAX,
  PIT_Y,
  PUSHER_CRANK_RATIO,
  PUSHER_DEPTH,
  PUSHER_DWELL_FRAC,
  PUSHER_DWELL_MAX,
  PUSHER_DWELL_MIN,
  PUSHER_H,
  PUSHER_MIN_FRONT,
  PUSHER_PERIOD,
  PUSHER_STROKE,
  SIDE_OPEN_Z,
  STEP_BUDGET_MS,
  VIEW_BOTTOM,
  VIEW_TOP,
  WALL_TOP,
  WALL_Z,
} from './constants';
import { buildCoinVisuals, COIN_SPARKLE_COLOR, type CoinVisual } from './coinVisuals';
import { buildItemModel } from './itemVisuals';
import { buildEnvironment, Machine } from './machine';
import { Backdrop, type BackdropKey } from './backdrop';
import { FeverStars, Sparkles } from './effects';
import { Chucker, GateHit } from './chucker';
import { coinColliderDesc, PHYS, tuneWorld } from './physics';
import INITIAL_BOARD from './initialBoard.json';

const KINDS: CoinKind[] = ['dream', 'star', 'moon', 'heart', 'unicorn', 'rainbow'];

/** 盤上の物体（コイン・アイテム共通） */
interface Piece {
  body: RAPIER.RigidBody | null;
  prevP: THREE.Vector3;
  curP: THREE.Vector3;
  prevQ: THREE.Quaternion;
  curQ: THREE.Quaternion;
  /** 0: 盤上, 1: 手前に落ちた(獲得済み), 2: 横に落ちた */
  state: 0 | 1 | 2;
  /** >=0 なら消去アニメ中（残り秒） */
  fade: number;
  serial: number;
  lastVy: number;
  /** 生成時刻（物理ステップ数） */
  born: number;
}
interface Coin extends Piece {
  kind: CoinKind;
  /** ほしのゲート判定: 0 = 対象外/判定済み, 1 = 投入直後でまだゲート平面を通過していない */
  gate: 0 | 1;
  /** ソフト CCD を有効にしているか（落下中のみ） */
  ccd: boolean;
}
interface Item extends Piece {
  id: string;
  object: THREE.Group;
  radius: number;
}

interface QualityTier {
  pixelRatio: number;
  shadows: boolean;
  particles: number;
}

const TIERS: QualityTier[] = [
  { pixelRatio: 0.85, shadows: false, particles: 0.35 },
  { pixelRatio: 1, shadows: false, particles: 0.6 },
  { pixelRatio: 1.5, shadows: true, particles: 1 },
  { pixelRatio: 2, shadows: true, particles: 1 },
];

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * 物理演算（Rapier）＋ 3D描画（Three.js）のメダルプッシャー盤面。
 */
export class Stage implements StageAPI {
  private container!: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 9 / 16, 0.1, 120);
  private world!: RAPIER.World;
  private machine!: Machine;
  private backdrop!: Backdrop;
  private sparkles!: Sparkles;
  private feverStars!: FeverStars;
  private coinVis!: Record<CoinKind, CoinVisual>;
  private coinMeshes = {} as Record<CoinKind, THREE.InstancedMesh>;
  private coins: Coin[] = [];
  private items: Item[] = [];
  private serial = 0;

  // ライト
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;

  // 押し出し台
  private pusherBody!: RAPIER.RigidBody;
  /** 1往復内の位置 0..1（0 = 最奥, 中央付近 = 最前＋ため） */
  private pusherU = 0;
  private pusherSpeed = 1;
  private strokeTarget = 1;
  private stroke = 1;
  private pusherFront = PUSHER_MIN_FRONT;
  private prevPusherFront = PUSHER_MIN_FRONT;

  // サイドガード
  private guardLevel = 0;
  getSideGuard(): number {
    return this.guardLevel;
  }
  private guardColliders: RAPIER.Collider[] = [];

  // ループ
  private acc = 0;
  private lastTime = 0;
  private time = 0;
  private paused = false;
  private silent = false;
  private fever = false;
  private feverAmount = 0;
  private dropQueue: Array<{ x: number; kind: CoinKind }> = [];
  private itemQueue: string[] = [];
  private clinkBudget = 0;
  /** 物理ステップの通算（コインの年齢管理用） */
  private stepCount = 0;
  /** ほしのゲート */
  private chucker!: Chucker;
  /** 払い出し待ちのコイン種別 */
  private payoutQueue: CoinKind[] = [];
  /** 払い出し速度（枚/秒）と端数 */
  private payoutRate = 0;
  private payoutAcc = 0;
  /** 次のフレームのステップ上限（重いときに自動で絞る） */
  private stepCap = MAX_STEPS_PER_FRAME;
  /** 計測（指数移動平均, ms） */
  private perf = { frameMs: 16.7, physMs: 0, stepMs: 0, renderMs: 0, steps: 1, sync: 0, dropped: 0 };

  // 品質
  private qualityMode: QualityLevel = 'auto';
  private tier = 2;
  private frameTimes: number[] = [];
  private goodSeconds = 0;
  private rect = { left: 0, top: 0, width: 1, height: 1 };

  // 使い回し
  private m4 = new THREE.Matrix4();
  private v3 = new THREE.Vector3();
  private q4 = new THREE.Quaternion();
  private s3 = new THREE.Vector3(1, 1, 1);
  private ndc = new THREE.Vector2();
  private tmpColor = new THREE.Color();
  private wallTopScreen = VIEW_TOP;
  private rebirthSeen = -1;

  /** コインの着地・衝突（チャリン音用, intensity 0..1, 最大 ~14回/秒）。契約にイベント追加されるまでの暫定フック */
  onImpact?: (intensity: number) => void;

  async init(container: HTMLElement): Promise<void> {
    this.container = container;
    await RAPIER.init();

    // --- レンダラー ---
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor('#ffd9ec');
    r.domElement.style.display = 'block';
    r.domElement.style.width = '100%';
    r.domElement.style.height = '100%';
    r.domElement.style.touchAction = 'none';
    container.appendChild(r.domElement);
    this.renderer = r;

    this.scene.environment = buildEnvironment(r);
    this.scene.background = new THREE.Color('#d9ccff');

    // --- ライト ---
    this.hemi = new THREE.HemisphereLight('#fff4ff', '#b9a2ff', 0.95);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff6ee', 1.8);
    this.sun.position.set(3.5, 11, 5);
    this.sun.target.position.set(0, 0, -1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -HALF_W - 1;
    sc.right = HALF_W + 1;
    sc.top = 6;
    sc.bottom = -6;
    sc.near = 2;
    sc.far = 25;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

    // --- 盤面 ---
    this.machine = new Machine();
    this.scene.add(this.machine.group);
    this.backdrop = new Backdrop();
    this.scene.add(this.backdrop.group);
    this.chucker = new Chucker();
    this.scene.add(this.chucker.group);
    this.sparkles = new Sparkles(300, 0.3);
    this.scene.add(this.sparkles.points);
    this.feverStars = new FeverStars(150);
    this.scene.add(this.feverStars.points);

    this.coinVis = buildCoinVisuals();
    for (const k of KINDS) {
      const cap = k === 'dream' ? MAX_COINS + 60 : 160;
      const mesh = new THREE.InstancedMesh(this.coinVis[k].geometry, this.coinVis[k].material, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.coinMeshes[k] = mesh;
      this.scene.add(mesh);
    }

    this.initPhysics();
    this.setPusher({ speed: 1, stroke: 1 });
    this.setSideGuard(0);
    this.updateRebirthVisuals(true);

    // --- サイズ追従 ---
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(container);
    this.resize();
    this.applyTier();

    // 事前にシェーダーをコンパイルしておく（初回投入時のカクつき防止）
    this.renderer.compile(this.scene, this.camera);

    this.lastTime = performance.now();
    const loop = (t: number) => {
      requestAnimationFrame(loop);
      this.frame(t);
    };
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------ */
  /* 物理                                                          */
  /* ------------------------------------------------------------ */

  private initPhysics(): void {
    const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    world.timestep = FIXED_DT;
    tuneWorld(world);
    this.world = world;

    const fixed = (hx: number, hy: number, hz: number, x: number, y: number, z: number, friction = 0.3) => {
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction).setRestitution(0.1), b);
      return b;
    };
    // テーブル
    fixed(HALF_W, 0.5, (FRONT_Z - BACK_Z) / 2, 0, -0.5, (FRONT_Z + BACK_Z) / 2, PHYS.tableFriction);
    // 奥の壁（押し出し台の上すれすれまで）
    const wallBottom = PUSHER_H + 0.025;
    const wallTop = WALL_TOP + 3;
    fixed(HALF_W + 0.3, (wallTop - wallBottom) / 2, 0.5, 0, (wallTop + wallBottom) / 2, WALL_Z - 0.5, 0.2);
    // 左右の壁（奥側）
    const backLen = SIDE_OPEN_Z - BACK_Z;
    for (const s of [-1, 1]) {
      fixed(0.15, 2.5, backLen / 2, s * (HALF_W + 0.15), 2.5, BACK_Z + backLen / 2, 0.15);
      // 手前側は低い飾りフチのみ（当たり判定なし）→ サイドガードがないと横に落ちる
    }
    // 押し出し台（キネマティック）
    this.pusherBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, PUSHER_H / 2, PUSHER_MIN_FRONT - PUSHER_DEPTH / 2),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(HALF_W - 0.01, PUSHER_H / 2, PUSHER_DEPTH / 2).setFriction(PHYS.pusherFriction).setRestitution(0.05),
      this.pusherBody,
    );
  }

  /**
   * 押し出し台の前面位置。クランク（スライダー・クランク）駆動：
   * 端に近づくと滑らかに減速→停止→加速。コンロッドの効果で手前側の停留が長く、さらに手前で一瞬「ため」る。
   * u: 1往復内の位置 0..1（0 = 最奥）
   */
  private pusherFrontAt(u: number, stroke: number): number {
    const period = PUSHER_PERIOD / this.pusherSpeed;
    const dwell = THREE.MathUtils.clamp(period * PUSHER_DWELL_FRAC, PUSHER_DWELL_MIN, PUSHER_DWELL_MAX) / period;
    const move = 1 - dwell;
    let th: number;
    if (u < move / 2) th = (u / move) * Math.PI * 2;
    else if (u < move / 2 + dwell) th = Math.PI;
    else th = ((u - dwell) / move) * Math.PI * 2;
    // スライダー変位（0..2）: (1 - cosθ) + (1/λ)(1 - √(1 - λ² sin²θ))。θ=π（手前）付近ほど平らになる
    const l = PUSHER_CRANK_RATIO;
    const sn = Math.sin(th);
    const d = 1 - Math.cos(th) + (1 - Math.sqrt(1 - l * l * sn * sn)) / l;
    return PUSHER_MIN_FRONT + PUSHER_STROKE * stroke * d * 0.5;
  }

  private step(): void {
    this.stepCount++;
    // 押し出し台
    this.stroke += (this.strokeTarget - this.stroke) * 0.02;
    this.pusherU += (this.pusherSpeed * FIXED_DT) / PUSHER_PERIOD;
    if (this.pusherU >= 1) this.pusherU -= 1;
    this.prevPusherFront = this.pusherFront;
    this.pusherFront = this.pusherFrontAt(this.pusherU, this.stroke);
    this.pusherPos.z = this.pusherFront - PUSHER_DEPTH / 2;
    this.pusherBody.setNextKinematicTranslation(this.pusherPos);
    this.chucker.step(FIXED_DT);

    this.spawnQueued();
    this.spawnPayout();
    this.world.step();
    this.clinkBudget = Math.min(3, this.clinkBudget + FIXED_DT * 14);

    let maxImpact = 0;
    let live = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      const imp = this.syncPiece(c);
      if (imp > maxImpact) maxImpact = imp;
      if (c.gate === 1 || c.ccd) this.updateFalling(c);
      if (this.checkFall(c, true)) {
        this.coins.splice(i, 1);
      } else if (c.state === 0 && c.fade < 0) live++;
    }
    this.liveCoins = live;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      const imp = this.syncPiece(it);
      if (imp > maxImpact) maxImpact = imp;
      if (this.checkFall(it, false)) {
        this.disposeItemObject(it);
        this.items.splice(i, 1);
      }
    }
    if (maxImpact > 0.12 && this.clinkBudget >= 1 && !this.silent) {
      this.clinkBudget -= 1;
      this.onImpact?.(Math.min(1, maxImpact));
    }
    this.enforceCaps();
  }

  private pusherPos = { x: 0, y: PUSHER_H / 2, z: PUSHER_MIN_FRONT - PUSHER_DEPTH / 2 };
  private liveCoins = 0;

  /** 落下中のコイン：ゲート判定と、着地後のソフト CCD 解除 */
  private updateFalling(c: Coin): void {
    const b = c.body;
    if (!b) {
      c.gate = 0;
      return;
    }
    if (c.gate === 1) {
      const p0 = c.prevP;
      const p1 = c.curP;
      const hit = this.chucker.test(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      if (hit !== GateHit.None) {
        c.gate = 0;
        if (hit === GateHit.In) {
          if (!this.silent) {
            const sp = this.toScreen(this.chucker.hitX, CHUCKER_Y, this.chucker.hitZ);
            bus.emit('chucker:in', { kind: c.kind, screenX: sp.x, screenY: sp.y });
            this.sparkles.emit(this.chucker.hitX, CHUCKER_Y, this.chucker.hitZ, 0xfff3a8, 14, 0.35, 1.8);
          }
        } else if (hit === GateHit.Rim) {
          // 枠に当たって外側へ弾かれる（「惜しい！」）
          const v = b.linvel();
          this.tmpVel.x = v.x * 0.3 + this.chucker.rimSide * (1.4 + Math.random() * 0.8);
          this.tmpVel.y = Math.abs(v.y) * 0.25;
          this.tmpVel.z = v.z * 0.6;
          b.setLinvel(this.tmpVel, true);
          this.onImpactLimited(0.35);
        }
      } else if (p1.y < CHUCKER_Y - 0.3) {
        c.gate = 0;
      }
    }
    // 十分低く・遅くなったら CCD を切る（広域判定の AABB が広がったままだとコストが増える）
    if (c.ccd && c.curP.y < PUSHER_H + 0.6 && c.lastVy > -1.5 && c.lastVy < 1.5) {
      b.setSoftCcdPrediction(0);
      c.ccd = false;
    }
  }

  private tmpVel = { x: 0, y: 0, z: 0 };

  private onImpactLimited(v: number): void {
    if (this.silent || this.clinkBudget < 1) return;
    this.clinkBudget -= 1;
    this.onImpact?.(v);
  }

  /** 物理→表示用の状態を同期。着地の衝撃(0..1)を返す */
  private syncPiece(p: Piece): number {
    p.prevP.copy(p.curP);
    p.prevQ.copy(p.curQ);
    const b = p.body;
    if (!b) {
      // 物理から外れて消去アニメ中
      return 0;
    }
    if (b.isSleeping()) return 0;
    const t = b.translation();
    const q = b.rotation();
    p.curP.set(t.x, t.y, t.z);
    p.curQ.set(q.x, q.y, q.z, q.w);
    const vy = b.linvel().y;
    let impact = 0;
    if (p.lastVy < -2.2 && vy > p.lastVy + 1.8) impact = -p.lastVy / 12;
    p.lastVy = vy;
    return impact;
  }

  /** 落下判定。true を返したら配列から除去する */
  private checkFall(p: Piece, isCoin: boolean): boolean {
    if (p.fade >= 0) {
      p.fade -= FIXED_DT;
      if (p.fade <= 0) {
        this.removeBody(p);
        return true;
      }
      return false;
    }
    const pos = p.curP;
    if (!Number.isFinite(pos.y) || pos.y > 15) {
      this.removeBody(p);
      return true;
    }
    if (p.state === 0 && pos.y < -0.3) {
      const front = pos.z > FRONT_Z - 0.05 && Math.abs(pos.x) < HALF_W + 0.4;
      p.state = front ? 1 : 2;
      if (!this.silent) {
        const sp = this.toScreen(THREE.MathUtils.clamp(pos.x, -HALF_W, HALF_W), 0, FRONT_Z);
        if (isCoin) {
          const c = p as Coin;
          if (front) {
            bus.emit('coin:collected', { kind: c.kind, screenX: sp.x, screenY: sp.y });
            this.sparkles.emit(pos.x, 0.1, FRONT_Z + 0.1, COIN_SPARKLE_COLOR[c.kind], c.kind === 'dream' ? 3 : 10, 0.4, 1.6);
          } else {
            bus.emit('coin:lost', { kind: c.kind });
          }
        } else if (front) {
          const it = p as Item;
          bus.emit('item:collected', { itemId: it.id, screenX: sp.x, screenY: sp.y });
          this.sparkles.emit(pos.x, 0.2, FRONT_Z + 0.1, 0xffffff, 18, 0.6, 2.2);
        }
      }
    }
    if (pos.y < PIT_Y + 0.15) {
      this.removeBody(p);
      return true;
    }
    return false;
  }

  /** アイテムの3Dオブジェクトをシーンから外し、ジオメトリを解放する（マテリアルは itemVisuals 側でキャッシュ共有） */
  private disposeItemObject(it: Item): void {
    this.scene.remove(it.object);
    it.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }

  private removeBody(p: Piece): void {
    if (p.body) {
      this.world.removeRigidBody(p.body);
      p.body = null;
    }
  }

  /** 盤上の上限を超えたら、奥の古いものからふわっと消す */
  private enforceCaps(): void {
    // 通常は数えるだけ（毎ステップの filter/sort をしない）
    let over = this.liveCoins - MAX_COINS;
    if (over > 0) {
      const lc = this.coins.filter((p) => p.state === 0 && p.fade < 0);
      const fresh = this.stepCount - FRESH_COIN_SEC / FIXED_DT;
      // 生まれたばかりのコイン（払い出し・投入直後）は後回し → 奥の古いものから
      lc.sort((a, b) => (a.born > fresh ? 1 : 0) - (b.born > fresh ? 1 : 0) || a.curP.z - b.curP.z || a.serial - b.serial);
      for (let i = 0; i < lc.length && over > 0; i++, over--) this.startFade(lc[i]);
      this.liveCoins = MAX_COINS;
    }
    let nItems = 0;
    for (const it of this.items) if (it.state === 0 && it.fade < 0) nItems++;
    let overI = nItems - MAX_ITEMS;
    if (overI > 0) {
      const li = this.items.filter((p) => p.state === 0 && p.fade < 0);
      li.sort((a, b) => a.serial - b.serial);
      for (let i = 0; i < li.length && overI > 0; i++, overI--) this.startFade(li[i]);
    }
  }

  private startFade(p: Piece): void {
    p.fade = 0.35;
    this.removeBody(p);
    if (!this.silent) this.sparkles.emit(p.curP.x, p.curP.y, p.curP.z, 0xffffff, 4, 0.3, 0.8);
  }

  /* ------------------------------------------------------------ */
  /* 生成                                                          */
  /* ------------------------------------------------------------ */

  private newPiece(x: number, y: number, z: number, q: THREE.Quaternion): Piece {
    return {
      body: null,
      prevP: new THREE.Vector3(x, y, z),
      curP: new THREE.Vector3(x, y, z),
      prevQ: q.clone(),
      curQ: q.clone(),
      state: 0,
      fade: -1,
      serial: this.serial++,
      lastVy: 0,
      born: this.stepCount,
    };
  }

  /**
   * @param falling 空中から落とすコイン（投入・払い出し）。着地までソフト CCD を使う
   * @param gate ほしのゲートの入賞判定対象にする（プレイヤーの投入のみ）
   */
  private createCoin(
    kind: CoinKind,
    x: number,
    y: number,
    z: number,
    q: THREE.Quaternion,
    vel?: THREE.Vector3,
    ang?: THREE.Vector3,
    falling = false,
    gate = false,
  ): Coin {
    const spec = COIN_SPEC[kind];
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(PHYS.coinLinDamping)
      .setAngularDamping(PHYS.coinAngDamping);
    if (falling) desc.setSoftCcdPrediction(PHYS.coinSoftCcd);
    if (vel) desc.setLinvel(vel.x, vel.y, vel.z);
    if (ang) desc.setAngvel({ x: ang.x, y: ang.y, z: ang.z });
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(coinColliderDesc(spec), body);
    const c = this.newPiece(x, y, z, q) as Coin;
    c.kind = kind;
    c.body = body;
    c.gate = gate ? 1 : 0;
    c.ccd = falling;
    this.coins.push(c);
    return c;
  }

  private createItem(id: string, x: number, y: number, z: number, q: THREE.Quaternion, vel?: THREE.Vector3): Item {
    const def = COLLECTIBLES.find((d) => d.id === id);
    const model = buildItemModel(def);
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.2)
      .setAngularDamping(0.6)
      .setSoftCcdPrediction(0.3);
    if (vel) desc.setLinvel(vel.x, vel.y, vel.z);
    const body = this.world.createRigidBody(desc);
    const hull = RAPIER.ColliderDesc.convexHull(model.hull) ?? RAPIER.ColliderDesc.ball(model.radius);
    this.world.createCollider(hull.setDensity(0.7).setFriction(0.45).setRestitution(0.12), body);
    model.object.position.set(x, y, z);
    model.object.quaternion.copy(q);
    this.scene.add(model.object);
    const it = this.newPiece(x, y, z, q) as Item;
    it.id = id;
    it.object = model.object;
    it.radius = model.radius;
    it.body = body;
    this.items.push(it);
    return it;
  }

  private spawnQueued(): void {
    if (this.dropQueue.length) {
      const n = this.dropQueue.length > 30 ? 4 : this.dropQueue.length > 8 ? 3 : 2;
      const batch = this.dropQueue.splice(0, n);
      batch.forEach((d, i) => {
        const spec = COIN_SPEC[d.kind];
        const maxX = HALF_W - spec.r - 0.06;
        const x = THREE.MathUtils.clamp(d.x * maxX + (Math.random() - 0.5) * 0.08 + (i ? (i % 2 ? 1 : -1) * 0.2 * i : 0), -maxX, maxX);
        const y = DROP_Y + i * 0.22;
        const z = DROP_Z + (Math.random() - 0.5) * 0.25;
        this.tmpEuler.set((Math.random() - 0.5) * 1.2 + 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 1.2);
        this.tmpQ.setFromEuler(this.tmpEuler);
        this.createCoin(
          d.kind,
          x,
          y,
          z,
          this.tmpQ,
          this.tmpV1.set((Math.random() - 0.5) * 0.4, -1.5, 0.6 + Math.random() * 0.6),
          this.tmpV2.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14),
          true,
          true,
        );
        if (d.kind !== 'dream') this.sparkles.emit(x, y, z, COIN_SPARKLE_COLOR[d.kind], 10, 0.5, 1.4);
      });
    }
    if (this.itemQueue.length) {
      const id = this.itemQueue.shift()!;
      const x = (Math.random() - 0.5) * (HALF_W * 1.2);
      this.tmpEuler.set((Math.random() - 0.5) * 0.6, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.6);
      this.tmpQ.setFromEuler(this.tmpEuler);
      this.createItem(id, x, DROP_Y + 0.4, DROP_Z + 0.35, this.tmpQ, this.tmpV1.set(0, -1, 0.8));
      this.sparkles.emit(x, DROP_Y + 0.4, DROP_Z + 0.35, 0xfff0ff, 16, 0.7, 1.6);
    }
  }

  private tmpEuler = new THREE.Euler();
  private tmpQ = new THREE.Quaternion();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private payoutLane = 0;

  /**
   * 払い出し：奥の壁の上から押し出し台の上へ、勢いよくザーッと降らせる。
   * 1ステップあたりの生成数は払い出し速度で決まり（最大 3 枚/ステップ）、同じステップ内では左右に散らして重ならないようにする。
   */
  private spawnPayout(): void {
    if (!this.payoutQueue.length) {
      this.payoutAcc = 0;
      return;
    }
    this.payoutAcc += this.payoutRate * FIXED_DT;
    let n = Math.min(3, Math.floor(this.payoutAcc), this.payoutQueue.length);
    if (n <= 0) return;
    this.payoutAcc -= n;
    const lanes = 7;
    while (n-- > 0) {
      const kind = this.payoutQueue.shift()!;
      const spec = COIN_SPEC[kind];
      const maxX = HALF_W - spec.r - 0.08;
      // レーンを巡回させつつ揺らす（同ステップのコイン同士が重ならない）
      this.payoutLane = (this.payoutLane + 3) % lanes;
      const x = THREE.MathUtils.clamp(((this.payoutLane + 0.5) / lanes) * 2 * maxX - maxX + (Math.random() - 0.5) * 0.35, -maxX, maxX);
      const y = WALL_TOP + 0.35 + Math.random() * 0.3;
      const z = WALL_Z + spec.r + 0.12 + Math.random() * 0.25;
      this.tmpEuler.set((Math.random() - 0.5) * 2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 2);
      this.tmpQ.setFromEuler(this.tmpEuler);
      this.createCoin(
        kind,
        x,
        y,
        z,
        this.tmpQ,
        this.tmpV1.set((Math.random() - 0.5) * 1.2, -2.5 - Math.random() * 1.5, 1.6 + Math.random() * 1.8),
        this.tmpV2.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 18),
        true,
        false,
      );
      if (!this.silent && (kind !== 'dream' || Math.random() < 0.25)) {
        this.sparkles.emit(x, y, z, COIN_SPARKLE_COLOR[kind], kind === 'dream' ? 2 : 8, 0.3, 1.2);
      }
    }
  }

  /* ------------------------------------------------------------ */
  /* 描画ループ                                                    */
  /* ------------------------------------------------------------ */

  private frame(now: number): void {
    const dtReal = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.paused) return;
    this.time += dtReal;
    this.measure(dtReal);

    this.acc += dtReal;
    let steps = 0;
    const t0 = performance.now();
    const cap = this.stepCap;
    while (this.acc >= FIXED_DT && steps < cap) {
      this.step();
      this.acc -= FIXED_DT;
      steps++;
    }
    const t1 = performance.now();
    // スパイラル・オブ・デス対策：上限に達したら溜まった時間は捨てる（一瞬スローになるだけ）
    if (steps === cap && this.acc > FIXED_DT) {
      this.perf.dropped++;
      this.acc = Math.min(this.acc, FIXED_DT * 0.999);
    }
    // 物理が予算を超えたら次フレームは 2 ステップまで、余裕があれば通常上限へ戻す
    const physMs = t1 - t0;
    if (physMs > STEP_BUDGET_MS) this.stepCap = 2;
    else if (steps > 0 && physMs / steps < STEP_BUDGET_MS / (MAX_STEPS_PER_FRAME + 1)) this.stepCap = MAX_STEPS_PER_FRAME;
    const pf = this.perf;
    pf.frameMs += (dtReal * 1000 - pf.frameMs) * 0.05;
    pf.physMs += (physMs - pf.physMs) * 0.05;
    pf.steps += (steps - pf.steps) * 0.05;
    if (steps > 0) pf.stepMs += (physMs / steps - pf.stepMs) * 0.05;
    const alpha = this.acc / FIXED_DT;

    // フィーバー量（なめらかに）
    this.feverAmount += ((this.fever ? 1 : 0) - this.feverAmount) * Math.min(1, dtReal * 2.5);
    this.updateLights();

    // 押し出し台
    this.machine.setPusherFront(this.prevPusherFront + (this.pusherFront - this.prevPusherFront) * alpha);
    this.machine.update(this.time, this.feverAmount);
    this.backdrop.update(this.time, this.feverAmount);
    this.updateRebirthVisuals(false);

    this.chucker.updateVisual(alpha, this.time);
    this.writeInstances(alpha);
    this.updateItems(alpha);
    this.twinkleSpecials(dtReal);
    this.sparkles.update(dtReal);
    this.feverStars.target = this.fever ? 1 : 0;
    this.feverStars.update(dtReal, this.time);

    // 虹コインの発光パルス
    const rm = this.coinVis.rainbow.material;
    rm.emissiveIntensity = 0.45 + 0.2 * Math.sin(this.time * 4);

    const t2 = performance.now();
    this.renderer.render(this.scene, this.camera);
    pf.renderMs += (performance.now() - t2 - pf.renderMs) * 0.05;
  }

  private interp(p: Piece, alpha: number): number {
    this.v3.lerpVectors(p.prevP, p.curP, alpha);
    this.q4.slerpQuaternions(p.prevQ, p.curQ, alpha);
    if (p.fade >= 0) return Math.max(0.001, p.fade / 0.35);
    return 1;
  }

  private instCounts: Record<CoinKind, number> = { dream: 0, star: 0, moon: 0, heart: 0, unicorn: 0, rainbow: 0 };
  /** 前フレームで行列を書いたときのコイン構成（変化がなければ書き込み・転送を省く） */
  private instSig = -1;

  private writeInstances(alpha: number): void {
    const counts = this.instCounts;
    for (const k of KINDS) counts[k] = 0;
    // 全コインが静止（スリープ中）で構成も変わっていなければ何もしない
    let moving = false;
    let sig = this.coins.length * 7919;
    for (const c of this.coins) {
      sig = (sig * 31 + c.serial) | 0;
      if (!moving && (c.fade >= 0 || !c.prevP.equals(c.curP) || !c.prevQ.equals(c.curQ))) moving = true;
    }
    if (!moving && sig === this.instSig) return;
    this.instSig = sig;
    for (const c of this.coins) {
      const mesh = this.coinMeshes[c.kind];
      const n = counts[c.kind];
      if (n >= mesh.instanceMatrix.count) continue;
      if (c.prevP.equals(c.curP) && c.prevQ.equals(c.curQ)) {
        this.v3.copy(c.curP);
        this.q4.copy(c.curQ);
        this.s3.setScalar(c.fade >= 0 ? Math.max(0.001, c.fade / 0.35) : 1);
      } else {
        this.s3.setScalar(this.interp(c, alpha));
      }
      this.m4.compose(this.v3, this.q4, this.s3);
      mesh.setMatrixAt(n, this.m4);
      counts[c.kind] = n + 1;
    }
    for (const k of KINDS) {
      const mesh = this.coinMeshes[k];
      const n = counts[k];
      mesh.count = n;
      if (n === 0) continue;
      // 使っている分だけ GPU へ転送する
      const attr = mesh.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * 16);
      attr.needsUpdate = true;
    }
  }

  private updateItems(alpha: number): void {
    for (const it of this.items) {
      const s = this.interp(it, alpha);
      it.object.position.copy(this.v3);
      it.object.quaternion.copy(this.q4);
      it.object.scale.setScalar(s);
    }
  }

  private twinkleAcc = 0;
  /** 特殊コインやアイテムがときどきキラッと光る */
  private twinkleSpecials(dt: number): void {
    this.twinkleAcc += dt;
    if (this.twinkleAcc < 0.12) return;
    this.twinkleAcc = 0;
    // 特殊コインから1枚をランダムに選ぶ（リザーバー抽出：配列を作らない）
    let pick: Coin | null = null;
    let seen = 0;
    for (const c of this.coins) {
      if (c.kind === 'dream' || c.state !== 0 || c.fade >= 0) continue;
      if (Math.random() * ++seen < 1) pick = c;
    }
    if (pick) {
      const c = pick;
      this.sparkles.emit(c.curP.x, c.curP.y + 0.08, c.curP.z, COIN_SPARKLE_COLOR[c.kind], c.kind === 'rainbow' ? 3 : 1, 0.4, 0.5);
    }
    if (this.items.length && Math.random() < 0.5) {
      const it = this.items[Math.floor(Math.random() * this.items.length)];
      if (it.state === 0) this.sparkles.emit(it.curP.x, it.curP.y + 0.2, it.curP.z, 0xffffff, 1, it.radius, 0.4);
    }
  }

  private updateLights(): void {
    const f = this.feverAmount;
    this.hemi.intensity = 0.95 + f * 0.35;
    this.sun.intensity = 1.8 - f * 0.4;
    // フィーバー中は空色(半球光)と太陽光が虹色にゆっくり巡る（点光源は使わない＝ホットスポットなし・軽量）
    this.hemi.color.set('#fff4ff');
    this.sun.color.set('#fff6ee');
    if (f > 0.01) {
      this.tmpColor.setHSL((this.time * 0.2 + 0.5) % 1, 0.8, 0.82);
      this.sun.color.lerp(this.tmpColor, f * 0.6);
      this.tmpColor.setHSL((this.time * 0.2) % 1, 0.9, 0.8);
      this.hemi.color.lerp(this.tmpColor, f * 0.7);
      const bg = this.scene.background as THREE.Color;
      bg.set('#d9ccff').lerp(this.tmpColor.setHSL((this.time * 0.1) % 1, 0.7, 0.85), f);
      this.machine.tableMat.emissive.setHSL((this.time * 0.2) % 1, 0.8, 0.5);
      this.machine.tableMat.emissiveIntensity = f * 0.18;
    } else {
      (this.scene.background as THREE.Color).set('#d9ccff');
      this.machine.tableMat.emissiveIntensity = 0;
    }
  }

  private updateRebirthVisuals(force: boolean): void {
    const r = store.data?.rebirths ?? 0;
    if (!force && r === this.rebirthSeen) return;
    this.rebirthSeen = r;
    this.backdrop.setRebirths(r);
  }

  /* ------------------------------------------------------------ */
  /* カメラ・サイズ・品質                                          */
  /* ------------------------------------------------------------ */

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.renderer.setSize(w, h, false);
    this.fitCamera(w / h);
    this.backdrop.place(this.camera, this.wallTopScreen);
    this.updateRect();
  }

  private updateRect(): void {
    const r = this.container.getBoundingClientRect();
    this.rect = { left: r.left, top: r.top, width: Math.max(1, r.width), height: Math.max(1, r.height) };
  }

  /**
   * 構図合わせ：テーブル手前の縁が画面の VIEW_BOTTOM、奥の壁の上端が VIEW_TOP に来るよう
   * 距離と注視点を反復で求める。水平画角は固定（縦長でも横幅が切れない）。
   */
  private fitCamera(aspect: number): void {
    const cam = this.camera;
    const hfov = THREE.MathUtils.degToRad(CAMERA_HFOV_DEG);
    let vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / aspect));
    vfov = THREE.MathUtils.clamp(vfov, 20, 52);
    cam.fov = vfov;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    // 縦長(9:16 → 9:21)ほど少し真上寄りから見下ろす
    const tall = THREE.MathUtils.clamp((9 / 16 - aspect) / (9 / 16 - 9 / 21), 0, 1);
    const pitch = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG + 9 * tall);
    const dir = new THREE.Vector3(0, -Math.sin(pitch), -Math.cos(pitch));
    const wantF = 1 - 2 * VIEW_BOTTOM;
    const wantB0 = 1 - 2 * VIEW_TOP;
    const target = new THREE.Vector3();
    const p = new THREE.Vector3();
    // 手前の縁→VIEW_BOTTOM、奥の壁上端→(縦幅 scale 倍の位置) になる距離・注視点を求め、手前の縁の横幅(NDC)を返す
    const solve = (scale: number): number => {
      const wantB = wantF + (wantB0 - wantF) * scale;
      let d = 18;
      let tz = -1.2;
      for (let i = 0; i < 160; i++) {
        target.set(0, 0, tz);
        cam.position.copy(target).addScaledVector(dir, -d);
        cam.lookAt(target);
        cam.updateMatrixWorld();
        const f = p.set(0, 0, FRONT_Z).project(cam).y;
        const b = p.set(0, WALL_TOP, WALL_Z).project(cam).y;
        const span = b - f;
        if (span <= 0.01) {
          d *= 0.8;
          continue;
        }
        d *= Math.pow(span / (wantB - wantF), 0.3);
        tz -= ((b + f) / 2 - (wantB + wantF) / 2) * 1.0;
      }
      return p.set(HALF_W, 0, FRONT_Z).project(cam).x;
    };
    // 横幅がはみ出す縦長画面では、手前の縁を下部ナビの上に保ったまま盤面を少し小さくする
    //（空いた上側には背景のお店の小物が見える）
    if (solve(1) > FRONT_EDGE_NDC_X) {
      let lo = 0.5;
      let hi = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (solve(mid) > FRONT_EDGE_NDC_X) hi = mid;
        else lo = mid;
      }
      solve(lo);
    }
    this.wallTopScreen = (1 - p.set(0, WALL_TOP, WALL_Z).project(cam).y) / 2;
  }

  private toScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.v3.set(x, y, z).project(this.camera);
    return {
      x: this.rect.left + ((this.v3.x + 1) / 2) * this.rect.width,
      y: this.rect.top + ((1 - this.v3.y) / 2) * this.rect.height,
    };
  }

  private measure(dt: number): void {
    if (this.qualityMode !== 'auto' || dt <= 0) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    // 平均ではなく中央値付近（タブ切替や GC の単発スパイクで画質を落とさない）
    const ft = this.frameTimes;
    let sum = 0;
    for (let i = 0; i < ft.length; i++) sum += ft[i];
    const avg = sum / ft.length;
    ft.sort((a, b) => a - b);
    const typical = ft[Math.floor(ft.length * 0.6)];
    ft.length = 0;
    const fps = 1 / typical;
    // Firefox は 55〜58fps 程度で張り付くことがあるので、閾値は 54fps（以前は 48fps で、実質下がらなかった）
    if (fps < 54 && this.tier > 0) {
      this.tierFails[this.tier] = (this.tierFails[this.tier] ?? 0) + 1;
      this.tier--;
      this.goodSeconds = 0;
      this.applyTier();
    } else if (fps > 58.5) {
      this.goodSeconds += avg * 90;
      // 一度落ちた段へ戻るのは慎重に（2回落ちた段へは戻らない＝上下を繰り返してカクつかない）
      const next = this.tier + 1;
      const need = 12 * (1 + 2 * (this.tierFails[next] ?? 0));
      if (this.goodSeconds > need && next <= this.maxTier() && (this.tierFails[next] ?? 0) < 2) {
        this.tier = next;
        this.goodSeconds = 0;
        this.applyTier();
      }
    } else {
      this.goodSeconds = 0;
    }
  }

  private tierFails: number[] = [];

  private maxTier(): number {
    return window.devicePixelRatio >= 2 ? 3 : 2;
  }

  private applyTier(): void {
    const t = TIERS[this.tier];
    const pr = Math.min(window.devicePixelRatio || 1, t.pixelRatio);
    this.renderer.setPixelRatio(pr);
    const rect = this.container.getBoundingClientRect();
    this.renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    if (this.renderer.shadowMap.enabled !== t.shadows) {
      this.renderer.shadowMap.enabled = t.shadows;
      this.sun.castShadow = t.shadows;
      // シャドウ有無の切替はマテリアルの再コンパイルが必要
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
        else if (m) (m as THREE.Material).needsUpdate = true;
      });
    }
    this.feverStars.setDensity(t.particles);
  }

  /* ------------------------------------------------------------ */
  /* StageAPI                                                      */
  /* ------------------------------------------------------------ */

  dropCoin(xNorm: number, kind: CoinKind): void {
    if (!this.world) return;
    if (this.dropQueue.length > 120) this.dropQueue.shift();
    this.dropQueue.push({ x: THREE.MathUtils.clamp(Number.isFinite(xNorm) ? xNorm : 0, -1, 1), kind });
  }

  dropItem(itemId: string): void {
    if (!this.world) return;
    if (this.itemQueue.length < 8) this.itemQueue.push(itemId);
  }

  setPusher(params: PusherParams): void {
    this.pusherSpeed = THREE.MathUtils.clamp(params.speed, 0.2, 4);
    this.strokeTarget = THREE.MathUtils.clamp(params.stroke, 0.3, 1.6);
  }

  /** ほしのゲート（チャッカー）の速度・幅。呼ばれなければ speed=1, width=1 */
  setChucker(params: ChuckerParams): void {
    this.chucker?.setParams(params);
  }

  /**
   * 払い出し（コインシャワー/ジャックポット）。奥の壁の上から押し出し台の上へ count 枚を 1.5〜3 秒でザーッと降らせる。
   * - 連続で呼ばれたらキューに積み、残り枚数に合わせて速度を上げる（最大 3 枚/ステップ = 180 枚/秒）。
   * - キュー上限 PAYOUT_QUEUE_MAX を超えた分は捨てる（盤上は MAX_COINS で頭打ちなので、それ以上は物理的に置けない）。
   * - 盤上が MAX_COINS を超えると、奥の古いコインからふわっと消える（払い出し直後のコインは消さない）。
   */
  payout(count: number, kind: CoinKind = 'dream'): void {
    if (!this.world) return;
    const n = Math.max(0, Math.min(Math.floor(Number.isFinite(count) ? count : 0), PAYOUT_QUEUE_MAX - this.payoutQueue.length));
    if (n <= 0) return;
    const k: CoinKind = KINDS.includes(kind) ? kind : 'dream';
    for (let i = 0; i < n; i++) this.payoutQueue.push(k);
    const q = this.payoutQueue.length;
    const dur = THREE.MathUtils.clamp(1.2 + q / 50, PAYOUT_MIN_SEC, PAYOUT_MAX_SEC);
    this.payoutRate = Math.max(this.payoutRate * (this.payoutQueue.length > n ? 1 : 0), q / dur);
  }

  /**
   * デバッグ用：フレーム時間の内訳（ms, 指数移動平均）。
   * benchSteps > 0 なら、その回数だけ物理ステップを直接回して 1 ステップの平均時間も測る（盤面は進む）。
   */
  debugPerf(benchSteps = 0): Record<string, number> {
    const pf = this.perf;
    let awake = 0;
    let ccd = 0;
    for (const c of this.coins) {
      if (c.body && !c.body.isSleeping()) awake++;
      if (c.ccd) ccd++;
    }
    const out: Record<string, number> = {
      fps: +(1000 / pf.frameMs).toFixed(1),
      frameMs: +pf.frameMs.toFixed(2),
      physMsPerFrame: +pf.physMs.toFixed(3),
      stepMs: +pf.stepMs.toFixed(3),
      stepsPerFrame: +pf.steps.toFixed(2),
      renderCpuMs: +pf.renderMs.toFixed(2),
      droppedFrames: pf.dropped,
      stepCap: this.stepCap,
      coins: this.liveCoins,
      awake,
      ccd,
      payoutQueue: this.payoutQueue.length,
      tier: this.tier,
      pixelRatio: this.renderer?.getPixelRatio() ?? 0,
      drawCalls: this.renderer?.info.render.calls ?? 0,
      triangles: this.renderer?.info.render.triangles ?? 0,
    };
    if (benchSteps > 0) {
      let world = 0;
      const t0 = performance.now();
      const ow = this.world.step.bind(this.world);
      this.world.step = (...a: Parameters<RAPIER.World['step']>) => {
        const w0 = performance.now();
        ow(...a);
        world += performance.now() - w0;
      };
      try {
        for (let i = 0; i < benchSteps; i++) this.step();
      } finally {
        delete (this.world as { step?: unknown }).step;
      }
      out.benchStepMs = +((performance.now() - t0) / benchSteps).toFixed(3);
      out.benchWorldStepMs = +(world / benchSteps).toFixed(3);
      out.benchCoins = this.liveCoins;
    }
    return out;
  }

  setSideGuard(level: number): void {
    if (!this.world) return;
    const lv = THREE.MathUtils.clamp(level, 0, 1);
    this.guardLevel = lv;
    for (const c of this.guardColliders) this.world.removeCollider(c, true);
    this.guardColliders = [];
    const maxLen = FRONT_Z - 0.2 - SIDE_OPEN_Z;
    const len = maxLen * lv;
    this.machine.setSideGuard(lv, len);
    if (lv <= 0.001) return;
    const h = 0.35 + 0.65 * lv;
    for (const s of [-1, 1]) {
      const desc = RAPIER.ColliderDesc.cuboid(0.05, h / 2, len / 2)
        .setTranslation(s * (HALF_W + 0.05), h / 2, SIDE_OPEN_Z + len / 2)
        .setFriction(0.15);
      this.guardColliders.push(this.world.createCollider(desc));
    }
  }

  setFever(on: boolean): void {
    if (on && !this.fever) {
      for (let i = 0; i < 40; i++) {
        this.sparkles.emit((Math.random() * 2 - 1) * HALF_W, 0.4, WALL_Z + Math.random() * (FRONT_Z - WALL_Z), 0xffffff, 1, 0.2, 2.5);
      }
    }
    this.fever = on;
  }

  setQuality(q: QualityLevel): void {
    this.qualityMode = q;
    if (!this.renderer) return;
    if (q === 'high') this.tier = this.maxTier();
    else if (q === 'low') this.tier = 0;
    else this.tier = Math.min(this.tier, this.maxTier());
    this.frameTimes.length = 0;
    this.applyTier();
  }

  getCoinCount(): number {
    let n = 0;
    for (const c of this.coins) if (c.state === 0 && c.fade < 0) n++;
    return n + this.dropQueue.length + this.payoutQueue.length;
  }

  screenToDropX(clientX: number, clientY: number): number | null {
    this.updateRect();
    const r = this.rect;
    if (clientY > r.top + r.height * 0.88) return null; // 下部ナビ領域
    // 投入レーン（奥の壁の上端）の左右端をスクリーンに投影して線形マップ
    const left = this.toScreen(-HALF_W, WALL_TOP, WALL_Z).x;
    const right = this.toScreen(HALF_W, WALL_TOP, WALL_Z).x;
    // 手前ほど盤面が広く見えるので、タップ位置の高さで左右端を補間する
    const fl = this.toScreen(-HALF_W, 0, FRONT_Z);
    const fr = this.toScreen(HALF_W, 0, FRONT_Z);
    const top = this.toScreen(0, WALL_TOP, WALL_Z).y;
    const t = THREE.MathUtils.clamp((clientY - top) / Math.max(1, fl.y - top), 0, 1);
    const l = left + (fl.x - left) * t;
    const rr = right + (fr.x - right) * t;
    const x = ((clientX - l) / Math.max(1, rr - l)) * 2 - 1;
    return THREE.MathUtils.clamp(x, -1, 1);
  }

  /** 背景の考察用小物のタップ判定（BACKDROP_NOTES の object キーを返す） */
  pickBackdrop(clientX: number, clientY: number): string | null {
    if (!this.backdrop) return null;
    this.updateRect();
    const r = this.rect;
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const key: BackdropKey | null = this.backdrop.pick(this.ndc, this.camera, [this.machine.group]);
    return key;
  }

  /** 写真立ての中身を差し替える（追加API・任意） */
  setPhoto(src: string | HTMLCanvasElement): void {
    this.backdrop?.setPhoto(src);
  }

  getSnapshot(): BoardSnapshot {
    const coins: BoardSnapshot['coins'] = [];
    for (const c of this.coins) {
      if (c.state !== 0 || c.fade >= 0 || !c.body) continue;
      const t = c.body.translation();
      const q = c.body.rotation();
      coins.push({ k: c.kind, p: [r2(t.x), r2(t.y), r2(t.z)], r: [r3(q.x), r3(q.y), r3(q.z), r3(q.w)] });
    }
    const items: BoardSnapshot['items'] = [];
    for (const it of this.items) {
      if (it.state !== 0 || it.fade >= 0 || !it.body) continue;
      const t = it.body.translation();
      const q = it.body.rotation();
      items.push({ id: it.id, p: [r2(t.x), r2(t.y), r2(t.z)], r: [r3(q.x), r3(q.y), r3(q.z), r3(q.w)] });
    }
    return { coins, items };
  }

  restoreSnapshot(s: BoardSnapshot): void {
    if (!this.world || !s) return;
    this.clearBoard();
    const q = new THREE.Quaternion();
    for (const c of s.coins ?? []) {
      if (!KINDS.includes(c.k) || !Array.isArray(c.p) || !Array.isArray(c.r)) continue;
      q.set(c.r[0], c.r[1], c.r[2], c.r[3]).normalize();
      this.createCoin(c.k, c.p[0], c.p[1] + 0.005, c.p[2], q);
    }
    for (const it of s.items ?? []) {
      if (!Array.isArray(it.p) || !Array.isArray(it.r)) continue;
      q.set(it.r[0], it.r[1], it.r[2], it.r[3]).normalize();
      this.createItem(it.id, it.p[0], it.p[1] + 0.01, it.p[2], q);
    }
    this.settle(20);
  }

  /**
   * 初期盤面。投入とつり合った「平衡状態」の盤面（initialBoard.json, 押し出し台が一番奥の瞬間）を
   * ランダムに左右反転して置く。遊び始めから投入1枚あたりの手前落下が平衡値（≒0.8枚）になる。
   * 物理パラメータを変えたら `__game.stage.debugEquilibriumBoard()` の結果で initialBoard.json を作り直すこと。
   */
  fillInitialBoard(): void {
    if (!this.world) return;
    this.clearBoard();
    const mirror = Math.random() < 0.5;
    const q = new THREE.Quaternion();
    for (const c of INITIAL_BOARD as number[][]) {
      const [x, y, z, qx, qy, qz, qw] = c;
      // x を反転する鏡映：回転は (qx, -qy, -qz, qw)
      if (mirror) q.set(qx, -qy, -qz, qw).normalize();
      else q.set(qx, qy, qz, qw).normalize();
      this.createCoin('dream', mirror ? -x : x, y + 0.004, z + (Math.random() - 0.5) * 0.01, q);
    }
    // 少し動かして自然になじませる（イベントは出さない）
    this.settle(60);
  }

  /**
   * デバッグ用：投入（3枚/秒, ランダム位置）を seconds 秒続けて平衡状態の盤面を作り、
   * 押し出し台が一番奥に来た瞬間の dream コインを [x,y,z,qx,qy,qz,qw][] で返す（initialBoard.json の生成用）。
   * 盤面は書き換わる。
   */
  debugEquilibriumBoard(seconds = 120): number[][] {
    const prev = this.silent;
    this.silent = true;
    this.fillInitialBoard();
    // 投入を続けたまま、押し出し台が一番奥に来るのを待つ（最後の投入から 0.6 秒以上あけて空中のコインを着地させる）
    let last = this.pusherU;
    let lastDrop = 0;
    for (let i = 0; i < seconds * 60 + 600; i++) {
      const done = i >= seconds * 60;
      if (done && i - lastDrop > 36 && this.pusherU < last) break;
      last = this.pusherU;
      const pre = (1 - this.pusherU) * (PUSHER_PERIOD / this.pusherSpeed) * 60; // 奥に戻るまでのステップ数
      if (i % 20 === 0 && !(done && pre < 40)) {
        this.dropCoin(Math.random() * 2 - 1, 'dream');
        lastDrop = i;
      }
      this.step();
    }
    this.silent = prev;
    return this.getSnapshot()
      .coins.filter((c) => c.k === 'dream')
      .map((c) => [...c.p, ...c.r]);
  }

  /** イベントを出さずに物理を進めて盤面を落ち着かせる */
  private settle(steps: number): void {
    const prev = this.silent;
    this.silent = true;
    for (let i = 0; i < steps; i++) this.step();
    this.silent = prev;
    for (const c of this.coins) {
      c.prevP.copy(c.curP);
      c.prevQ.copy(c.curQ);
    }
    for (const it of this.items) {
      it.prevP.copy(it.curP);
      it.prevQ.copy(it.curQ);
    }
    this.acc = 0;
  }

  private clearBoard(): void {
    for (const c of this.coins) this.removeBody(c);
    for (const it of this.items) {
      this.removeBody(it);
      this.disposeItemObject(it);
    }
    this.coins = [];
    this.items = [];
    this.dropQueue = [];
    this.itemQueue = [];
    this.payoutQueue = [];
    this.payoutRate = 0;
    this.liveCoins = 0;
    // 押し出し台は一番奥から再開（復元時に台とコインが重ならないように）
    this.pusherU = 0;
    this.stroke = this.strokeTarget;
    this.pusherFront = this.prevPusherFront = PUSHER_MIN_FRONT;
    this.pusherBody.setTranslation({ x: 0, y: PUSHER_H / 2, z: PUSHER_MIN_FRONT - PUSHER_DEPTH / 2 }, true);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.acc = 0;
    this.lastTime = performance.now();
  }
}
