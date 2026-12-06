import * as THREE from 'three';
import {
  FRONT_Z,
  GUTTER,
  HALF_W,
  PIT_Y,
  PUSHER_H,
  SIDE_OPEN_Z,
  WALL_TOP,
  WALL_Z,
} from './constants';
import { canvasTexture, makeCanvas, roundRect, softStarPath, sparklePath } from './draw';

/** 環境マップ：パステルのスタジオ照明（コインの照り返し用） */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const colors: number[] = [];
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const top = new THREE.Color('#fff8ff');
  const mid = new THREE.Color('#ffc9e3');
  const bot = new THREE.Color('#bfe9ff');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y > 0) c.copy(mid).lerp(top, y);
    else c.copy(mid).lerp(bot, -y);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // ソフトボックス（白とラベンダーのハイライト）
  const box = (col: THREE.ColorRepresentation, k: number, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  box('#ffffff', 3.5, 0, 8, 2, 7, 4);
  box('#ffb0d8', 2, -7, 3, 4, 3, 5);
  box('#b8c8ff', 2, 7, 3, -2, 3, 5);
  box('#fff3c4', 2.5, 0, 2, 8, 6, 2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  geo.dispose();
  return rt.texture;
}

function tableTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = Math.round((512 * (FRONT_Z - WALL_Z)) / (2 * HALF_W));
  const [c, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d9ccff');
  g.addColorStop(0.55, '#e6dcff');
  g.addColorStop(1, '#d4f5ec');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 格子（キルティング風）
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  const step = 48;
  for (let i = -H; i < W + H; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, H);
    ctx.lineTo(i + H, 0);
    ctx.stroke();
  }
  // 中央のメダリオン
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#ffffff';
  softStarPath(ctx, W / 2, H * 0.58, 110, 50);
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 10]);
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.58, 150, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // ちりばめた星
  const rnd = mulberry(7);
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    ctx.fillStyle = ['#fff7c2', '#ffd1e6', '#ffffff', '#c9f3ff'][i % 4];
    ctx.globalAlpha = 0.65;
    softStarPath(ctx, x, y, 7 + rnd() * 6, 3.5);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 手前のしましま帯（ここから落ちたらゲット！）
  const bandH = 28;
  for (let x = -bandH; x < W + bandH; x += 32) {
    ctx.fillStyle = '#fff3a8';
    ctx.beginPath();
    ctx.moveTo(x, H - bandH);
    ctx.lineTo(x + 16, H - bandH);
    ctx.lineTo(x + 16 + bandH, H);
    ctx.lineTo(x + bandH, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,183,213,0.55)';
  ctx.fillRect(0, H - bandH - 4, W, 4);
  return canvasTexture(c);
}

function pusherTopTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#fff4fa' : '#ffcfe4';
    ctx.fillRect((i * 256) / 8, 0, 256 / 8, 512);
  }
  ctx.globalAlpha = 0.6;
  for (let y = 20; y < 512; y += 64) {
    ctx.fillStyle = '#ffffff';
    softStarPath(ctx, 64 + ((y / 64) % 2) * 128, y, 10, 4.5);
    ctx.fill();
  }
  return canvasTexture(c);
}

function pusherFrontTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 64);
  ctx.fillStyle = '#ffb7d5';
  ctx.fillRect(0, 0, 512, 64);
  // 白いフリル（スカラップ）
  ctx.fillStyle = '#fffafc';
  ctx.fillRect(0, 0, 512, 18);
  for (let x = 0; x < 512; x += 32) {
    ctx.beginPath();
    ctx.arc(x + 16, 18, 16, 0, Math.PI);
    ctx.fill();
  }
  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = '#fff3a8';
    softStarPath(ctx, x + 16, 48, 7, 3.2);
    ctx.fill();
  }
  return canvasTexture(c);
}

function wallTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, '#c7b3ff');
  g.addColorStop(1, '#f2c7ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 192);
  // アーチ窓の並び
  for (let i = 0; i < 6; i++) {
    const x = 26 + i * 80;
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    roundRect(ctx, x, 48, 60, 120, 28);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    softStarPath(ctx, x + 30, 98, 12, 5.5);
    ctx.fill();
  }
  // 投入口（上端のレール）
  ctx.fillStyle = '#5b4a78';
  ctx.fillRect(0, 0, 512, 22);
  const lg = ctx.createLinearGradient(0, 18, 0, 34);
  lg.addColorStop(0, '#fff6c9');
  lg.addColorStop(1, '#ffd36b');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 22, 512, 10);
  return canvasTexture(c);
}

function marqueeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  ctx.clearRect(0, 0, 1024, 256);
  // 雲形の看板
  ctx.fillStyle = '#fff6fb';
  ctx.strokeStyle = '#ffb7d5';
  ctx.lineWidth = 10;
  roundRect(ctx, 30, 40, 964, 190, 90);
  ctx.fill();
  ctx.stroke();
  const g = ctx.createLinearGradient(0, 60, 0, 210);
  g.addColorStop(0, '#ffd9ec');
  g.addColorStop(1, '#d9ccff');
  ctx.fillStyle = g;
  roundRect(ctx, 56, 62, 912, 146, 70);
  ctx.fill();
  // 中央の月と星
  ctx.fillStyle = '#fff3a8';
  softStarPath(ctx, 512, 34, 34, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffb7d5';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.font = '800 64px "M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Arial Rounded MT Bold",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('STAR SUGAR PUSHER', 512, 140);
  const tg = ctx.createLinearGradient(0, 110, 0, 170);
  tg.addColorStop(0, '#ff8fc0');
  tg.addColorStop(1, '#a184ff');
  ctx.fillStyle = tg;
  ctx.fillText('STAR SUGAR PUSHER', 512, 140);
  ctx.fillStyle = '#ffffff';
  sparklePath(ctx, 110, 110, 18);
  ctx.fill();
  sparklePath(ctx, 914, 168, 14);
  ctx.fill();
  return canvasTexture(c);
}

