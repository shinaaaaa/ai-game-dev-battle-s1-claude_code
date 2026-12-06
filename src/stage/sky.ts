import * as THREE from 'three';
import { fxUniforms } from './materials';

/**
 * 背景板のシェーダー：夜空（グラデーション・オーロラ・瞬く星・流れ星・月のにじみ）を描き、
 * その上にお店のキャンバス（透明部分が空）を重ねる。1枚の板＝1ドローコール。
 *
 * 座標：vUv は画面全体（0..1, 上が1）。キャンバスは上端 uTexTop（板の上からの割合）から
 * 高さ uTexH（板の高さに対する割合）で貼られる。
 */
export function createSkyMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map },
      uTime: fxUniforms.uTime,
      uFever: fxUniforms.uFever,
      uTexTop: { value: 0 },
      uTexH: { value: 1 },
      uAspect: { value: 0.5 },
      uMoon: { value: new THREE.Vector3(0.7, 0.9, 0.08) },
      uQuality: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float uTime;
      uniform float uFever;
      uniform float uTexTop;
      uniform float uTexH;
      uniform float uAspect;
      uniform vec3 uMoon;
      uniform float uQuality;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      vec3 rainbow(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }

      void main() {
        // キャンバス上の縦位置（0=キャンバス上端, 1=下端）
        float tv = ((1.0 - vUv.y) - uTexTop) / uTexH;
        vec4 tex = vec4(0.0);
        if (tv >= 0.0) tex = texture2D(map, vec2(vUv.x, 1.0 - clamp(tv, 0.0, 1.0)));
        if (tex.a > 0.995) { gl_FragColor = tex;
          #include <colorspace_fragment>
          return; }

        float t = uTime;
        // 空のグラデーション（地平線＝キャンバスの棚の少し上）
        float g = clamp((tv + 0.16) / 0.38, 0.0, 1.0);
        vec3 top = vec3(0.035, 0.03, 0.12);
        vec3 mid = vec3(0.11, 0.075, 0.30);
        vec3 hor = vec3(0.36, 0.20, 0.52);
        vec3 col = mix(top, mid, smoothstep(0.0, 0.55, g));
        col = mix(col, hor, smoothstep(0.55, 1.0, g));

        // オーロラ（カーテン状の帯）
        float sp = 0.03 + uFever * 0.18;
        float n = noise(vec2(vUv.x * 3.0 + t * sp, t * 0.05));
        float n2 = noise(vec2(vUv.x * 7.0 - t * sp * 1.7, 3.0 + t * 0.07));
        float center = 0.42 + 0.12 * sin(vUv.x * 3.2 + t * (0.15 + uFever * 0.8) + n * 2.5);
        float d = g - center;
        float band = exp(-d * d * 28.0) * (0.55 + 0.45 * n2);
        float rays = 0.65 + 0.35 * sin(vUv.x * 70.0 + n * 9.0 + t * 0.6);
        float upper = smoothstep(-0.25, 0.08, d) * (1.0 - smoothstep(0.0, 0.35, -d));
        vec3 aur = mix(vec3(0.62, 0.97, 0.86), vec3(0.72, 0.86, 1.0), smoothstep(0.2, 0.8, vUv.x + n * 0.3));
        aur = mix(aur, vec3(0.85, 0.70, 1.0), smoothstep(-0.02, -0.2, d));
        aur = mix(aur, vec3(1.0, 0.72, 0.86), smoothstep(0.55, 0.95, n2) * 0.6);
        aur = mix(aur, rainbow(vUv.x * 0.8 - t * 0.3 + g), uFever * 0.75);
        col += aur * band * rays * (0.42 + uFever * 0.5) * (0.6 + 0.4 * upper);

        // 星（瞬く）
        vec2 sc = vec2(vUv.x * uAspect, vUv.y) * 70.0;
        vec2 ci = floor(sc);
        float h = hash(ci);
        if (h > 0.82) {
          vec2 o = vec2(hash(ci + 1.7), hash(ci + 9.2)) * 0.7 + 0.15;
          float dd = length(fract(sc) - o);
          float tw = 0.55 + 0.45 * sin(t * (1.0 + h * 3.0) + h * 40.0);
          float s = smoothstep(0.16, 0.0, dd) * tw;
          // 大きめの星は十字に光る
          if (h > 0.975) {
            vec2 q = abs(fract(sc) - o);
            s += (smoothstep(0.04, 0.0, q.x) * smoothstep(0.5, 0.0, q.y) + smoothstep(0.04, 0.0, q.y) * smoothstep(0.5, 0.0, q.x)) * tw;
          }
          vec3 sc3 = mix(vec3(1.0), rainbow(h * 5.0), 0.25);
          col += sc3 * s * (1.0 - g * 0.7);
        }

        // 流れ星（数秒おき）
        if (uQuality > 0.5) {
          float period = 6.5 - uFever * 4.0;
          float k = floor(t / period);
          float ph = fract(t / period);
          if (ph < 0.22) {
            float r1 = hash(vec2(k, 1.3));
            vec2 start = vec2(0.15 + r1 * 0.6, 0.98 - hash(vec2(k, 4.1)) * 0.08);
            vec2 dir = normalize(vec2(-0.75 + r1 * 0.3 + (r1 > 0.5 ? 1.2 : 0.0), -0.45));
            vec2 head = start + dir * ph * 2.2;
            vec2 p = vec2(vUv.x * uAspect, vUv.y) - vec2(head.x * uAspect, head.y);
            vec2 dA = vec2(dir.x * uAspect, dir.y);
            float along = dot(p, -normalize(dA));
            float across = length(p + normalize(dA) * along);
            float tail = smoothstep(0.25, 0.0, along) * step(0.0, along) * smoothstep(0.004, 0.0, across);
            float fade = sin(ph / 0.22 * 3.14159);
            col += vec3(1.0, 0.95, 0.85) * tail * fade * 1.2;
            col += vec3(1.0, 0.9, 1.0) * smoothstep(0.012, 0.0, length(p)) * fade;
          }
        }

        // 月のにじみ（ぼんやりした光の輪）
        vec2 mp = vec2((vUv.x - uMoon.x) * uAspect, vUv.y - uMoon.y);
        float md = length(mp);
        col += vec3(1.0, 0.93, 0.78) * smoothstep(uMoon.z * 3.2, 0.0, md) * (0.28 + 0.06 * sin(t * 0.9)) ;
        col += vec3(0.85, 0.75, 1.0) * smoothstep(uMoon.z * 6.0, uMoon.z * 1.5, md) * 0.08;

        col = mix(col, tex.rgb, tex.a);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}
