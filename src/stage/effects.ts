import * as THREE from 'three';
import { sparkleTexture, starSpriteTexture } from './draw';
import { FRONT_Z, HALF_W, WALL_Z } from './constants';

/**
 * 加算合成の Points によるキラキラ演出。
 * 色を黒へ近づけることでフェードアウト（加算なので黒＝透明）。
 */
export class Sparkles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private base: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private cursor = 0;
  private alive = 0;

  constructor(private capacity = 260, size = 0.32) {
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.base = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.PointsMaterial({
      size,
      map: sparkleTexture(64),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  emit(x: number, y: number, z: number, color: number, count = 6, spread = 0.35, speed = 1.2): void {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const i3 = i * 3;
      this.pos[i3] = x + (Math.random() - 0.5) * spread;
      this.pos[i3 + 1] = y + Math.random() * spread * 0.5;
      this.pos[i3 + 2] = z + (Math.random() - 0.5) * spread;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.vel[i3] = Math.cos(a) * s * 0.6;
      this.vel[i3 + 1] = s * (0.6 + Math.random());
      this.vel[i3 + 2] = Math.sin(a) * s * 0.6;
      this.base[i3] = c.r;
      this.base[i3 + 1] = c.g;
      this.base[i3 + 2] = c.b;
      this.maxLife[i] = 0.35 + Math.random() * 0.45;
      this.life[i] = this.maxLife[i];
    }
    this.alive = this.capacity;
    this.points.visible = true;
  }

  update(dt: number): void {
    if (this.alive === 0) {
      // 何も光っていないときは描画しない（ドローコール節約）
      this.points.visible = false;
      return;
    }
    let any = 0;
    for (let i = 0; i < this.capacity; i++) {
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        if (this.col[i3] !== 0 || this.col[i3 + 1] !== 0 || this.col[i3 + 2] !== 0) {
          this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        }
        continue;
      }
      any++;
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      // 点滅しながら消える
      const tw = t * (0.75 + 0.25 * Math.sin(this.life[i] * 40));
      this.vel[i3 + 1] -= dt * 2.2;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.col[i3] = this.base[i3] * tw;
      this.col[i3 + 1] = this.base[i3 + 1] * tw;
      this.col[i3 + 2] = this.base[i3 + 2] * tw;
    }
    this.alive = any;
    const geo = this.points.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}

/**
 * フィーバー中に盤面へ降る星。intensity 0..1 でフェード。
 */
export class FeverStars {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private hue: Float32Array;
  private speed: Float32Array;
  private phase: Float32Array;
  intensity = 0;
  target = 0;
  private activeCount: number;

  constructor(private capacity = 140) {
    this.activeCount = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.hue = new Float32Array(capacity);
    this.speed = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) this.respawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.PointsMaterial({
      size: 0.42,
      map: starSpriteTexture(64),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, m);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 11;
  }

  setDensity(fraction: number): void {
    this.activeCount = Math.max(10, Math.floor(this.capacity * fraction));
    this.points.geometry.setDrawRange(0, this.activeCount);
  }

  private respawn(i: number, anywhere = false): void {
    const i3 = i * 3;
    this.pos[i3] = (Math.random() * 2 - 1) * (HALF_W + 0.6);
    this.pos[i3 + 1] = anywhere ? Math.random() * 5 : 4.5 + Math.random() * 1.5;
    this.pos[i3 + 2] = WALL_Z + Math.random() * (FRONT_Z - WALL_Z + 0.5);
    this.hue[i] = Math.random();
    this.speed[i] = 0.8 + Math.random() * 1.4;
    this.phase[i] = Math.random() * 10;
  }

  update(dt: number, time: number): void {
    const k = Math.min(1, dt * 2.5);
    this.intensity += (this.target - this.intensity) * k;
    if (this.intensity < 0.01 && this.target === 0) {
      this.points.visible = false;
      return;
    }
    this.points.visible = true;
    const c = new THREE.Color();
    for (let i = 0; i < this.activeCount; i++) {
      const i3 = i * 3;
      this.pos[i3 + 1] -= this.speed[i] * dt;
      this.pos[i3] += Math.sin(time * 1.3 + this.phase[i]) * dt * 0.3;
      if (this.pos[i3 + 1] < -0.2) this.respawn(i);
      const tw = 0.55 + 0.45 * Math.sin(time * 6 + this.phase[i] * 3);
      c.setHSL((this.hue[i] + time * 0.08) % 1, 0.9, 0.72);
      const a = tw * this.intensity;
      this.col[i3] = c.r * a;
      this.col[i3 + 1] = c.g * a;
      this.col[i3 + 2] = c.b * a;
    }
    const geo = this.points.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