function stripeTexture(a: string, b: string, n = 8, diag = true): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = b;
  const w = 128 / n;
  for (let i = -n; i < n * 2; i += 2) {
    ctx.beginPath();
    if (diag) {
      ctx.moveTo(i * w, 0);
      ctx.lineTo(i * w + w, 0);
      ctx.lineTo(i * w + w + 128, 128);
      ctx.lineTo(i * w + 128, 128);
    } else {
      ctx.rect(i * w, 0, w, 128);
    }
    ctx.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function cabinetTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#ffc4de';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 128; x += 32) {
      const ox = (y / 32) % 2 ? 16 : 0;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(x + ox + 8, y + 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * プッシャー本体の見た目（物理は Stage 側）。
 */
export class Machine {
  readonly group = new THREE.Group();
  readonly pusher: THREE.Mesh;
  readonly tableMat: THREE.MeshStandardMaterial;
  private guardL: THREE.Mesh;
  private guardR: THREE.Mesh;
  private bulbs: THREE.InstancedMesh;
  private bulbPhase: Float32Array;
  private bulbColor = new THREE.Color();
  private bulbPalette = [new THREE.Color('#fff3a8'), new THREE.Color('#ffb7d5'), new THREE.Color('#b8dcff'), new THREE.Color('#b5f0e0')];

  constructor() {
    const g = this.group;
    // テーブル
    const depth = FRONT_Z - WALL_Z;
    this.tableMat = new THREE.MeshStandardMaterial({ map: tableTexture(), roughness: 0.55, metalness: 0.05 });
    const table = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, depth), this.tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.set(0, 0, WALL_Z + depth / 2);
    table.receiveShadow = true;
    g.add(table);
    // テーブル手前の面と金のふち
    const frontFace = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2, 0.5),
      new THREE.MeshStandardMaterial({ map: stripeTexture('#ffb7d5', '#ffd1e6', 10), roughness: 0.6 }),
    );
    (frontFace.material as THREE.MeshStandardMaterial).map!.repeat.set(6, 0.5);
    frontFace.position.set(0, -0.25, FRONT_Z);
    g.add(frontFace);
    const gold = new THREE.MeshStandardMaterial({ color: '#ffe3a3', metalness: 0.8, roughness: 0.25 });
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, HALF_W * 2 + 0.1, 12), gold);
    trim.rotation.z = Math.PI / 2;
    trim.position.set(0, -0.04, FRONT_Z + 0.01);
    g.add(trim);

    // 押し出し台
    const pinkSide = new THREE.MeshStandardMaterial({ color: '#ffc4de', roughness: 0.5 });
    const topTex = pusherTopTexture();
    topTex.wrapS = topTex.wrapT = THREE.RepeatWrapping;
    topTex.repeat.set(1, 1);
    const pusherMats = [
      pinkSide,
      pinkSide,
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.4 }),
      pinkSide,
      new THREE.MeshStandardMaterial({ map: pusherFrontTexture(), roughness: 0.5 }),
      pinkSide,
    ];
    const pusherGeo = new THREE.BoxGeometry(HALF_W * 2 - 0.02, PUSHER_H, 1);
    pusherGeo.translate(0, 0, -0.5); // 前面を原点に（奥へ伸縮させる）
    this.pusher = new THREE.Mesh(pusherGeo, pusherMats);
    this.pusher.castShadow = true;
    this.pusher.receiveShadow = true;
    g.add(this.pusher);

    // 奥の壁
    const wallH = WALL_TOP - PUSHER_H;
    const wallTex = wallTexture();
    const wallMats = [pinkSide, pinkSide, new THREE.MeshStandardMaterial({ color: '#5b4a78' }), pinkSide, new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.5 }), pinkSide];
    const wall = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 0.3, wallH, 0.3), wallMats);
    wall.position.set(0, PUSHER_H + 0.03 + wallH / 2, WALL_Z - 0.15);
    wall.receiveShadow = true;
    g.add(wall);
    // 投入口の縁（金）
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, HALF_W * 2 + 0.4, 12), gold);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, WALL_TOP + 0.03, WALL_Z + 0.02);
    g.add(rail);

    // 看板（奥の壁に貼る。背景の窓や月を隠さないよう壁より上には出さない）
    const signW = HALF_W * 2 - 0.4;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(signW, signW / 4),
      new THREE.MeshStandardMaterial({ map: marqueeTexture(), transparent: true, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.12 }),
    );
    sign.material.emissiveMap = sign.material.map;
    sign.position.set(0, PUSHER_H + 0.03 + wallH / 2 - 0.04, WALL_Z + 0.006);
    g.add(sign);

    // 左右のアクリル壁（奥側：落ちない区間）
    const acrylic = new THREE.MeshStandardMaterial({
      color: '#ffe6f4', transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide,
    });
    const backLen = SIDE_OPEN_Z - WALL_Z;
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.25, backLen), acrylic);
      panel.position.set(s * (HALF_W + 0.05), 0.625, WALL_Z + backLen / 2);
      g.add(panel);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, backLen, 8), gold);
      top.rotation.x = Math.PI / 2;
      top.position.set(s * (HALF_W + 0.05), 1.25, WALL_Z + backLen / 2);
      g.add(top);
      // 手前の低いフチ
      const lipLen = FRONT_Z - SIDE_OPEN_Z;
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, lipLen, 8), gold);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(s * (HALF_W + 0.02), 0.04, SIDE_OPEN_Z + lipLen / 2);
      g.add(lip);
    }

    // サイドガード（ミントのアクリル、レベルで伸びる）
    const guardMat = new THREE.MeshStandardMaterial({
      color: '#b5f0e0', transparent: true, opacity: 0.45, roughness: 0.15, depthWrite: false, emissive: new THREE.Color('#b5f0e0'), emissiveIntensity: 0.25,
    });
    const guardGeo = new THREE.BoxGeometry(0.07, 1, 1);
    guardGeo.translate(0, 0.5, 0.5); // 原点を下端・奥端に
    this.guardL = new THREE.Mesh(guardGeo, guardMat);
    this.guardR = new THREE.Mesh(guardGeo, guardMat);
    this.guardL.position.set(-(HALF_W + 0.05), 0, SIDE_OPEN_Z);
    this.guardR.position.set(HALF_W + 0.05, 0, SIDE_OPEN_Z);
    g.add(this.guardL, this.guardR);
    this.setSideGuard(0, 0.3);

    // キャビネット（左右）
    const cabTex = cabinetTexture();
    const cabMat = new THREE.MeshStandardMaterial({ map: cabTex, roughness: 0.6 });
    cabTex.repeat.set(1, 3);
    const cabLen = FRONT_Z + 2.2 - (WALL_Z - 1.5);
    const cabW = 2.2;
    for (const s of [-1, 1]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(cabW, 3.4, cabLen), cabMat);
      cab.position.set(s * (HALF_W + GUTTER + cabW / 2), 0.25 - 1.7, WALL_Z - 1.5 + cabLen / 2);
      cab.receiveShadow = true;
      g.add(cab);
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, cabLen, 10), gold);
      edge.rotation.x = Math.PI / 2;
      edge.position.set(s * (HALF_W + GUTTER), 0.27, WALL_Z - 1.5 + cabLen / 2);
      g.add(edge);
      // 奥の柱（キャンディストライプ）
      const pt = stripeTexture('#ffffff', '#ff9cc8', 6);
      pt.repeat.set(2, 3);
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, WALL_TOP + 0.4, 16),
        new THREE.MeshStandardMaterial({ map: pt, roughness: 0.35 }),
      );
      pillar.position.set(s * (HALF_W + 0.5), (WALL_TOP + 0.4) / 2, WALL_Z - 0.25);
      g.add(pillar);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), new THREE.MeshStandardMaterial({ color: '#fff3a8', emissive: new THREE.Color('#fff3a8'), emissiveIntensity: 0.4, roughness: 0.3 }));
      ball.position.set(s * (HALF_W + 0.5), WALL_TOP + 0.6, WALL_Z - 0.25);
      g.add(ball);
    }
    // 落とし穴（左右・手前）の底
    const pitMat = new THREE.MeshBasicMaterial({ color: '#4a3b74' });
    for (const s of [-1, 1]) {
      const pit = new THREE.Mesh(new THREE.PlaneGeometry(GUTTER, FRONT_Z - WALL_Z + 3), pitMat);
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(s * (HALF_W + GUTTER / 2), PIT_Y, (FRONT_Z + WALL_Z) / 2 + 1.5);
      g.add(pit);
      // 内壁（テーブル側面）
      const side = new THREE.Mesh(new THREE.PlaneGeometry(FRONT_Z - WALL_Z, -PIT_Y), new THREE.MeshStandardMaterial({ color: '#b9a6ee', roughness: 0.8 }));
      side.rotation.y = (s * Math.PI) / 2;
      side.position.set(s * HALF_W, PIT_Y / 2, (FRONT_Z + WALL_Z) / 2);
      g.add(side);
    }
    // 手前の落とし口：暗いスリット（コインはここに吸い込まれる）
    const slotMat = new THREE.MeshBasicMaterial({ color: '#3b2d63' });
    const frontPit = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + GUTTER * 2, 1.2), slotMat);
    frontPit.rotation.x = -Math.PI / 2;
    frontPit.position.set(0, -1.1, FRONT_Z + 0.5);
    g.add(frontPit);
    const frontInner = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 0.6), new THREE.MeshStandardMaterial({ color: '#b9a3f0', roughness: 0.8 }));
    frontInner.position.set(0, -0.8, FRONT_Z);
    g.add(frontInner);

    // 手前のカウンター（受け皿）
    const counterTex = stripeTexture('#fff6fb', '#ffe0ee', 8, false);
    counterTex.repeat.set(5, 1);
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_W * 2 + GUTTER * 2 + 4.4, 3, 3.2),
      [
        cabMat, cabMat,
        new THREE.MeshStandardMaterial({ map: counterTex, roughness: 0.55 }),
        cabMat,
        new THREE.MeshStandardMaterial({ color: '#ffb7d5', roughness: 0.6 }),
        cabMat,
      ],
    );
    const cTop = -0.2;
    const cFront = FRONT_Z + 0.7;
    counter.position.set(0, cTop - 1.5, cFront + 1.6);
    counter.receiveShadow = true;
    g.add(counter);
    const counterTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, HALF_W * 2 + GUTTER * 2 + 4.4, 12), gold);
    counterTrim.rotation.z = Math.PI / 2;
    counterTrim.position.set(0, cTop + 0.02, cFront);
    g.add(counterTrim);
    // カウンター上の受け皿（トレイ）
    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.2, 0.18, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: '#ffe3a3', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }),
    );
    tray.scale.set(1.6, 1, 0.42);
    tray.position.set(0, cTop + 0.09, cFront + 0.8);
    g.add(tray);
    const trayIn = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshStandardMaterial({ color: '#fff3a8', metalness: 0.5, roughness: 0.35 }));
    trayIn.rotation.x = -Math.PI / 2;
    trayIn.scale.set(1.6, 0.42, 1);
    trayIn.position.set(0, cTop + 0.01, cFront + 0.8);
    g.add(trayIn);

    // 電飾（看板まわり＋キャビネットのふち）
    const bulbPos: THREE.Vector3[] = [];
    const mw = HALF_W + 0.8;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      bulbPos.push(new THREE.Vector3(-mw + t * mw * 2, WALL_TOP + 0.33, WALL_Z - 0.2));
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const z = WALL_Z + 0.3 + i * ((FRONT_Z - WALL_Z) / 11.5);
        bulbPos.push(new THREE.Vector3(s * (HALF_W + GUTTER + 0.35), 0.33, z));
      }
    }
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbPos.length);
    this.bulbPhase = new Float32Array(bulbPos.length);
    const m4 = new THREE.Matrix4();
    bulbPos.forEach((p, i) => {
      m4.makeTranslation(p.x, p.y, p.z);
      this.bulbs.setMatrixAt(i, m4);
      this.bulbs.setColorAt(i, this.bulbPalette[i % 4]);
      this.bulbPhase[i] = i;
    });
    this.bulbs.frustumCulled = false;
    g.add(this.bulbs);
  }

  setPusherFront(front: number): void {
    // 見た目は壁の少し奥までに切り詰める（壁越しに台の上面が見えないように）
    this.pusher.position.set(0, PUSHER_H / 2, front);
    this.pusher.scale.z = front - (WALL_Z - 0.32);
  }

  setSideGuard(level: number, len: number): void {
    const vis = level > 0.001;
    this.guardL.visible = this.guardR.visible = vis;
    if (!vis) return;
    const h = 0.35 + 0.65 * level;
    this.guardL.scale.set(1, h, len);
    this.guardR.scale.set(1, h, len);
  }

  /** 電飾のチカチカ（フィーバー中は速く・虹色に） */
  update(time: number, fever: number): void {
    const n = this.bulbPhase.length;
    const speed = 3 + fever * 9;
    for (let i = 0; i < n; i++) {
      const on = 0.5 + 0.5 * Math.sin(time * speed - this.bulbPhase[i] * 0.9);
      if (fever > 0.05) {
        this.bulbColor.setHSL(((i * 0.07 + time * 0.5) % 1), 0.9, 0.75);
      } else {
        this.bulbColor.copy(this.bulbPalette[i % 4]);
      }
      this.bulbColor.multiplyScalar(0.45 + 0.75 * on);
      this.bulbs.setColorAt(i, this.bulbColor);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}

