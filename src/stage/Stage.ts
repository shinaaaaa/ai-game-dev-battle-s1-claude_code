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
  CAMERA_PITCH_DEG,
  FRONT_EDGE_NDC_X,
  COIN_SPEC,
  DROP_Y,
  DROP_Z,
  FIXED_DT,
  FRONT_Z,
  GRAVITY,
  HALF_W,
  MAX_COINS,
  MAX_ITEMS,
  MAX_STEPS_PER_FRAME,
  PIT_Y,
  PUSHER_DEPTH,
  PUSHER_H,
  PUSHER_MIN_FRONT,
  PUSHER_PERIOD,
  PUSHER_STROKE,
  SIDE_OPEN_Z,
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
}
interface Coin extends Piece {
  kind: CoinKind;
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
  private pusherPhase = 0;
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
    world.integrationParameters.numSolverIterations = 4;
    this.world = world;

    const fixed = (hx: number, hy: number, hz: number, x: number, y: number, z: number, friction = 0.3) => {
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction).setRestitution(0.1), b);
      return b;
    };
    // テーブル
    fixed(HALF_W, 0.5, (FRONT_Z - BACK_Z) / 2, 0, -0.5, (FRONT_Z + BACK_Z) / 2, 0.32);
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
      RAPIER.ColliderDesc.cuboid(HALF_W - 0.01, PUSHER_H / 2, PUSHER_DEPTH / 2).setFriction(0.55).setRestitution(0.05),
      this.pusherBody,
    );
  }

  private pusherFrontAt(phase: number, stroke: number): number {
    return PUSHER_MIN_FRONT + PUSHER_STROKE * stroke * (1 - Math.cos(phase)) * 0.5;
  }

  private step(): void {
    // 押し出し台
    this.stroke += (this.strokeTarget - this.stroke) * 0.02;
    this.pusherPhase += ((Math.PI * 2) / PUSHER_PERIOD) * this.pusherSpeed * FIXED_DT;
    if (this.pusherPhase > Math.PI * 2) this.pusherPhase -= Math.PI * 2;
    this.prevPusherFront = this.pusherFront;
    this.pusherFront = this.pusherFrontAt(this.pusherPhase, this.stroke);
    this.pusherBody.setNextKinematicTranslation({ x: 0, y: PUSHER_H / 2, z: this.pusherFront - PUSHER_DEPTH / 2 });

    this.spawnQueued();
    this.world.step();
    this.clinkBudget = Math.min(3, this.clinkBudget + FIXED_DT * 14);

    let maxImpact = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      const imp = this.syncPiece(c);
      if (imp > maxImpact) maxImpact = imp;
      if (this.checkFall(c, true)) {
        this.coins.splice(i, 1);
      }
    }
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
    const live = (arr: Piece[]) => arr.filter((p) => p.state === 0 && p.fade < 0);
    const lc = live(this.coins);
    let over = lc.length - MAX_COINS;
    if (over > 0) {
      lc.sort((a, b) => a.curP.z - b.curP.z || a.serial - b.serial);
      for (let i = 0; i < lc.length && over > 0; i++, over--) this.startFade(lc[i]);
    }
    const li = live(this.items);
    let overI = li.length - MAX_ITEMS;
    if (overI > 0) {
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
    };
  }

  private createCoin(kind: CoinKind, x: number, y: number, z: number, q: THREE.Quaternion, vel?: THREE.Vector3, ang?: THREE.Vector3): Coin {
    const spec = COIN_SPEC[kind];
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.15)
      .setAngularDamping(0.5)
      .setSoftCcdPrediction(0.25);
    if (vel) desc.setLinvel(vel.x, vel.y, vel.z);
    if (ang) desc.setAngvel({ x: ang.x, y: ang.y, z: ang.z });
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(
      RAPIER.ColliderDesc.roundCylinder(spec.h / 2 - 0.012, spec.r - 0.012, 0.012)
        .setDensity(spec.density)
        .setFriction(0.32)
        .setRestitution(0.18),
      body,
    );
    const c = this.newPiece(x, y, z, q) as Coin;
    c.kind = kind;
    c.body = body;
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
        const e = new THREE.Euler((Math.random() - 0.5) * 1.2 + 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 1.2);
        const q = new THREE.Quaternion().setFromEuler(e);
        this.createCoin(
          d.kind,
          x,
          y,
          z,
          q,
          new THREE.Vector3((Math.random() - 0.5) * 0.4, -1.5, 0.6 + Math.random() * 0.6),
          new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14),
        );
        if (d.kind !== 'dream') this.sparkles.emit(x, y, z, COIN_SPARKLE_COLOR[d.kind], 10, 0.5, 1.4);
      });
    }
    if (this.itemQueue.length) {
      const id = this.itemQueue.shift()!;
      const x = (Math.random() - 0.5) * (HALF_W * 1.2);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.6, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.6));
      this.createItem(id, x, DROP_Y + 0.4, DROP_Z + 0.35, q, new THREE.Vector3(0, -1, 0.8));
      this.sparkles.emit(x, DROP_Y + 0.4, DROP_Z + 0.35, 0xfff0ff, 16, 0.7, 1.6);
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
    while (this.acc >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      this.step();
      this.acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.acc = Math.min(this.acc, FIXED_DT);
    const alpha = this.acc / FIXED_DT;

    // フィーバー量（なめらかに）
    this.feverAmount += ((this.fever ? 1 : 0) - this.feverAmount) * Math.min(1, dtReal * 2.5);
    this.updateLights();

    // 押し出し台
    this.machine.setPusherFront(this.prevPusherFront + (this.pusherFront - this.prevPusherFront) * alpha);
    this.machine.update(this.time, this.feverAmount);
    this.backdrop.update(this.time, this.feverAmount);
    this.updateRebirthVisuals(false);

    this.writeInstances(alpha);
    this.updateItems(alpha);
    this.twinkleSpecials(dtReal);
    this.sparkles.update(dtReal);
    this.feverStars.target = this.fever ? 1 : 0;
    this.feverStars.update(dtReal, this.time);

    // 虹コインの発光パルス
    const rm = this.coinVis.rainbow.material;
    rm.emissiveIntensity = 0.45 + 0.2 * Math.sin(this.time * 4);

    this.renderer.render(this.scene, this.camera);
  }

  private interp(p: Piece, alpha: number): number {
    this.v3.lerpVectors(p.prevP, p.curP, alpha);
    this.q4.slerpQuaternions(p.prevQ, p.curQ, alpha);
    if (p.fade >= 0) return Math.max(0.001, p.fade / 0.35);
    return 1;
  }

  private writeInstances(alpha: number): void {
    const counts: Record<string, number> = {};
    for (const k of KINDS) counts[k] = 0;
    for (const c of this.coins) {
      const mesh = this.coinMeshes[c.kind];
      const n = counts[c.kind];
      if (n >= mesh.instanceMatrix.count) continue;
      const s = this.interp(c, alpha);
      this.s3.setScalar(s);
      this.m4.compose(this.v3, this.q4, this.s3);
      mesh.setMatrixAt(n, this.m4);
      counts[c.kind] = n + 1;
    }
    for (const k of KINDS) {
      const mesh = this.coinMeshes[k];
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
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
    const special = this.coins.filter((c) => c.kind !== 'dream' && c.state === 0 && c.fade < 0);
    if (special.length) {
      const c = special[Math.floor(Math.random() * special.length)];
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
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const fps = 1 / avg;
    if (fps < 48 && this.tier > 0) {
      this.tier--;
      this.goodSeconds = 0;
      this.applyTier();
    } else if (fps > 58) {
      this.goodSeconds += avg * 90;
      if (this.goodSeconds > 12 && this.tier < this.maxTier()) {
        this.tier++;
        this.goodSeconds = 0;
        this.applyTier();
      }
    } else {
      this.goodSeconds = 0;
    }
  }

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

  /** TODO(iter2): ほしのゲート（チャッカー）。Stage 担当が実装 */
  setChucker(_params: ChuckerParams): void {}

  /** TODO(iter2): 払い出し。暫定で投入口から落とす */
  payout(count: number, kind: CoinKind = 'dream'): void {
    for (let i = 0; i < count; i++) this.dropCoin(Math.random() * 1.6 - 0.8, kind);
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
    return n + this.dropQueue.length;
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

  fillInitialBoard(): void {
    if (!this.world) return;
    this.clearBoard();
    const kind: CoinKind = 'dream';
    const spec = COIN_SPEC[kind];
    const dx = spec.r * 2 + 0.03;
    const dz = dx * 0.87;
    const maxX = HALF_W - spec.r - 0.02;
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const place = (x: number, y: number, z: number, tilt = 0.06) => {
      e.set((Math.random() - 0.5) * tilt, Math.random() * Math.PI * 2, (Math.random() - 0.5) * tilt);
      q.setFromEuler(e);
      this.createCoin(kind, x, y, z, q);
    };
    // 1段目：テーブル全面（手前は縁ぎりぎりまで）
    let row = 0;
    for (let z = PUSHER_MIN_FRONT + spec.r + 0.05; z < FRONT_Z - 0.05; z += dz, row++) {
      const off = row % 2 ? dx / 2 : 0;
      for (let x = -maxX + off; x <= maxX + 0.001; x += dx) place(x + (Math.random() - 0.5) * 0.04, spec.h / 2 + 0.002, z);
    }
    // 2段目：まばらに重ねる（手前寄りを多めにして落ちそうな雰囲気に）
    row = 0;
    for (let z = PUSHER_MIN_FRONT + spec.r + 0.4; z < FRONT_Z - 0.2; z += dz, row++) {
      const off = row % 2 ? 0 : dx / 2;
      const density = 0.35 + 0.4 * ((z - PUSHER_MIN_FRONT) / (FRONT_Z - PUSHER_MIN_FRONT));
      for (let x = -maxX + off; x <= maxX; x += dx) {
        if (Math.random() < density) place(x, spec.h * 1.5 + 0.01, z + dz / 2, 0.25);
      }
    }
    // 押し出し台の上
    row = 0;
    for (let z = WALL_Z + spec.r + 0.08; z < PUSHER_MIN_FRONT - spec.r; z += dz, row++) {
      const off = row % 2 ? dx / 2 : 0;
      for (let x = -maxX + off; x <= maxX; x += dx) if (Math.random() < 0.8) place(x, PUSHER_H + spec.h / 2 + 0.01, z);
    }
    // 少し動かして自然になじませる（イベントは出さない）
    this.settle(150);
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
    // 押し出し台は一番奥から再開（復元時に台とコインが重ならないように）
    this.pusherPhase = 0;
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
