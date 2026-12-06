#!/usr/bin/env node
// ミルティ・ルミエール 立ち絵（SVG）ジェネレーター
// 使い方: node tools/svg/build_milty.mjs
// 共通の体・衣装・髪パーツ + 表情（目/眉/口/頬/漫符）+ ポーズ（腕/手）を組み合わせて
// public/assets/chara/milty_<expression>.svg を 9 種出力する。完全オリジナル図形のみで構成。
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, 'public/assets/chara');

// ---------- palette ----------
const C = {
  line: '#6b4a99', // 主線（濃いラベンダー）
  lineSoft: '#9a7cc4',
  skin: '#fff3ec',
  skinShade: '#ffd9d6',
  hairLine: '#7350a8',
  lash: '#4a2c72',
  white: '#ffffff',
  pink: '#ffc2dc',
  pinkDeep: '#ff8fbf',
  lav: '#d8c4ff',
  lavDeep: '#b497f0',
  mint: '#b8f2e0',
  mintDeep: '#7fdcc0',
  lemon: '#fff1a8',
  gold: '#ffd76a',
  cream: '#fffafd',
  blush: '#ff9ec4',
  mouth: '#e65a86',
};

const r1 = (n) => Math.round(n * 10) / 10;

// ---------- reusable small shapes ----------
function starPath(cx, cy, R, r = R * 0.48, n = 5, rot = -90) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    d += (i === 0 ? 'M' : 'L') + r1(cx + rad * Math.cos(a)) + ',' + r1(cy + rad * Math.sin(a));
  }
  return d + 'Z';
}
// 角の丸い星（ぷっくり）
function puffyStar(cx, cy, R, fill, stroke = C.line, sw = 2.5) {
  return `<path d="${starPath(cx, cy, R, R * 0.52)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>` +
    `<path d="${starPath(cx - R * 0.12, cy - R * 0.14, R * 0.38, R * 0.2)}" fill="#fff" opacity=".75"/>`;
}
function sparkle(cx, cy, s, fill = '#fff', op = 1) {
  const k = s * 0.22;
  return `<path d="M${r1(cx)},${r1(cy - s)}Q${r1(cx + k)},${r1(cy - k)} ${r1(cx + s)},${r1(cy)}Q${r1(cx + k)},${r1(cy + k)} ${r1(cx)},${r1(cy + s)}Q${r1(cx - k)},${r1(cy + k)} ${r1(cx - s)},${r1(cy)}Q${r1(cx - k)},${r1(cy - k)} ${r1(cx)},${r1(cy - s)}Z" fill="${fill}" opacity="${op}"/>`;
}
function heart(cx, cy, s, fill = C.pinkDeep, stroke = C.line, sw = 2) {
  const d = `M${cx},${r1(cy + s * 0.9)}C${r1(cx - s * 1.4)},${r1(cy)} ${r1(cx - s * 0.9)},${r1(cy - s * 1.1)} ${cx},${r1(cy - s * 0.35)}C${r1(cx + s * 0.9)},${r1(cy - s * 1.1)} ${r1(cx + s * 1.4)},${r1(cy)} ${cx},${r1(cy + s * 0.9)}Z`;
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>` +
    `<ellipse cx="${r1(cx - s * 0.45)}" cy="${r1(cy - s * 0.3)}" rx="${r1(s * 0.22)}" ry="${r1(s * 0.15)}" fill="#fff" opacity=".8" transform="rotate(-30 ${r1(cx - s * 0.45)} ${r1(cy - s * 0.3)})"/>`;
}

// ---------- defs ----------
const DEFS = `
<defs>
  <linearGradient id="hair" x1="0" y1="60" x2="0" y2="660" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#c9b6ff"/><stop offset=".32" stop-color="#d0c0ff"/>
    <stop offset=".62" stop-color="#b9e9f0"/><stop offset="1" stop-color="#a6f1d6"/>
  </linearGradient>
  <linearGradient id="hairShade" x1="0" y1="60" x2="0" y2="660" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#a98ae6"/><stop offset=".6" stop-color="#93c8e0"/><stop offset="1" stop-color="#7fd6bd"/>
  </linearGradient>
  <linearGradient id="horn" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ffe3f4"/>
    <stop offset=".6" stop-color="#e2f8ff"/><stop offset=".8" stop-color="#efe2ff"/><stop offset="1" stop-color="#fff6d8"/>
  </linearGradient>
  <linearGradient id="iris" x1="0" y1="-26" x2="0" y2="26" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#b8508f"/><stop offset=".42" stop-color="#ff9ec8"/><stop offset=".72" stop-color="#d9c8f4"/><stop offset="1" stop-color="#9ed8ff"/>
  </linearGradient>
  <linearGradient id="irisFever" x1="0" y1="-26" x2="0" y2="26" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8a3aa8"/><stop offset=".5" stop-color="#ff6fb8"/><stop offset="1" stop-color="#ffd36e"/>
  </linearGradient>
  <linearGradient id="skinG" x1="0" y1="90" x2="0" y2="290" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffe9e4"/><stop offset=".35" stop-color="${C.skin}"/><stop offset="1" stop-color="#fff6f1"/>
  </linearGradient>
  <linearGradient id="bodice" x1="0" y1="300" x2="0" y2="480" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffd3e6"/><stop offset="1" stop-color="#ffb0d2"/>
  </linearGradient>
  <linearGradient id="skirt" x1="0" y1="460" x2="0" y2="820" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffcfe4"/><stop offset=".65" stop-color="#ffd3e6"/><stop offset="1" stop-color="#ffbcdb"/>
  </linearGradient>
  <linearGradient id="apron" x1="0" y1="460" x2="0" y2="800" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#fff0f8"/>
  </linearGradient>
  <linearGradient id="sleeve" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffd8ea"/><stop offset="1" stop-color="#ffa9cf"/>
  </linearGradient>
  <linearGradient id="lemonG" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fffbd6"/><stop offset=".55" stop-color="#fff07e"/><stop offset="1" stop-color="#ffd95a"/>
  </linearGradient>
  <linearGradient id="rainbowTip" x1="0" y1="430" x2="0" y2="660" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffb8d9" stop-opacity="0"/><stop offset=".3" stop-color="#ffb8d9" stop-opacity=".75"/>
    <stop offset=".5" stop-color="#fff1a6" stop-opacity=".85"/><stop offset=".72" stop-color="#bff3e2" stop-opacity=".85"/><stop offset="1" stop-color="#bfe3ff" stop-opacity=".9"/>
  </linearGradient>
  <linearGradient id="goldG" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff6c2"/><stop offset=".5" stop-color="#ffd86e"/><stop offset="1" stop-color="#ffb84d"/>
  </linearGradient>
  <linearGradient id="sock" x1="0" y1="840" x2="0" y2="900" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#efe6ff"/>
  </linearGradient>
  <radialGradient id="blushG">
    <stop offset="0" stop-color="${C.blush}" stop-opacity=".75"/><stop offset="1" stop-color="${C.blush}" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="auraG">
    <stop offset="0" stop-color="#fff6c8" stop-opacity=".0"/><stop offset=".6" stop-color="#ffd9f0" stop-opacity=".0"/>
    <stop offset=".85" stop-color="#ffd1ef" stop-opacity=".55"/><stop offset="1" stop-color="#ffe8f7" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="eyeClip"><path d="M-25,-13C-15,-31 17,-31 27,-17C31,0 23,27 0,29C-21,29 -29,6 -25,-13Z"/></clipPath>
  <clipPath id="faceClip"><path d="M204,150C203,212 224,252 262,273Q300,293 338,273C376,252 397,212 396,150Z"/></clipPath>
  <filter id="rim" x="-8%" y="-6%" width="116%" height="112%" color-interpolation-filters="sRGB">
    <feMorphology in="SourceAlpha" operator="dilate" radius="4" result="d"/>
    <feFlood flood-color="#ffffff"/><feComposite in2="d" operator="in" result="w"/>
    <feGaussianBlur in="d" stdDeviation="7" result="b"/>
    <feFlood flood-color="#7a4fb8" flood-opacity=".35"/><feComposite in2="b" operator="in" result="s0"/>
    <feOffset in="s0" dy="5" result="s"/>
    <feMerge><feMergeNode in="s"/><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>`;

// ---------- HAIR ----------
const SW = 3; // main stroke width
const TAIL_BODY = `M192,112C112,104 54,210 64,330C74,430 132,468 118,556C110,604 82,626 62,612C50,602 54,586 68,584C50,570 30,594 40,616C54,654 124,660 152,610C176,564 160,520 158,470C154,420 150,380 160,330C172,262 222,206 212,134Z`;
function twinTail() {
  // 視点左のツインテール（右は鏡像）
  const body = TAIL_BODY;
  const back = `M178,140C124,170 96,260 104,350C112,440 168,486 150,566C144,600 126,622 108,632C150,640 176,606 180,566C186,500 166,440 170,360C174,280 206,220 200,150Z`;
  const shade = `M176,150C128,190 104,262 112,340C120,420 156,466 144,548C138,590 118,612 98,618C140,620 156,586 160,560C172,488 150,420 158,340C164,270 196,214 200,160Z`;
  return `<path d="${back}" fill="url(#hairShade)" stroke="${C.hairLine}" stroke-width="${SW}" stroke-linejoin="round" transform="translate(18 26)"/>
<path d="${body}" fill="url(#hair)" stroke="${C.hairLine}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="${shade}" fill="url(#hairShade)" opacity=".45"/>
<path d="M150,160C108,220 92,300 100,370M128,190C100,250 96,330 112,420C122,470 134,500 120,548M170,200C140,260 132,330 140,400" fill="none" stroke="${C.hairLine}" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
<path d="M120,200C100,240 92,280 92,320" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".55"/>
<path d="M136,486C144,510 142,536 134,560" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>`;
}
const HAIR_BACK = `
<path d="M188,210C176,104 236,52 300,52C364,52 424,104 412,210L406,300Q300,316 194,300Z" fill="url(#hair)" stroke="${C.hairLine}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="M210,250L214,298Q300,312 386,298L390,250Z" fill="url(#hairShade)" opacity=".5"/>`;

const hairTails = (rainbow) => { const t = twinTail() + (rainbow ? `<path d="${TAIL_BODY}" fill="url(#rainbowTip)"/>` : ''); return `<g>${t}</g><g transform="translate(600 0) scale(-1 1)">${t}</g>`; };

// 前髪＋サイドの触覚
function sideLock() {
  return `<path d="M214,126C192,168 186,246 198,300C204,326 200,342 190,354C214,346 230,316 230,272C230,224 226,170 228,132Z" fill="url(#hair)" stroke="${C.hairLine}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="M214,180C206,220 206,262 212,300" fill="none" stroke="${C.hairLine}" stroke-width="1.5" opacity=".5" stroke-linecap="round"/>
<path d="M219,150C213,175 211,200 212,222" fill="none" stroke="#fff" stroke-width="4" opacity=".55" stroke-linecap="round"/>`;
}
const BANGS = `
${sideLock()}<g transform="translate(600 0) scale(-1 1)">${sideLock()}</g>
<path d="M190,176C182,96 236,60 300,60C364,60 418,96 410,176C410,201.3 404,208 400,222C397,206 384,191.0 384,160C384,186.4 370,194 366,208C363,192 348,179.0 348,150C348,176.4 334,184 330,198C327,182 314,176.0 314,154C314,173.8 292,176 296,190C299,174 282,170.0 282,150C282,178.6 258,188 262,202C265,186 246,179.0 246,156C246,186.8 226,198 230,212C233,196 214,186.0 214,160C214,196.3 196,212 200,226C203,210 190,201.0 190,176Z"
 fill="url(#hair)" stroke="${C.hairLine}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="M226,104C248,90 276,84 300,84C324,84 352,90 374,104" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".5"/>
<path d="M238,118Q244,112 252,112M282,108Q290,104 298,106M326,108Q334,108 342,114" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
<path d="M266,148Q262,128 270,110M332,148Q338,128 330,110M300,150Q300,126 300,104M234,152Q236,132 246,116M366,152Q364,132 354,116" fill="none" stroke="${C.hairLine}" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>`;

// 一角のカチューシャ
const HEADBAND = `
<path d="M196,132C206,92 250,70 300,70C350,70 394,92 404,132" fill="none" stroke="${C.line}" stroke-width="15" stroke-linecap="round"/>
<path d="M196,132C206,92 250,70 300,70C350,70 394,92 404,132" fill="none" stroke="#fdf7ff" stroke-width="10" stroke-linecap="round"/>
<path d="M214,108C232,88 262,78 290,76" fill="none" stroke="#ffd6ee" stroke-width="3" stroke-linecap="round"/>
<g>
 <path d="M282,80C286,52 294,26 300,8C306,26 314,52 318,80Q300,88 282,80Z" fill="url(#horn)" stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round"/>
 <path d="M284,72Q300,64 316,70M288,56Q300,50 312,54M292,40Q300,36 308,38M295,26Q300,23 305,25" fill="none" stroke="${C.lineSoft}" stroke-width="1.8" stroke-linecap="round"/>
 <path d="M293,66L297,28" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>
 <path d="M300,80C290,66 270,68 272,80C272,92 290,90 300,80ZM300,80C310,66 330,68 328,80C328,92 310,90 300,80Z" fill="#ffc8e2" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
 <path d="M278,76Q282,72 288,74M312,74Q318,72 322,76" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
 <circle cx="300" cy="80" r="4.5" fill="#ffb3d4" stroke="${C.line}" stroke-width="1.8"/>
</g>`;

// ツインテールの星の髪飾り
function hairStar(x, y, rot) {
  return `<g transform="rotate(${rot} ${x} ${y})">
<path d="M${x - 6},${y + 8}Q${x - 26},${y + 34} ${x - 18},${y + 50}Q${x - 6},${y + 34} ${x},${y + 12}Z" fill="#c8f4e6" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
<path d="M${x + 6},${y + 8}Q${x + 22},${y + 36} ${x + 12},${y + 54}Q${x + 2},${y + 34} ${x},${y + 12}Z" fill="#ffc6e0" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
${puffyStar(x, y, 24, 'url(#lemonG)', C.line, 2.6)}
${sparkle(x + 20, y - 18, 5)}</g>`;
}
const HAIR_ORNAMENTS = hairStar(190, 120, -14) + hairStar(410, 120, 14);

// ---------- BODY ----------
const LEGS = `
<path d="M252,820L248,900L290,900L292,820Z" fill="url(#skinG)" stroke="${C.line}" stroke-width="${SW}"/>
<path d="M308,820L310,900L352,900L348,820Z" fill="url(#skinG)" stroke="${C.line}" stroke-width="${SW}"/>
<path d="M249,872Q270,866 290,872L290,902L248,902Z" fill="url(#sock)" stroke="${C.line}" stroke-width="2.4"/>
<path d="M310,872Q330,866 351,872L352,902L310,902Z" fill="url(#sock)" stroke="${C.line}" stroke-width="2.4"/>
<path d="M249,879Q270,873 290,879M310,879Q330,873 351,879" fill="none" stroke="${C.lavDeep}" stroke-width="3"/>
<path d="M270,870l-8,-6l1,12zM270,870l8,-6l-1,12zM330,870l-8,-6l1,12zM330,870l8,-6l-1,12z" fill="#d6c4ff" stroke="${C.line}" stroke-width="1.5" stroke-linejoin="round"/>`;

function scallops(x0, x1, y, n, r, fill, stroke = C.line) {
  // 下向きのフリル（半円の連続）
  const w = (x1 - x0) / n;
  let d = `M${x0},${y - 4}`;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w;
    d += `Q${r1(a + w / 2)},${r1(y + r * 2)} ${r1(a + w)},${y - 4}`;
  }
  d += 'Z';
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
}

const SKIRT = `
<path d="M150,770Q300,808 450,770L462,816Q300,852 138,816Z" fill="#fff" stroke="${C.line}" stroke-width="2.4"/>
<path d="M140,812Q154,840 170,822Q186,846 204,828Q220,850 240,832Q258,852 278,836Q298,854 318,836Q338,852 358,832Q376,850 396,828Q414,846 430,822Q446,840 460,812" fill="#fff" stroke="${C.line}" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M168,826l0,-8M204,834l0,-8M240,838l0,-8M278,842l0,-8M318,842l0,-8M358,838l0,-8M396,834l0,-8M430,826l0,-8" stroke="${C.lav}" stroke-width="3" stroke-linecap="round"/>
<path d="M240,466C204,560 160,690 136,800Q300,838 464,800C440,690 396,560 360,466Q300,478 240,466Z" fill="url(#skirt)" stroke="${C.line}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="M256,480C236,580 214,690 206,812M344,480C364,580 386,690 394,812M290,482C284,590 278,700 276,820M310,482C316,590 322,700 324,820" fill="none" stroke="#ff9cc8" stroke-width="1.8" opacity=".55" stroke-linecap="round"/>
<path d="M150,790Q300,826 450,790" fill="none" stroke="#fff" stroke-width="5" opacity=".75"/>
<path d="M156,778Q300,812 444,778" fill="none" stroke="${C.pinkDeep}" stroke-width="2.2" opacity=".6" stroke-dasharray="2 9" stroke-linecap="round"/>
${[[160, 786], [186, 793], [414, 793], [440, 786], [176, 756], [424, 756]].map(([x, y], i) => `<path d="${starPath(x, y, i > 3 ? 7 : 6)}" fill="${i % 2 ? '#fff6b0' : '#fff'}" stroke="#ff9cc8" stroke-width="1.4" stroke-linejoin="round"/>`).join('')}${sparkle(196, 640, 7, '#fff', 0.9)}${sparkle(404, 650, 7, '#fff', 0.9)}`;

// エプロン（胸当て＋スカート部）
const APRON = `
<path d="M262,472C246,560 226,680 216,770Q300,792 384,770C374,680 354,560 338,472Z" fill="url(#apron)" stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M216,770Q226,792 240,780Q252,800 266,786Q280,804 294,790Q308,806 320,790Q334,804 346,786Q360,800 372,780Q384,792 384,770Q300,792 216,770Z" fill="#c4f5e4" stroke="${C.line}" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M224,760Q300,780 376,760" fill="none" stroke="${C.mintDeep}" stroke-width="2" stroke-dasharray="6 5" opacity=".8"/>
<path d="M276,490C270,580 262,680 258,770" fill="none" stroke="#e8d8f6" stroke-width="2"/>
<!-- macaron patch -->
<g transform="translate(262 640) rotate(-8)">
 <ellipse cx="0" cy="-7" rx="22" ry="11" fill="#b8f0dc" stroke="${C.line}" stroke-width="2"/>
 <ellipse cx="0" cy="7" rx="22" ry="11" fill="#b8f0dc" stroke="${C.line}" stroke-width="2"/>
 <path d="M-21,0Q-16,5 -10,0Q-5,5 0,0Q5,5 10,0Q16,5 21,0" fill="#fff" stroke="${C.line}" stroke-width="1.8" stroke-linejoin="round"/>
 <ellipse cx="-8" cy="-11" rx="6" ry="2.5" fill="#fff" opacity=".8"/>
 <circle cx="0" cy="0" r="29" fill="none" stroke="${C.pinkDeep}" stroke-width="1.6" stroke-dasharray="3 4"/>
</g>
<!-- strawberry patch -->
<g transform="translate(336 702) rotate(10)">
 <path d="M0,24C-22,14 -24,-6 -18,-12Q0,-20 18,-12C24,-6 22,14 0,24Z" fill="#ff8fb0" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
 <path d="M-14,-12L-8,-22L-3,-14L0,-24L3,-14L8,-22L14,-12Q0,-6 -14,-12Z" fill="#8fe0b8" stroke="${C.line}" stroke-width="1.8" stroke-linejoin="round"/>
 <g fill="#fff6c8"><ellipse cx="-8" cy="-2" rx="1.6" ry="2.4"/><ellipse cx="6" cy="-3" rx="1.6" ry="2.4"/><ellipse cx="-2" cy="7" rx="1.6" ry="2.4"/><ellipse cx="10" cy="8" rx="1.6" ry="2.4"/><ellipse cx="-11" cy="9" rx="1.6" ry="2.4"/></g>
 <ellipse cx="-9" cy="-7" rx="4" ry="2" fill="#fff" opacity=".8"/>
 <circle cx="0" cy="0" r="30" fill="none" stroke="${C.lavDeep}" stroke-width="1.6" stroke-dasharray="3 4"/>
</g>
${sparkle(308, 600, 6, C.gold)}${sparkle(240, 720, 5, '#ffc2dc')}`;

const BODICE = `
<path d="M300,300Q272,300 246,304C214,310 196,330 194,350L214,470Q300,486 386,470L406,350C404,330 386,310 354,304Q328,300 300,300Z" fill="url(#bodice)" stroke="${C.line}" stroke-width="${SW}" stroke-linejoin="round"/>
<path d="M226,370C232,410 236,440 236,468M374,370C368,410 364,440 364,468" fill="none" stroke="#ff9cc8" stroke-width="2" opacity=".7"/>
<!-- 胸当て -->
<path d="M258,372Q300,364 342,372L338,474Q300,480 262,474Z" fill="url(#apron)" stroke="${C.line}" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M258,372Q254,382 260,388Q252,398 260,406Q252,416 260,424Q252,434 260,442Q252,452 260,460Q254,468 262,474" fill="none" stroke="${C.mintDeep}" stroke-width="2" stroke-linejoin="round"/>
<path d="M342,372Q346,382 340,388Q348,398 340,406Q348,416 340,424Q348,434 340,442Q348,452 340,460Q346,468 338,474" fill="none" stroke="${C.mintDeep}" stroke-width="2" stroke-linejoin="round"/>
<path d="M262,372L246,318M338,372L354,318" stroke="${C.line}" stroke-width="9" stroke-linecap="round"/>
<path d="M262,372L246,318M338,372L354,318" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<g transform="translate(300 424)"><path d="M-22,-6Q-22,-18 0,-18Q22,-18 22,-6Z" fill="#ffc8e2" stroke="${C.line}" stroke-width="2"/><path d="M-22,-6L22,-6Q20,0 22,6L-22,6Q-20,0 -22,-6Z" fill="#fff" stroke="${C.line}" stroke-width="1.8" stroke-linejoin="round"/><path d="M-22,6Q-22,18 0,18Q22,18 22,6Z" fill="#ffc8e2" stroke="${C.line}" stroke-width="2"/><path d="M-12,-13Q-4,-16 4,-15" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M-16,10L16,10" stroke="#ff9cc8" stroke-width="1.4" stroke-dasharray="2 3"/></g>
${sparkle(282, 446, 4, C.gold)}${sparkle(320, 396, 4, C.mintDeep)}
<!-- ウエストリボン -->
<path d="M216,458Q300,474 384,458L386,480Q300,496 214,480Z" fill="#c9b0ff" stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M222,466Q300,480 378,466" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/>
<g transform="translate(366 472) scale(1.35)">
 <path d="M0,0C14,-22 40,-18 38,0C40,16 14,20 0,0Z" fill="#c9b0ff" stroke="${C.line}" stroke-width="2.4"/>
 <path d="M0,0L20,40L28,30L36,42L14,0Z" fill="#b497f0" stroke="${C.line}" stroke-width="2.2" stroke-linejoin="round"/>
 <path d="M8,-4C18,-12 30,-10 30,-2" fill="none" stroke="#fff" stroke-width="2.4" opacity=".7" stroke-linecap="round"/>
 <circle r="7" fill="#d9c8ff" stroke="${C.line}" stroke-width="2.2"/>
</g>`;

const NECK = `
<path d="M280,250L280,306Q300,316 320,306L320,250Z" fill="url(#skinG)" stroke="${C.line}" stroke-width="2.6"/>
<path d="M281,262Q300,284 319,262L319,280Q300,294 281,280Z" fill="${C.skinShade}" opacity=".8"/>`;

// 襟＋月のブローチ
const COLLAR = `
<path d="M300,306C276,298 244,298 230,312C230,340 262,356 300,336Z" fill="#e4d6ff" stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M300,306C324,298 356,298 370,312C370,340 338,356 300,336Z" fill="#e4d6ff" stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M238,318C244,336 270,344 292,334M362,318C356,336 330,344 308,334" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
<g transform="translate(300 328)">
 <path d="M0,0C-16,-18 -44,-14 -40,4C-40,20 -14,16 0,0Z" fill="#ffb3d4" stroke="${C.line}" stroke-width="2.4"/>
 <path d="M0,0C16,-18 44,-14 40,4C40,20 14,16 0,0Z" fill="#ffb3d4" stroke="${C.line}" stroke-width="2.4"/>
 <path d="M-4,4L-18,36L-10,32L-6,40L4,6Z M4,4L18,36L10,32L6,40L-4,6Z" fill="#ff9cc6" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
 <path d="M-30,-6C-24,-10 -14,-8 -10,-2M30,-6C24,-10 14,-8 10,-2" fill="none" stroke="#fff" stroke-width="2.4" opacity=".7" stroke-linecap="round"/>
 <circle r="14" fill="url(#goldG)" stroke="${C.line}" stroke-width="2.4"/>
 <path d="M4,-10A11,11 0 1 0 6,9A8,8 0 1 1 4,-10Z" fill="#fffbe0" stroke="#d9a440" stroke-width="1.4"/>
 ${sparkle(5, -1, 4.5, '#fff')}
</g>`;

// ---------- ARMS / HANDS ----------
function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function ang(v) { return (Math.atan2(v[1], v[0]) * 180) / Math.PI; }
function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

function handShape(type, mir) {
  // ローカル座標: 手首が原点、+y が指先方向。mir=-1 で親指側を反転
  const m = (x) => r1(x * mir);
  const st = `stroke="${C.line}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
  if (type === 'open') {
    return `<path d="M${m(-12)},-2C${m(-16)},12 ${m(-16)},28 ${m(-11)},36C${m(-6)},44 ${m(6)},44 ${m(11)},36C${m(16)},28 ${m(15)},10 ${m(12)},-2Z" fill="url(#skinG)" ${st}/>
<path d="M${m(-12)},8C${m(-26)},10 ${m(-28)},24 ${m(-15)},26" fill="url(#skinG)" ${st}/>
<path d="M${m(-4)},28L${m(-4)},40M${m(3)},28L${m(4)},41" fill="none" stroke="${C.lineSoft}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  if (type === 'whisk') {
    // 泡だて器の形の魔法のステッキ（先端に星）を握った手
    const loops = [-1, -0.45, 0.45, 1].map((f) => `<path d="M0,60C${r1(f * 24)},74 ${r1(f * 24)},104 0,112" fill="none" stroke="${C.line}" stroke-width="5" stroke-linecap="round"/><path d="M0,60C${r1(f * 24)},74 ${r1(f * 24)},104 0,112" fill="none" stroke="#f4f0ff" stroke-width="2.4" stroke-linecap="round"/>`).join('');
    return `<path d="M-5,-12L-5,62L5,62L5,-12Z" fill="#d6c4ff" stroke="${C.line}" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M-2,-8L-2,56" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>
${loops}
<g transform="rotate(180 0 126)">${puffyStar(0, 126, 17, 'url(#lemonG)', C.line, 2.4)}</g>
${sparkle(20, 140, 6)}${sparkle(-22, 118, 4)}
${handShape('fist', mir)}`;
  }
  if (type === 'fist') {
    return `<path d="M${m(-15)},2C${m(-21)},14 ${m(-18)},32 ${m(-2)},34C${m(12)},35 ${m(19)},26 ${m(18)},14C${m(17)},6 ${m(14)},0 ${m(10)},-2Z" fill="url(#skinG)" ${st}/>
<path d="M${m(-10)},31Q${m(-12)},25 ${m(-6)},24M${m(0)},34Q${m(-1)},27 ${m(5)},26M${m(9)},31Q${m(8)},25 ${m(14)},24" fill="none" stroke="${C.lineSoft}" stroke-width="1.8" stroke-linecap="round"/>
<path d="M${m(-17)},12C${m(-8)},10 ${m(2)},14 ${m(6)},22" fill="none" stroke="${C.line}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  if (type === 'peace') {
    return `<path d="M${m(-6)},14L${m(-12)},48C${m(-13)},54 ${m(-5)},56 ${m(-4)},50L${m(2)},16Z" fill="url(#skinG)" ${st}/>
<path d="M${m(2)},14L${m(4)},50C${m(5)},56 ${m(13)},55 ${m(12)},49L${m(10)},14Z" fill="url(#skinG)" ${st}/>
<path d="M${m(-14)},-2C${m(-18)},8 ${m(-16)},20 ${m(-8)},22C${m(0)},24 ${m(12)},22 ${m(14)},14C${m(15)},6 ${m(13)},0 ${m(12)},-2Z" fill="url(#skinG)" ${st}/>
<path d="M${m(-14)},8Q${m(-4)},10 ${m(0)},18" fill="none" stroke="${C.lineSoft}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  return '';
}

function wristRibbon(W, dirAng) {
  // 片手首だけの白いリボン（物語の鍵）
  return `<g transform="translate(${r1(W[0])} ${r1(W[1])}) rotate(${r1(dirAng - 90)})">
<path d="M-14,-5Q0,-1 14,-5L14,5Q0,9 -14,5Z" fill="#fff" stroke="${C.line}" stroke-width="2.2" stroke-linejoin="round"/>
<g transform="translate(0 0) rotate(${r1(90 - dirAng)})">
<path d="M-3,3L-9,22L-3,19L1,24Z M3,3L10,20L4,19L1,23Z" fill="#fff" stroke="${C.line}" stroke-width="1.8" stroke-linejoin="round"/>
<path d="M0,0C-7,-12 -21,-10 -19,0C-18,9 -6,6 0,0Z M0,0C7,-12 21,-10 19,0C18,9 6,6 0,0Z" fill="#fff" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
<path d="M-15,-2Q-12,-6 -7,-4" fill="none" stroke="#e6d8ff" stroke-width="2" stroke-linecap="round"/>
<circle r="3.8" fill="#fff" stroke="${C.line}" stroke-width="1.8"/></g></g>`;
}

function arm({ S, E, W, hand = 'open', ribbon = false, mir = 1 }) {
  const fore = sub(W, E);
  const upper = sub(E, S);
  const a = ang(fore);
  const ua = ang(upper);
  const H = [W[0] + Math.cos((a * Math.PI) / 180) * 2, W[1] + Math.sin((a * Math.PI) / 180) * 2];
  const pth = `M${S[0]},${S[1]}L${r1(E[0])},${r1(E[1])}L${r1(W[0])},${r1(W[1])}`;
  const mid = lerp(S, E, 0.22);
  const cuff = lerp(S, E, 0.56);
  return `<g>
<path d="${pth}" fill="none" stroke="${C.line}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${pth}" fill="none" stroke="#fff4ee" stroke-width="24.4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M${r1(E[0])},${r1(E[1])}L${r1(W[0])},${r1(W[1])}" fill="none" stroke="#ffe0dc" stroke-width="7" stroke-linecap="round" opacity=".55" transform="translate(${r1(-5 * mir)} 0)"/>
<g transform="translate(${r1(H[0])} ${r1(H[1])}) rotate(${r1(a - 90)})">${handShape(hand, mir)}</g>
${ribbon ? wristRibbon(lerp(E, W, 0.9), a) : ''}
<g transform="translate(${r1(mid[0])} ${r1(mid[1])}) rotate(${r1(ua - 90)}) scale(.9)">
 <path d="M-34,-24C-40,6 -30,30 -20,40Q0,50 20,40C30,30 40,6 34,-24C24,-46 -24,-46 -34,-24Z" fill="url(#sleeve)" stroke="${C.line}" stroke-width="${SW}" stroke-linejoin="round"/>
 <path d="M-18,-26C-20,0 -14,24 -8,36M14,-28C18,0 14,24 8,38" fill="none" stroke="#ff8fbf" stroke-width="1.8" opacity=".6" stroke-linecap="round"/>
 <path d="M-22,-30C-26,-20 -28,-8 -26,2" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>
</g>
<g transform="translate(${r1(cuff[0])} ${r1(cuff[1])}) rotate(${r1(ua - 90)}) scale(.9)">
 <path d="M-20,0Q-14,10 -8,4Q-2,12 4,4Q10,12 14,4Q20,10 22,0Q0,8 -20,0Z" fill="#fff" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>
</g>
</g>`;
}

// キャラ右手＝視点左 (mir=1), キャラ左手＝視点右 (mir=-1, リボン付き)
const SL = [214, 336];
const SR = [386, 336];
const POSES = {
  down: {
    L: { S: SL, E: [184, 438], W: [194, 524], hand: 'open', mir: 1 },
    R: { S: SR, E: [416, 438], W: [406, 524], hand: 'open', mir: -1, ribbon: true },
  },
  chest: {
    L: { S: SL, E: [196, 450], W: [276, 430], hand: 'open', mir: 1 },
    R: { S: SR, E: [404, 450], W: [324, 430], hand: 'open', mir: -1, ribbon: true },
  },
  cheeks: {
    L: { S: SL, E: [188, 426], W: [216, 292], hand: 'open', mir: -1 },
    R: { S: SR, E: [412, 426], W: [384, 292], hand: 'open', mir: 1, ribbon: true },
  },
  raise: {
    L: { S: SL, E: [184, 438], W: [196, 524], hand: 'open', mir: 1 },
    R: { S: SR, E: [452, 282], W: [470, 176], hand: 'whisk', mir: -1, ribbon: true },
  },
  cheer: {
    L: { S: SL, E: [150, 282], W: [132, 178], hand: 'fist', mir: 1 },
    R: { S: SR, E: [450, 282], W: [468, 176], hand: 'fist', mir: -1, ribbon: true },
  },
  peace: {
    L: { S: SL, E: [196, 450], W: [272, 440], hand: 'open', mir: 1 },
    R: { S: SR, E: [440, 420], W: [446, 300], hand: 'peace', mir: -1, ribbon: true },
  },
  rub: {
    L: { S: SL, E: [190, 430], W: [228, 268], hand: 'fist', mir: -1 },
    R: { S: SR, E: [416, 438], W: [406, 524], hand: 'open', mir: -1, ribbon: true },
  },
  surprised: {
    L: { S: SL, E: [170, 420], W: [168, 316], hand: 'open', mir: -1 },
    R: { S: SR, E: [430, 420], W: [432, 316], hand: 'open', mir: 1, ribbon: true },
  },
};

// ---------- FACE ----------
const FACE = `
<path d="M204,150C203,212 224,252 262,273Q300,293 338,273C376,252 397,212 396,150C396,110 352,96 300,96C248,96 204,110 204,150Z" fill="url(#skinG)" stroke="${C.line}" stroke-width="${SW}" stroke-linejoin="round"/>
<g clip-path="url(#faceClip)"><path d="M200,150L400,150L400,196Q300,170 200,196Z" fill="#f6d2e4" opacity=".55"/></g>`;

function blush(level = 1, lines = false) {
  const o = Math.min(1, 0.55 + level * 0.3);
  let s = `<ellipse cx="240" cy="246" rx="${22 + level * 4}" ry="${11 + level * 2}" fill="url(#blushG)" opacity="${o}"/><ellipse cx="360" cy="246" rx="${22 + level * 4}" ry="${11 + level * 2}" fill="url(#blushG)" opacity="${o}"/>`;
  if (lines) {
    s += `<path d="M228,244l6,-8M238,246l6,-8M248,248l6,-8M346,248l6,-8M356,246l6,-8M366,244l6,-8" stroke="#ff7fae" stroke-width="2" stroke-linecap="round"/>`;
  }
  return s;
}

// 目（ローカル: 外側が +x）
function eyeOpen({ look = 0, irisScale = 1, fever = false, lid = 0, tearful = false }) {
  const rx = 20 * irisScale;
  const ry = 26 * irisScale;
  const lidCover = lid > 0 ? `<path d="M-32,-40L34,-40L34,${-18 + lid}Q0,${-10 + lid} -32,${-14 + lid}Z" fill="${C.skin}"/>` : '';
  return `<path d="M-25,-13C-15,-31 17,-31 27,-17C31,0 23,27 0,29C-21,29 -29,6 -25,-13Z" fill="#fff"/>
<g clip-path="url(#eyeClip)">
 <ellipse cx="${look}" cy="3" rx="${rx}" ry="${ry}" fill="url(#${fever ? 'irisFever' : 'iris'})" stroke="#7a3f86" stroke-width="1.6"/>
 <ellipse cx="${look}" cy="${fever ? 3 : 1}" rx="${r1(rx * 0.5)}" ry="${r1(ry * 0.52)}" fill="#8a3f86" opacity="${fever ? 0 : 0.55}"/>
 <ellipse cx="${look}" cy="${r1(3 + ry * 0.55)}" rx="${r1(rx * 0.72)}" ry="${r1(ry * 0.34)}" fill="#e8f8ff" opacity="${fever ? 0 : 0.7}"/>
 <path d="M-30,-34L32,-34L32,-8Q0,-22 -30,-6Z" fill="#7a5bb8" opacity=".38"/>
 ${tearful ? `<path d="M-24,18Q0,32 26,14L26,32L-24,32Z" fill="#c8ecff" opacity=".75"/>` : ''}
 ${lidCover}
</g>
<path d="M-28,${-14 + lid}C-18,${-34 + lid} 18,${-34 + lid} 31,${-12 + lid}L37,${-5 + lid}L30,${-5 + lid}C${20},${-25 + lid} -14,${-28 + lid} -25,${-9 + lid}Z" fill="${C.lash}" stroke="${C.lash}" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M32,${-10 + lid}L40,${-3 + lid}M29,${-6 + lid}L34,${2 + lid}M-26,${-14 + lid}L-32,${-18 + lid}" stroke="${C.lash}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M-18,24Q0,33 20,22" fill="none" stroke="${C.line}" stroke-width="2" stroke-linecap="round" opacity=".8"/>
<path d="M-24,-22Q-8,-34 14,-32" fill="none" stroke="${C.line}" stroke-width="1.6" stroke-linecap="round" opacity=".5"/>`;
}
function eyeHappy() {
  return `<path d="M-24,6Q0,-24 26,4" fill="none" stroke="${C.lash}" stroke-width="5.5" stroke-linecap="round"/>
<path d="M24,2L34,-4M25,6L35,6" stroke="${C.lash}" stroke-width="2.4" stroke-linecap="round"/>`;
}
function eyeSleepy() {
  return `<path d="M-26,0Q0,12 28,-2" fill="none" stroke="${C.lash}" stroke-width="5" stroke-linecap="round"/>
<path d="M28,-2L36,2M26,2L32,8" stroke="${C.lash}" stroke-width="2.2" stroke-linecap="round"/>
<path d="M-16,14Q0,20 16,12" fill="none" stroke="${C.line}" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`;
}
function eyeWinkClosed() {
  return `<path d="M-24,-6Q2,8 26,-8" fill="none" stroke="${C.lash}" stroke-width="5.5" stroke-linecap="round"/>
<path d="M24,-8L33,-14M25,-4L35,-4" stroke="${C.lash}" stroke-width="2.4" stroke-linecap="round"/>`;
}
// 瞳のハイライト（左右反転しない）
function eyeShine(cx, cy, { look = 0, fever = false, small = false } = {}) {
  const x = cx + look;
  if (fever) {
    return `${puffyStar(x, cy + 2, 13, '#fff', '#fff', 0.5)}${sparkle(x - 10, cy - 14, 6)}<circle cx="${x + 10}" cy="${cy + 15}" r="3" fill="#fff"/>`;
  }
  const k = small ? 0.75 : 1;
  return `<path d="${starPath(x - 6 * k, cy - 9 * k, 10 * k, 4.6 * k)}" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
${sparkle(x + 8 * k, cy + 9 * k, 5.5 * k)}<circle cx="${r1(x + 7 * k)}" cy="${r1(cy - 12 * k)}" r="${r1(2.6 * k)}" fill="#fff" opacity=".9"/>`;
}

const EYE_L = [252, 214];
const EYE_R = [348, 214];
function eyes(left, right, shineOpts = null, shineL = true, shineR = true) {
  let s = `<g transform="translate(${EYE_L[0]} ${EYE_L[1]}) scale(-1 1)">${left}</g><g transform="translate(${EYE_R[0]} ${EYE_R[1]})">${right}</g>`;
  if (shineOpts) {
    if (shineL) s += eyeShine(EYE_L[0], EYE_L[1], shineOpts);
    if (shineR) s += eyeShine(EYE_R[0], EYE_R[1], shineOpts);
  }
  return s;
}

function brows(type) {
  const t = {
    normal: ['M226,170Q244,160 266,166', 'M334,166Q356,160 374,170'],
    up: ['M224,160Q242,146 264,152', 'M336,152Q358,146 376,160'],
    sad: ['M226,170Q248,168 266,150', 'M334,150Q352,168 374,170'],
    happy: ['M226,166Q244,154 266,162', 'M334,162Q356,154 374,166'],
    shy: ['M228,166Q248,164 266,158', 'M334,158Q352,164 372,166'],
  }[type];
  return `<path d="${t[0]}" fill="none" stroke="#5b3a8a" stroke-width="3.6" stroke-linecap="round"/><path d="${t[1]}" fill="none" stroke="#5b3a8a" stroke-width="3.6" stroke-linecap="round"/>`;
}

const NOSE = `<path d="M298,240Q301,244 304,241" fill="none" stroke="#d99aa8" stroke-width="2" stroke-linecap="round"/>`;

function mouth(type) {
  const ln = `stroke="${C.line}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
  switch (type) {
    case 'smallSmile':
      return `<path d="M288,258Q300,268 312,258" fill="none" ${ln}/>`;
    case 'openSmile':
      return `<path d="M284,255Q300,258 316,255Q314,274 300,276Q286,274 284,255Z" fill="${C.mouth}" ${ln}/><path d="M290,270Q300,264 310,270Q306,276 300,276Q294,276 290,270Z" fill="#ffa3bf"/><path d="M287,257L313,257" stroke="#fff" stroke-width="2" opacity=".9"/>`;
    case 'bigOpen':
      return `<path d="M278,252Q300,258 322,252Q320,286 300,288Q280,286 278,252Z" fill="${C.mouth}" ${ln}/><path d="M286,278Q300,268 314,278Q308,288 300,288Q292,288 286,278Z" fill="#ffa3bf"/><path d="M282,255Q300,260 318,255" fill="none" stroke="#fff" stroke-width="2.4" opacity=".9"/>`;
    case 'o':
      return `<ellipse cx="300" cy="264" rx="8" ry="10" fill="${C.mouth}" ${ln}/><ellipse cx="300" cy="268" rx="4.5" ry="4" fill="#ffa3bf"/>`;
    case 'wavy':
      return `<path d="M286,262Q291,256 296,262Q300,267 304,262Q309,256 314,262" fill="none" ${ln}/>`;
    case 'sad':
      return `<path d="M288,266Q300,256 312,266" fill="none" ${ln}/>`;
    case 'yawn':
      return `<path d="M291,258Q300,254 309,258Q310,272 300,273Q290,272 291,258Z" fill="${C.mouth}" ${ln}/><ellipse cx="300" cy="268" rx="5" ry="3" fill="#ffa3bf"/>`;
    case 'tongue':
      return `<path d="M284,255Q300,259 316,255Q313,272 300,274Q287,272 284,255Z" fill="${C.mouth}" ${ln}/><path d="M298,264Q306,262 310,266Q312,276 304,277Q298,276 298,264Z" fill="#ff9ab8" stroke="${C.line}" stroke-width="1.8"/><path d="M287,257L313,257" stroke="#fff" stroke-width="2" opacity=".9"/>`;
    case 'cat':
      return `<path d="M284,258Q292,268 300,259Q308,268 316,258" fill="none" ${ln}/>`;
  }
  return '';
}

// ---------- EFFECTS（漫符） ----------
function sweat(x, y, s = 1) {
  return `<path d="M${x},${y}C${x - 9 * s},${y + 14 * s} ${x - 9 * s},${y + 24 * s} ${x},${y + 25 * s}C${x + 9 * s},${y + 24 * s} ${x + 9 * s},${y + 14 * s} ${x},${y}Z" fill="#cdeeff" stroke="#6aa8d8" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="${x - 3 * s}" cy="${y + 17 * s}" rx="${2.4 * s}" ry="${4 * s}" fill="#fff"/>`;
}
function tear(x, y) {
  return `<path d="M${x},${y}C${x - 6},${y + 12} ${x - 7},${y + 22} ${x},${y + 24}C${x + 7},${y + 22} ${x + 6},${y + 12} ${x},${y}Z" fill="#d6f1ff" stroke="#7bb6e0" stroke-width="2"/><ellipse cx="${x - 2}" cy="${y + 15}" rx="2" ry="3.4" fill="#fff"/>`;
}
function zzz() {
  const z = (x, y, s, o) => `<path d="M${x},${y}h${s}l-${s},${s}h${s}" fill="none" stroke="#fff" stroke-width="${s * 0.5}" stroke-linejoin="round" stroke-linecap="round" opacity="${o}"/><path d="M${x},${y}h${s}l-${s},${s}h${s}" fill="none" stroke="${C.lavDeep}" stroke-width="${s * 0.22}" stroke-linejoin="round" stroke-linecap="round" opacity="${o}"/>`;
  return z(420, 120, 22, 1) + z(458, 82, 30, 0.95) + z(500, 36, 38, 0.9);
}
function surpriseMarks() {
  return `<g stroke="${C.line}" stroke-width="4" stroke-linecap="round"><path d="M196,72L184,48M220,58L216,32M404,58L408,32M426,72L438,48"/></g>`;
}
function sparkles(list) {
  return list.map(([x, y, s, f]) => sparkle(x, y, s, f || '#fff8c4') + sparkle(x, y, s * 0.45, '#fff')).join('');
}
function shyLines() {
  return `<path d="M430,180Q442,192 436,206M444,172Q460,190 450,214" fill="none" stroke="${C.pinkDeep}" stroke-width="3" stroke-linecap="round"/>`;
}

// ---------- EXPRESSIONS ----------
const L = (o) => eyeOpen(o);
const EXPR = {
  normal: {
    pose: 'down',
    brow: 'normal', face: () => eyes(L({}), L({}), {}) + NOSE + mouth('smallSmile') + blush(0.6),
    fx: () => sparkles([[470, 150, 12], [120, 210, 9]]),
  },
  smile: {
    pose: 'chest',
    brow: 'happy', face: () => eyes(L({}), L({}), {}) + NOSE + mouth('openSmile') + blush(1),
    fx: () => sparkles([[468, 140, 14], [126, 180, 10], [500, 250, 8]]) + heart(470, 230, 12, '#ffb3d4'),
  },
  joy: {
    pose: 'raise',
    brow: 'happy', face: () => eyes(eyeHappy(), eyeHappy()) + NOSE + mouth('bigOpen') + blush(1.4),
    fx: () => sparkles([[120, 150, 18, '#fff1a8'], [520, 100, 14], [100, 300, 10], [540, 230, 10, '#c8f4e6'], [400, 40, 9]]) + heart(150, 90, 14, '#ffb3d4') + puffyStar(530, 40, 16, '#fff1a8'),
  },
  surprise: {
    pose: 'surprised',
    brow: 'up', face: () => eyes(L({ irisScale: 0.72 }), L({ irisScale: 0.72 }), { small: true }) + NOSE + mouth('o') + blush(0.6),
    fx: () => surpriseMarks() + sweat(412, 150, 1.1),
  },
  wink: {
    pose: 'peace',
    brow: 'happy', face: () => eyes(L({ lid: 2 }), eyeWinkClosed(), {}, true, false) + NOSE + mouth('tongue') + blush(1),
    fx: () => sparkles([[500, 170, 14], [520, 270, 9, '#c8f4e6'], [112, 150, 10]]) + heart(392, 170, 9, '#ffb3d4'),
  },
  sleepy: {
    pose: 'rub',
    brow: 'shy', face: () => eyes(eyeSleepy(), eyeSleepy()) + NOSE + mouth('yawn') + blush(0.8) + tear(372, 216),
    fx: () => zzz(),
  },
  sad: {
    pose: 'chest',
    brow: 'sad', face: () => eyes(L({ lid: 2, tearful: true, irisScale: 0.95 }), L({ lid: 2, tearful: true, irisScale: 0.95 }), { small: true }) + NOSE + mouth('sad') + blush(0.5) + tear(222, 236) + tear(380, 238),
    fx: () => `<path d="M140,120Q150,104 160,120M460,120Q450,104 440,120" fill="none" stroke="${C.lavDeep}" stroke-width="3" stroke-linecap="round" opacity=".7"/>` + sweat(196, 120, 0.8),
  },
  shy: {
    pose: 'cheeks',
    brow: 'shy', face: () => eyes(L({ look: -5, lid: 2 }), L({ look: 5, lid: 2 }), { look: 5, small: true }) + NOSE + mouth('wavy') + blush(1.6, true),
    fx: () => shyLines() + heart(150, 120, 11, '#ffb3d4') + heart(466, 116, 8, '#ffd1e6') + sweat(404, 142, 0.85),
  },
  fever: {
    pose: 'cheer',
    brow: 'happy', face: () => eyes(L({ fever: true, irisScale: 1.05 }), L({ fever: true, irisScale: 1.05 }), { fever: true }) + NOSE + mouth('bigOpen') + blush(1.4, true),
    fx: () => `<ellipse cx="300" cy="380" rx="300" ry="380" fill="url(#auraG)"/>` + sparkles([[70, 120, 20, '#fff1a8'], [540, 110, 18, '#ffd1ef'], [50, 330, 12, '#c8f4e6'], [560, 340, 14, '#fff1a8'], [300, 0, 0]]) + puffyStar(60, 230, 18, '#fff1a8') + puffyStar(548, 230, 15, '#c8f4e6') + heart(110, 50, 14) + heart(500, 40, 12, '#c9b0ff'),
  },
};

// ポーズごとに腕を髪の前/後ろどちらに描くか
const ARMS_FRONT = new Set(['cheeks', 'rub', 'peace', 'surprised', 'cheer', 'raise']);

function build(name) {
  const ex = EXPR[name];
  const pose = POSES[ex.pose];
  const arms = arm(pose.L) + arm(pose.R);
  const front = ARMS_FRONT.has(ex.pose);
  const fxBack = name === 'fever' ? ex.fx() : '';
  const fxFront = name === 'fever' ? '' : ex.fx();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
<title>ミルティ・ルミエール (${name})</title>${DEFS}
${fxBack}
<g filter="url(#rim)">
<g transform="translate(300 300) scale(.93) translate(-300 -300)">${hairTails(name === 'fever')}
${HAIR_BACK}</g>
${LEGS}
${SKIRT}
${APRON}
${NECK}
${BODICE}
${COLLAR}
${front ? '' : arms}
<g transform="translate(300 300) scale(.93) translate(-300 -300)">
${FACE}
<g id="face">${ex.face()}</g>
${BANGS}
<g opacity=".9">${brows(ex.brow)}</g>
${HEADBAND}
${HAIR_ORNAMENTS}
</g>
${front ? arms : ''}
</g>
${fxFront}
</svg>
`;
}

// インラインSVGで並べても id が衝突しないようファイル名を接頭辞にする
function uniquifyIds(svg, p) {
  return svg.replace(/id="([^"]+)"/g, `id="${p}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${p}-$1)`).replace(/href="#([^"]+)"/g, `href="#${p}-$1"`);
}

mkdirSync(OUT, { recursive: true });
for (const name of Object.keys(EXPR)) {
  const svg = uniquifyIds(build(name), `milty_${name}`).replace(/\n\s+/g, '\n');
  writeFileSync(resolve(OUT, `milty_${name}.svg`), svg);
  console.log(`milty_${name}.svg  ${(svg.length / 1024).toFixed(1)}KB`);
}

// ---------- 顔アップの丸アイコン（UI 用） ----------
function headLayers(name) {
  const ex = EXPR[name];
  return `<g transform="translate(300 300) scale(.93) translate(-300 -300)">${hairTails(false)}${HAIR_BACK}</g>
${NECK}${BODICE}${COLLAR}
<g transform="translate(300 300) scale(.93) translate(-300 -300)">
${FACE}<g>${ex.face()}</g>${BANGS}<g opacity=".9">${brows(ex.brow)}</g>${HEADBAND}${HAIR_ORNAMENTS}
</g>`;
}
function headIcon({ size, bgA, bgB, title }) {
  const c = size / 2;
  const R = size * 0.46;
  const k = size / 280;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
<title>${title}</title>${DEFS}
<defs>
 <radialGradient id="iconBg" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="${bgA}"/><stop offset="1" stop-color="${bgB}"/></radialGradient>
 <clipPath id="iconClip"><circle cx="${c}" cy="${c}" r="${R}"/></clipPath>
</defs>
<circle cx="${c}" cy="${r1(c + size * 0.02)}" r="${R}" fill="${C.line}" opacity=".25"/>
<circle cx="${c}" cy="${c}" r="${R}" fill="url(#iconBg)"/>
<g clip-path="url(#iconClip)">
 ${sparkle(c - R * 0.7, c - R * 0.45, size * 0.04)}${sparkle(c + R * 0.72, c + R * 0.1, size * 0.03)}
 <g transform="translate(${c} ${r1(c + size * 0.1)}) scale(${r1(k * 100) / 100}) translate(-300 -205)">${headLayers('smile')}</g>
</g>
<circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="${C.line}" stroke-width="${r1(size * 0.03)}"/>
<circle cx="${c}" cy="${c}" r="${r1(R - size * 0.035)}" fill="none" stroke="#fff" stroke-width="${r1(size * 0.02)}" stroke-dasharray="${r1(size * 0.01)} ${r1(size * 0.05)}" stroke-linecap="round" opacity=".95"/>
</svg>
`;
}
const IMG_OUT = resolve(ROOT, 'public/assets/img');
mkdirSync(IMG_OUT, { recursive: true });
for (const [file, opts] of [
  ['milty_icon.svg', { size: 256, bgA: '#fff4fb', bgB: '#d9c6ff', title: 'ミルティ' }],
  ['icon_milty.svg', { size: 128, bgA: '#ffe6f3', bgB: '#ffb3d6', title: 'ミルティ' }],
]) {
  const svg = uniquifyIds(headIcon(opts), file.replace('.svg', '')).replace(/\n\s+/g, '\n');
  writeFileSync(resolve(IMG_OUT, file), svg);
  console.log(`${file}  ${(svg.length / 1024).toFixed(1)}KB`);
}
