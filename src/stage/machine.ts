import * as THREE from 'three';
import {
  FRONT_Z,
  GUTTER,
  HALF_W,
  PIT_Y,
  PUSHER_DEPTH,
  PUSHER_H,
  SIDE_OPEN_Z,
  WALL_TOP,
  WALL_Z,
} from './constants';
import { canvasTexture, heartPath, makeCanvas, roundRect, softStarPath, sparklePath } from './draw';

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
  box('#ffffff', 6, 0, 8, 2, 7, 4);
  box('#ffe0f0', 3, -7, 3, 4, 3, 5);
  box('#e0e8ff', 3, 7, 3, -2, 3, 5);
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
    topTex.repeat.set(1, PUSHER_DEPTH / 2.5);
    const pusherMats = [
      pinkSide,
      pinkSide,
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.4 }),
      pinkSide,
      new THREE.MeshStandardMaterial({ map: pusherFrontTexture(), roughness: 0.5 }),
      pinkSide,
    ];
    this.pusher = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 - 0.02, PUSHER_H, PUSHER_DEPTH), pusherMats);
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

    // 看板
    const marquee = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2 + 1.6, (HALF_W * 2 + 1.6) / 4),
      new THREE.MeshStandardMaterial({ map: marqueeTexture(), transparent: true, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.15 }),
    );
    marquee.material.emissiveMap = marquee.material.map;
    marquee.position.set(0, WALL_TOP + 0.95, WALL_Z - 0.35);
    marquee.rotation.x = -0.25;
    g.add(marquee);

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
        new THREE.CylinderGeometry(0.22, 0.22, 3.2, 16),
        new THREE.MeshStandardMaterial({ map: pt, roughness: 0.35 }),
      );
      pillar.position.set(s * (HALF_W + 0.55), 1.6, WALL_Z - 0.35);
      g.add(pillar);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshStandardMaterial({ color: '#fff3a8', emissive: new THREE.Color('#fff3a8'), emissiveIntensity: 0.4, roughness: 0.3 }));
      ball.position.set(s * (HALF_W + 0.55), 3.3, WALL_Z - 0.35);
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
    const frontPit = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + GUTTER * 2, 2.5), pitMat);
    frontPit.rotation.x = -Math.PI / 2;
    frontPit.position.set(0, PIT_Y, FRONT_Z + 1.25);
    g.add(frontPit);
    const frontInner = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, -PIT_Y - 0.5), new THREE.MeshStandardMaterial({ color: '#c3b0f2', roughness: 0.8 }));
    frontInner.position.set(0, -0.5 + PIT_Y / 2 + 0.25, FRONT_Z);
    g.add(frontInner);

    // 手前のカウンター（受け皿）
    const counterTex = stripeTexture('#fff6fb', '#ffe0ee', 8, false);
    counterTex.repeat.set(5, 1);
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_W * 2 + GUTTER * 2 + 4.4, 3, 2.6),
      [
        cabMat, cabMat,
        new THREE.MeshStandardMaterial({ map: counterTex, roughness: 0.55 }),
        cabMat,
        new THREE.MeshStandardMaterial({ color: '#ffb7d5', roughness: 0.6 }),
        cabMat,
      ],
    );
    counter.position.set(0, -0.35 - 1.5, FRONT_Z + 1.55 + 1.3);
    counter.receiveShadow = true;
    g.add(counter);
    const counterTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, HALF_W * 2 + GUTTER * 2 + 4.4, 12), gold);
    counterTrim.rotation.z = Math.PI / 2;
    counterTrim.position.set(0, -0.33, FRONT_Z + 1.55);
    g.add(counterTrim);
    // カウンター上の受け皿（トレイ）
    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.2, 0.18, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: '#ffe3a3', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }),
    );
    tray.scale.set(1.5, 1, 0.55);
    tray.position.set(0, -0.26, FRONT_Z + 2.55);
    g.add(tray);
    const trayIn = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshStandardMaterial({ color: '#fff3a8', metalness: 0.5, roughness: 0.35 }));
    trayIn.rotation.x = -Math.PI / 2;
    trayIn.scale.set(1.5, 0.55, 1);
    trayIn.position.set(0, -0.34, FRONT_Z + 2.55);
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
    this.pusher.position.set(0, PUSHER_H / 2, front - PUSHER_DEPTH / 2);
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

/* ------------------------------------------------------------------ */
/* 背景：おかし屋さんの店内（夜空の窓・月・棚・写真立て）              */
/* ------------------------------------------------------------------ */

const BG_W = 576;
const BG_H = 1024;

function drawBackdrop(ctx: CanvasRenderingContext2D): void {
  // 壁紙：ピンクのストライプ
  for (let x = 0; x < BG_W; x += 36) {
    ctx.fillStyle = (x / 36) % 2 ? '#ffe3f0' : '#ffd3e8';
    ctx.fillRect(x, 0, 36, BG_H);
  }
  const rnd = mulberry(3);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 70; i++) {
    softStarPath(ctx, rnd() * BG_W, rnd() * BG_H, 4 + rnd() * 3, 2);
    ctx.fill();
  }
  // アーチ窓（夜空）
  const wx = 150;
  const ww = 276;
  const wy = 6;
  const wh = 200;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(wx, wy + wh);
  ctx.lineTo(wx, wy + ww / 2);
  ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
  ctx.lineTo(wx + ww, wy + wh);
  ctx.closePath();
  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#2c2768');
  sky.addColorStop(0.55, '#7a5bbf');
  sky.addColorStop(1, '#f6a9d0');
  ctx.fillStyle = sky;
  ctx.fill();
  ctx.clip();
  for (let i = 0; i < 60; i++) {
    const x = wx + rnd() * ww;
    const y = wy + rnd() * wh * 0.75;
    ctx.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + rnd() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  sparklePath(ctx, wx + 60, wy + 70, 9);
  ctx.fill();
  sparklePath(ctx, wx + 220, wy + 140, 7);
  ctx.fill();
  // おかしの街のシルエット
  const roofs = [
    [0, 40, 50], [42, 58, 36], [92, 30, 60], [140, 52, 44], [182, 36, 54], [230, 50, 46],
  ];
  roofs.forEach(([x, w, h], i) => {
    const bx = wx + x;
    const by = wy + wh - h;
    ctx.fillStyle = ['#9b7fd6', '#b48ad8', '#8f78cf'][i % 3];
    roundRect(ctx, bx, by, w, h + 4, 8);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx - 4, by + 4);
    ctx.lineTo(bx + w / 2, by - 18);
    ctx.lineTo(bx + w + 4, by + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3a8';
    for (let k = 0; k < 2; k++) {
      ctx.fillRect(bx + 8 + k * (w / 2 - 4), by + 12, 7, 9);
    }
  });
  ctx.restore();
  // 窓枠
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#fff6e9';
  ctx.beginPath();
  ctx.moveTo(wx, wy + wh);
  ctx.lineTo(wx, wy + ww / 2);
  ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
  ctx.lineTo(wx + ww, wy + wh);
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy + 4);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + ww / 2 + 10);
  ctx.lineTo(wx + ww, wy + ww / 2 + 10);
  ctx.stroke();
  // カーテン
  for (const s of [-1, 1]) {
    const cx = s < 0 ? wx - 6 : wx + ww + 6;
    const cg = ctx.createLinearGradient(cx - 40, 0, cx + 40, 0);
    cg.addColorStop(0, '#c9b6ff');
    cg.addColorStop(0.5, '#e4d9ff');
    cg.addColorStop(1, '#c9b6ff');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(cx - 34 * s, 0);
    ctx.lineTo(cx + 26 * s, 0);
    ctx.quadraticCurveTo(cx - 6 * s, 120, cx + 14 * s, 230);
    ctx.lineTo(cx - 34 * s, 230);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb7d5';
    ctx.beginPath();
    ctx.arc(cx - 6 * s, 150, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // 電飾ガーランド
  ctx.strokeStyle = '#8a78a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 18);
  ctx.quadraticCurveTo(BG_W / 4, 70, BG_W / 2, 24);
  ctx.quadraticCurveTo((BG_W * 3) / 4, 70, BG_W, 18);
  ctx.stroke();
  const bulbCols = ['#fff3a8', '#ffb7d5', '#b8dcff', '#b5f0e0', '#d9c8ff'];
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    const half = t < 0.5;
    const u = half ? t * 2 : (t - 0.5) * 2;
    const x0 = half ? 0 : BG_W / 2;
    const x = x0 + u * (BG_W / 2);
    const y = (1 - u) * (1 - u) * (half ? 18 : 24) + 2 * (1 - u) * u * 70 + u * u * (half ? 24 : 18);
    ctx.fillStyle = bulbCols[i % 5];
    ctx.shadowColor = bulbCols[i % 5];
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  // 棚（左右）
  const shelf = (x: number, y: number, w: number) => {
    ctx.fillStyle = '#fff0dc';
    roundRect(ctx, x, y, w, 12, 5);
    ctx.fill();
    ctx.fillStyle = '#e8c9a8';
    ctx.fillRect(x + 4, y + 12, w - 8, 4);
  };
  const jar = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    roundRect(ctx, x, y - h, w, h, 10);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = [col, '#ffffff', '#fff3a8', '#b8dcff'][i % 4];
      ctx.beginPath();
      ctx.arc(x + 8 + rnd() * (w - 16), y - 8 - rnd() * (h * 0.55), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = col;
    roundRect(ctx, x + 4, y - h - 8, w - 8, 10, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(x + 6, y - h + 6, 4, h - 16);
  };
  shelf(0, 120, 140);
  jar(64, 120, 38, 46, '#ff9cc8');
  jar(104, 120, 30, 36, '#b5f0e0');
  shelf(BG_W - 140, 120, 140);
  jar(BG_W - 130, 120, 36, 44, '#c9b6ff');
  jar(BG_W - 88, 120, 30, 32, '#fff3a8');
  // 右棚：ユニコーンのぬいぐるみ（シルエット）
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(BG_W - 32, 104, 18, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(BG_W - 22, 86, 10, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3a8';
  ctx.beginPath();
  ctx.moveTo(BG_W - 22, 66);
  ctx.lineTo(BG_W - 18, 80);
  ctx.lineTo(BG_W - 26, 80);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffb7d5';
  ctx.beginPath();
  ctx.ellipse(BG_W - 34, 86, 6, 10, 0.4, 0, Math.PI * 2);
  ctx.fill();
  shelf(0, 210, 120);
  jar(20, 210, 34, 40, '#fff3a8');
  shelf(BG_W - 120, 210, 120);
  jar(BG_W - 60, 210, 36, 42, '#ff9cc8');
  // 下の腰壁
  ctx.fillStyle = '#d9ccff';
  ctx.fillRect(0, BG_H * 0.55, BG_W, BG_H * 0.45);
  ctx.fillStyle = '#fff6e9';
  ctx.fillRect(0, BG_H * 0.55 - 6, BG_W, 10);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#ffffff';
  for (let x = 20; x < BG_W; x += 72) {
    heartPath(ctx, x + 16, BG_H * 0.62, 10);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 月の満ち欠け（rebirths → 照らされている割合） */
const MOON_PHASES = [0.16, 0.32, 0.5, 0.68, 0.85, 1.0];

function drawMoon(ctx: CanvasRenderingContext2D, size: number, lit: number): void {
  const r = size * 0.44;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  const [mc, m] = makeCanvas(size, size);
  const g = m.createRadialGradient(c - r * 0.3, c - r * 0.3, r * 0.1, c, c, r);
  g.addColorStop(0, '#fffdf0');
  g.addColorStop(1, '#ffe9a8');
  m.fillStyle = g;
  m.beginPath();
  m.arc(c, c, r, 0, Math.PI * 2);
  m.fill();
  // クレーター
  m.fillStyle = 'rgba(240,200,140,0.35)';
  [[-0.3, -0.2, 0.16], [0.25, 0.15, 0.2], [-0.05, 0.42, 0.11], [0.38, -0.35, 0.09]].forEach(([x, y, rr]) => {
    m.beginPath();
    m.arc(c + x * r, c + y * r, rr * r, 0, Math.PI * 2);
    m.fill();
  });
  // 欠けたかけら（満ちない月の秘密）
  m.globalCompositeOperation = 'destination-out';
  m.beginPath();
  const ca = -0.75;
  const cx = c + Math.cos(ca) * r;
  const cy = c + Math.sin(ca) * r;
  m.moveTo(cx - r * 0.16, cy - r * 0.02);
  m.lineTo(cx - r * 0.02, cy + r * 0.13);
  m.lineTo(cx + r * 0.05, cy + r * 0.02);
  m.lineTo(cx + r * 0.2, cy + r * 0.12);
  m.lineTo(cx + r * 0.2, cy - r * 0.25);
  m.closePath();
  m.fill();
  m.globalCompositeOperation = 'source-over';

  // 照らされている部分のマスク（右側から満ちる）
  const [kc, k] = makeCanvas(size, size);
  k.fillStyle = '#fff';
  if (lit >= 0.999) {
    k.beginPath();
    k.arc(c, c, r, 0, Math.PI * 2);
    k.fill();
  } else {
    k.beginPath();
    k.arc(c, c, r, -Math.PI / 2, Math.PI / 2);
    k.closePath();
    k.fill();
    const rx = Math.abs(1 - 2 * lit) * r;
    k.beginPath();
    k.ellipse(c, c, Math.max(0.01, rx), r, 0, 0, Math.PI * 2);
    if (lit < 0.5) {
      k.globalCompositeOperation = 'destination-out';
      k.fill();
    } else {
      k.fill();
    }
    k.globalCompositeOperation = 'source-over';
  }
  // 影側（地球照）
  ctx.globalAlpha = 0.16;
  ctx.drawImage(mc, 0, 0);
  ctx.globalAlpha = 1;
  // 照らされている側
  const [lc, l] = makeCanvas(size, size);
  l.drawImage(mc, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  l.drawImage(kc, 0, 0);
  ctx.drawImage(lc, 0, 0);
}

function drawPhoto(ctx: CanvasRenderingContext2D, w: number, h: number, fog: number): void {
  // 夕暮れの病室の窓辺（やさしい色で、ぼんやり）
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffd9b8');
  g.addColorStop(1, '#ffc4de');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#cfe6ff';
  ctx.fillRect(w * 0.12, h * 0.1, w * 0.5, h * 0.42);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.12, h * 0.1, w * 0.5, h * 0.42);
  ctx.fillStyle = '#fff8d6';
  ctx.beginPath();
  ctx.arc(w * 0.47, h * 0.24, w * 0.06, 0, Math.PI * 2);
  ctx.fill();
  // ふたりのシルエット
  ctx.fillStyle = '#8d7ab8';
  ctx.beginPath();
  ctx.ellipse(w * 0.36, h * 0.6, w * 0.08, h * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  roundRect(ctx, w * 0.27, h * 0.68, w * 0.18, h * 0.32, 12);
  ctx.fill();
  // ツインテール
  ctx.beginPath();
  ctx.ellipse(w * 0.26, h * 0.64, w * 0.035, h * 0.08, 0.3, 0, Math.PI * 2);
  ctx.ellipse(w * 0.46, h * 0.64, w * 0.035, h * 0.08, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a28fc9';
  ctx.beginPath();
  ctx.ellipse(w * 0.66, h * 0.5, w * 0.09, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  roundRect(ctx, w * 0.55, h * 0.6, w * 0.22, h * 0.4, 14);
  ctx.fill();
  // 白いリボン
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(w * 0.43, h * 0.8, w * 0.06, h * 0.025);
  // もや
  ctx.fillStyle = `rgba(255,246,251,${fog})`;
  ctx.fillRect(0, 0, w, h);
}

function photoFrameTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 160);
  ctx.clearRect(0, 0, 128, 160);
  ctx.fillStyle = '#fff6e9';
  roundRect(ctx, 4, 4, 120, 152, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd36b';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffb7d5';
  heartPath(ctx, 64, 12, 9);
  ctx.fill();
  ctx.clearRect(18, 22, 92, 118);
  return canvasTexture(c);
}

export class Backdrop {
  readonly group = new THREE.Group();
  private plane: THREE.Mesh;
  private planeMat: THREE.MeshBasicMaterial;
  private moon: THREE.Mesh;
  private moonGlow: THREE.Sprite;
  private moonCanvas: HTMLCanvasElement;
  private moonTex: THREE.CanvasTexture;
  private photo: THREE.Mesh;
  private photoCanvas: HTMLCanvasElement;
  private photoTex: THREE.Texture;
  private frame: THREE.Mesh;
  private customPhoto = false;
  private moonStage = -1;
  private planeW = 1;
  private planeH = 1;
  private baseColor = new THREE.Color('#ffffff');

  constructor() {
    const [bc, bctx] = makeCanvas(BG_W, BG_H);
    drawBackdrop(bctx);
    this.planeMat = new THREE.MeshBasicMaterial({ map: canvasTexture(bc), depthWrite: false, fog: false });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planeMat);
    this.plane.renderOrder = -10;
    this.group.add(this.plane);

    const [mc] = makeCanvas(256, 256);
    this.moonCanvas = mc;
    this.moonTex = canvasTexture(mc);
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.moonTex, transparent: true, depthWrite: false, fog: false }),
    );
    this.moon.renderOrder = -8;
    const glowC = makeCanvas(128, 128);
    const gg = glowC[1].createRadialGradient(64, 64, 0, 64, 64, 64);
    gg.addColorStop(0, 'rgba(255,246,200,0.75)');
    gg.addColorStop(0.4, 'rgba(255,220,240,0.25)');
    gg.addColorStop(1, 'rgba(255,220,240,0)');
    glowC[1].fillStyle = gg;
    glowC[1].fillRect(0, 0, 128, 128);
    this.moonGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: canvasTexture(glowC[0]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    this.moonGlow.renderOrder = -9;
    this.group.add(this.moonGlow, this.moon);

    const [pc] = makeCanvas(128, 160);
    this.photoCanvas = pc;
    this.photoTex = canvasTexture(pc);
    this.photo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.photoTex, depthWrite: false, fog: false }),
    );
    this.photo.renderOrder = -8;
    this.frame = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: photoFrameTexture(), transparent: true, depthWrite: false, fog: false }),
    );
    this.frame.renderOrder = -7;
    this.group.add(this.photo, this.frame);
  }

  /** カメラの前方（遠方）に画面全体を覆うように配置。子要素は画面比率座標で置く */
  place(camera: THREE.PerspectiveCamera, distance = 40): void {
    const h = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const w = h * camera.aspect;
    this.planeW = w * 1.02;
    this.planeH = h * 1.02;
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.group.translateZ(-distance);
    this.plane.scale.set(this.planeW, Math.max(this.planeH, (this.planeW * BG_H) / BG_W), 1);
    // 背景テクスチャは縦横比を保って上端揃え
    const texH = (this.planeW * BG_H) / BG_W;
    this.plane.position.y = this.planeH / 2 - texH / 2;
    this.plane.scale.y = texH;
    const at = (sx: number, sy: number, o: THREE.Object3D, size: number, aspect = 1, z = 0) => {
      // sx, sy は背景キャンバス上の割合（0..1）
      o.position.set((sx - 0.5) * this.planeW, this.planeH / 2 - sy * texH, z);
      o.scale.set(size * this.planeW, size * this.planeW * aspect, 1);
    };
    at(0.63, 0.065, this.moon, 0.16, 1, 0.02);
    at(0.63, 0.065, this.moonGlow, 0.42, 1, 0.01);
    at(0.115, 0.087, this.photo, 0.105, 1.29, 0.02);
    at(0.115, 0.087, this.frame, 0.14, 1.25, 0.03);
    this.photo.scale.set(0.0975 * this.planeW, 0.0975 * this.planeW * 1.28, 1);
  }

  setMoonPhase(rebirths: number): void {
    const stage = Math.max(0, Math.min(MOON_PHASES.length - 1, Math.floor(rebirths)));
    if (stage === this.moonStage) return;
    this.moonStage = stage;
    drawMoon(this.moonCanvas.getContext('2d')!, 256, MOON_PHASES[stage]);
    this.moonTex.needsUpdate = true;
    if (!this.customPhoto) {
      drawPhoto(this.photoCanvas.getContext('2d')!, 128, 160, Math.max(0.12, 0.72 - stage * 0.13));
      this.photoTex.needsUpdate = true;
    }
  }

  /** 写真立ての中身を差し替える（画像URL or テクスチャ） */
  setPhoto(src: string | THREE.Texture): void {
    const apply = (t: THREE.Texture) => {
      t.colorSpace = THREE.SRGBColorSpace;
      (this.photo.material as THREE.MeshBasicMaterial).map = t;
      (this.photo.material as THREE.MeshBasicMaterial).needsUpdate = true;
      this.customPhoto = true;
    };
    if (typeof src === 'string') new THREE.TextureLoader().load(src, apply);
    else apply(src);
  }

  update(time: number, fever: number): void {
    const pulse = 1 + 0.04 * Math.sin(time * 1.3);
    this.moonGlow.material.opacity = 0.7 + 0.3 * Math.sin(time * 0.9) + fever * 0.3;
    this.moonGlow.scale.setScalar(this.moonGlow.scale.x === 0 ? 1 : this.planeW * 0.42 * pulse);
    if (fever > 0.01) {
      this.baseColor.setHSL((time * 0.15) % 1, 0.6, 0.85);
      this.planeMat.color.setRGB(1, 1, 1).lerp(this.baseColor, fever * 0.6);
    } else {
      this.planeMat.color.setRGB(1, 1, 1);
    }
  }
}
