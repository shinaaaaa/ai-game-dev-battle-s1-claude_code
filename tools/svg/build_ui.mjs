#!/usr/bin/env node
// ゆめかわ UI 素材（ロゴ・ボタンアイコン・スターシャワー）ジェネレーター
// 使い方: node tools/svg/build_ui.mjs
// 文字は M PLUS Rounded 1c（SIL OFL 1.1）のグリフをアウトライン化して埋め込む（tools/svg/glyphs/*.json）。
// ミルティの顔アイコン（milty_icon.svg / icon_milty.svg）は build_milty.mjs が出力する。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../../public/assets/img');
const G900 = JSON.parse(readFileSync(resolve(HERE, 'glyphs/glyphs900.json'), 'utf8'));
const G800 = JSON.parse(readFileSync(resolve(HERE, 'glyphs/glyphs800.json'), 'utf8'));

const LINE = '#6b4a99';
const r1 = (n) => Math.round(n * 10) / 10;

function starPath(cx, cy, R, r = R * 0.5, n = 5, rot = -90) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    d += (i === 0 ? 'M' : 'L') + r1(cx + rad * Math.cos(a)) + ',' + r1(cy + rad * Math.sin(a));
  }
  return d + 'Z';
}
function puffyStar(cx, cy, R, fill, sw = 3) {
  return `<path d="${starPath(cx, cy, R, R * 0.52)}" fill="${fill}" stroke="${LINE}" stroke-width="${sw}" stroke-linejoin="round"/>` +
    `<path d="${starPath(cx - R * 0.12, cy - R * 0.14, R * 0.36, R * 0.2)}" fill="#fff" opacity=".8"/>`;
}
function sparkle(cx, cy, s, fill = '#fff', op = 1) {
  const k = s * 0.22;
  return `<path d="M${r1(cx)},${r1(cy - s)}Q${r1(cx + k)},${r1(cy - k)} ${r1(cx + s)},${r1(cy)}Q${r1(cx + k)},${r1(cy + k)} ${r1(cx)},${r1(cy + s)}Q${r1(cx - k)},${r1(cy + k)} ${r1(cx - s)},${r1(cy)}Q${r1(cx - k)},${r1(cy - k)} ${r1(cx)},${r1(cy - s)}Z" fill="${fill}" opacity="${op}"/>`;
}
function heart(cx, cy, s, fill) {
  return `<path d="M${cx},${r1(cy + s * 0.9)}C${r1(cx - s * 1.4)},${r1(cy)} ${r1(cx - s * 0.9)},${r1(cy - s * 1.1)} ${cx},${r1(cy - s * 0.35)}C${r1(cx + s * 0.9)},${r1(cy - s * 1.1)} ${r1(cx + s * 1.4)},${r1(cy)} ${cx},${r1(cy + s * 0.9)}Z" fill="${fill}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>`;
}

const CANDY = [
  ['#ffd0e6', '#ff8cc6'], // pink
  ['#e6d6ff', '#b18cff'], // lavender
  ['#c8f8e8', '#5fd3b3'], // mint
  ['#d4eeff', '#7cc0ff'], // sky
  ['#fff6b8', '#ffc94d'], // lemon
  ['#ffffff', '#ffe3f1'], // white
];
function candyGradients(prefix) {
  return CANDY.map(([a, b], i) => `<linearGradient id="${prefix}${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('') +
    `<linearGradient id="${prefix}gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity=".1"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
}

// ぷっくり文字（1文字ずつ: 濃いフチ → 白フチ → キャンディ塗り → ツヤ）
function puffyText(chars, glyphs, { x0, y, size, gap, bounce = [], rots = [], prefix, outline = 26, white = 16, colorOf, idp }) {
  const k = size / 1000;
  let defs = '';
  let body = '';
  [...chars].forEach((ch, i) => {
    const g = glyphs.g[ch];
    if (!g) return;
    const id = `${idp}${i}`;
    defs += `<path id="${id}" d="${g.d}" transform="translate(-500 380)"/>`;
    const cx = x0 + i * gap + gap / 2;
    const cy = y + (bounce[i % bounce.length] || 0);
    const rot = rots[i % rots.length] || 0;
    const col = colorOf(i);
    body += `<g transform="translate(${r1(cx)} ${r1(cy)}) rotate(${rot}) scale(${k})">
<use href="#${id}" fill="${LINE}" stroke="${LINE}" stroke-width="${r1(outline / k)}" stroke-linejoin="round" opacity=".35" transform="translate(0 ${r1(7 / k)})"/>
<use href="#${id}" fill="${LINE}" stroke="${LINE}" stroke-width="${r1(outline / k)}" stroke-linejoin="round"/>
<use href="#${id}" fill="#fff" stroke="#fff" stroke-width="${r1(white / k)}" stroke-linejoin="round"/>
<use href="#${id}" fill="url(#${prefix}${col})" stroke="url(#${prefix}${col})" stroke-width="${r1(4 / k)}" stroke-linejoin="round"/>
<use href="#${id}" fill="url(#${prefix}gloss)"/>
</g>`;
  });
  return { defs, body };
}

function svgDoc(w, h, title, defs, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<title>${title}</title>
<defs>${defs}</defs>
${body}
</svg>
`;
}

// ---------------- LOGO ----------------
function logo() {
  const W = 1000, H = 560;
  const rainbow = ['#ffb8d9', '#ffd2b0', '#fff1a6', '#c3f5df', '#bfe3ff', '#d9c6ff'];
  let arcs = '';
  rainbow.forEach((c, i) => {
    const r = 400 - i * 15;
    arcs += `<path d="M${500 - r},420A${r},${r} 0 0 1 ${500 + r},420" fill="none" stroke="${c}" stroke-width="16"/>`;
  });
  const cloud = (cx, cy, s) => `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M-70,20C-96,20 -100,-14 -74,-18C-76,-46 -40,-56 -24,-36C-16,-64 30,-66 38,-36C60,-50 92,-30 78,-6C100,-2 98,20 74,20Z" fill="#fff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/><path d="M-50,-14C-46,-26 -34,-30 -26,-24" fill="none" stroke="#e8dcff" stroke-width="5" stroke-linecap="round"/></g>`;

  const title = 'ほしくずパレード';
  const t = puffyText(title, G900, {
    x0: 40, y: 262, size: 124, gap: 115, prefix: 'c', idp: 't',
    bounce: [6, -10, 8, -6, 4, -12, 6, -6], rots: [-8, 6, -5, 7, -6, 5, -4, 7],
    outline: 30, white: 18, colorOf: (i) => [0, 1, 2, 3, 4, 0, 1, 2][i],
  });
  const sub = 'ミルティと月のおかしやさん';
  const s = puffyText(sub, G800, {
    x0: 500 - (13 * 41) / 2, y: 432, size: 40, gap: 41, prefix: 'c', idp: 's',
    outline: 7, white: 2, colorOf: () => 5,
  });
  const tilde = (cx, cy) => `<path d="M${cx - 16},${cy + 4}Q${cx - 8},${cy - 10} ${cx},${cy}Q${cx + 8},${cy + 10} ${cx + 16},${cy - 4}" fill="none" stroke="${LINE}" stroke-width="11" stroke-linecap="round"/><path d="M${cx - 16},${cy + 4}Q${cx - 8},${cy - 10} ${cx},${cy}Q${cx + 8},${cy + 10} ${cx + 16},${cy - 4}" fill="none" stroke="#ffb8d9" stroke-width="5" stroke-linecap="round"/>`;
  const ribbon = `
<path d="M178,396L120,402L146,432L116,462L196,464Z" fill="#c9b0ff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>
<path d="M822,396L880,402L854,432L884,462L804,464Z" fill="#c9b0ff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>
<path d="M170,392Q500,370 830,392L830,458Q500,436 170,458Z" fill="url(#ribbonG)" stroke="${LINE}" stroke-width="4.5" stroke-linejoin="round"/>
<path d="M184,402Q500,380 816,402" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round" opacity=".9"/>
<path d="M184,449Q500,427 816,449" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round" opacity=".9"/>`;
  const moon = `<g transform="translate(78 92) rotate(-20)"><path d="M10,-40A42,42 0 1 0 16,38A32,32 0 1 1 10,-40Z" fill="url(#moonG)" stroke="${LINE}" stroke-width="4.5" stroke-linejoin="round"/><path d="M-22,-16Q-26,0 -18,14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/><circle cx="-6" cy="22" r="3" fill="#ffc94d" opacity=".7"/></g>`;
  const deco = puffyStar(930, 96, 30, 'url(#c4)', 4) + puffyStar(880, 40, 16, 'url(#c0)', 3) + puffyStar(150, 36, 14, 'url(#c2)', 3) +
    sparkle(500, 52, 16, '#fff7c2') + sparkle(330, 74, 10, '#fff') + sparkle(690, 70, 12, '#fff') + sparkle(960, 300, 12, '#fff7c2') + sparkle(36, 310, 12, '#fff7c2') +
    heart(612, 120, 10, '#ffb8d9') + heart(46, 200, 9, '#d9c6ff') + sparkle(240, 510, 10, '#fff') + sparkle(780, 516, 10, '#fff') + puffyStar(500, 510, 14, 'url(#c4)', 3);
  const defs = candyGradients('c') +
    `<linearGradient id="ribbonG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd6ea"/><stop offset="1" stop-color="#ffa6cf"/></linearGradient>` +
    `<linearGradient id="moonG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe0"/><stop offset="1" stop-color="#ffd76a"/></linearGradient>` +
    t.defs + s.defs;
  const body = `<g opacity=".9">${arcs}</g>${cloud(118, 418, 1)}${cloud(884, 418, 1)}${moon}
<g>${t.body}</g>
${ribbon}
${tilde(198, 428)}${tilde(802, 428)}
<g>${s.body}</g>
${deco}`;
  return svgDoc(W, H, 'ほしくずパレード ～ミルティと月のおかしやさん～', defs, body);
}

// ---------------- ICONS ----------------
const BADGE = {
  upgrade: ['#ffd6ea', '#ff9fcd'],
  collection: ['#d2fbec', '#7ddcc0'],
  diary: ['#ebe0ff', '#b99cff'],
  settings: ['#dff1ff', '#8fcaff'],
};
function badge(kind, symbol) {
  const [a, b] = BADGE[kind];
  const defs = `<radialGradient id="bg" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>` +
    `<linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff2fa"/></linearGradient>` +
    `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c2"/><stop offset=".55" stop-color="#ffd86e"/><stop offset="1" stop-color="#ffb84d"/></linearGradient>` +
    candyGradients('k');
  const body = `<circle cx="64" cy="66" r="58" fill="${LINE}" opacity=".25"/>
<circle cx="64" cy="62" r="58" fill="url(#bg)" stroke="${LINE}" stroke-width="4"/>
<circle cx="64" cy="62" r="49" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round" opacity=".9"/>
<path d="M22,46C30,22 54,10 80,14" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/>
${symbol}
${sparkle(104, 24, 9, '#fff')}${sparkle(22, 96, 6, '#fff')}`;
  return svgDoc(128, 128, kind, defs, body);
}
const ST = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const SYMBOL = {
  upgrade: `<path d="M64,24L98,60L78,60L78,94Q78,100 72,100L56,100Q50,100 50,94L50,60L30,60Z" fill="url(#k4)" ${ST}/>
<path d="M60,34L42,54" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>
<path d="M58,66L58,88" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
${puffyStar(92, 86, 14, 'url(#k0)', 3)}`,
  collection: `<path d="M44,44L84,44L84,52Q96,58 96,76L96,92Q96,104 84,104L44,104Q32,104 32,92L32,76Q32,58 44,52Z" fill="#f4fdff" fill-opacity=".85" ${ST}/>
<rect x="40" y="30" width="48" height="16" rx="6" fill="url(#k0)" ${ST}/>
<circle cx="50" cy="88" r="9" fill="url(#k0)" stroke="${LINE}" stroke-width="2.5"/>
<circle cx="74" cy="90" r="9" fill="url(#k3)" stroke="${LINE}" stroke-width="2.5"/>
<ellipse cx="62" cy="74" rx="11" ry="6" fill="url(#k2)" stroke="${LINE}" stroke-width="2.5"/><ellipse cx="62" cy="80" rx="11" ry="6" fill="url(#k2)" stroke="${LINE}" stroke-width="2.5"/>
${puffyStar(80, 68, 9, 'url(#k4)', 2.5)}
<path d="M40,62Q38,76 40,90" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".9"/>
<path d="M46,34L58,34" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`,
  diary: `<path d="M78,92L78,112L84,106L90,112L90,92Z" fill="url(#k0)" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
<path d="M40,26L90,26Q96,26 96,32L96,94Q96,100 90,100L40,100Q32,100 32,92L32,34Q32,26 40,26Z" fill="url(#k1)" ${ST}/>
<path d="M88,30L88,96" stroke="#fff" stroke-width="5"/><path d="M40,26L40,100" stroke="${LINE}" stroke-width="3"/>
<path d="M66,44A16,16 0 1 0 70,76A12,12 0 1 1 66,44Z" fill="url(#gold)" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
${sparkle(76, 50, 6, '#fff')}${sparkle(54, 82, 4, '#fff7c2')}
<path d="M46,32Q46,60 46,92" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/>`,
  settings: (() => {
    const n = 8, R = 36, r = 27;
    let d = '';
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const pts = [[a0 - 0.2, r], [a0 - 0.13, R], [a0 + 0.13, R], [a0 + 0.2, r]];
      pts.forEach(([a, rr], j) => {
        const x = r1(64 + rr * Math.cos(a)), y = r1(62 + rr * Math.sin(a));
        d += (i === 0 && j === 0 ? 'M' : 'L') + x + ',' + y;
      });
      const a1 = a0 + Math.PI / 4 - 0.2;
      d += `A${r},${r} 0 0 1 ${r1(64 + r * Math.cos(a1))},${r1(62 + r * Math.sin(a1))}`;
    }
    d += 'Z';
    return `<path d="${d}" fill="url(#wg)" ${ST}/>
<circle cx="64" cy="62" r="15" fill="url(#k3)" stroke="${LINE}" stroke-width="3"/>
${puffyStar(64, 62, 9, 'url(#k4)', 2.2)}
<path d="M40,46Q46,36 56,32" stroke="#e0ecff" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  })(),
};

// ---------------- STAR SHOWER ----------------
function starShower() {
  const W = 1200, H = 640;
  // 疑似乱数（再現性のため）
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = ['url(#c4)', 'url(#c0)', 'url(#c2)', 'url(#c3)', 'url(#c1)'];
  let streaks = '';
  for (let i = 0; i < 16; i++) {
    const x = 60 + rnd() * 1080;
    const y = 40 + rnd() * 560;
    const s = 16 + rnd() * 22;
    const len = 90 + rnd() * 140;
    const c = cols[i % cols.length];
    streaks += `<path d="M${r1(x)},${r1(y)}L${r1(x + len * 0.8)},${r1(y - len * 0.6)}" stroke="url(#tail)" stroke-width="${r1(s * 0.9)}" stroke-linecap="round"/>` + puffyStar(r1(x), r1(y), r1(s), c, 2.5);
  }
  let dots = '';
  for (let i = 0; i < 26; i++) dots += sparkle(r1(rnd() * W), r1(rnd() * H), r1(4 + rnd() * 10), i % 3 ? '#fff' : '#fff7c2', 0.95);
  const text = puffyText('スターシャワー！', G900, {
    x0: 600 - (8 * 128) / 2, y: 330, size: 136, gap: 128, prefix: 'c', idp: 'w',
    bounce: [6, -10, 8, -6, 4, -12, 6, -4], rots: [-8, 6, -5, 7, -6, 5, -4, 10],
    outline: 30, white: 18, colorOf: (i) => [0, 4, 2, 3, 1, 0, 4, 2][i],
  });
  const defs = candyGradients('c') + text.defs +
    `<linearGradient id="band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb8d9" stop-opacity="0"/><stop offset=".15" stop-color="#ffc6e3" stop-opacity=".85"/><stop offset=".5" stop-color="#d9c6ff" stop-opacity=".9"/><stop offset=".85" stop-color="#bff3e2" stop-opacity=".85"/><stop offset="1" stop-color="#bff3e2" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="tail" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const body = `<path d="M0,210L1200,150L1200,480L0,540Z" fill="url(#band)"/>
<path d="M0,222L1200,162M0,528L1200,468" stroke="#fff" stroke-width="5" stroke-dasharray="3 14" stroke-linecap="round" opacity=".9"/>
${streaks}${dots}
<g>${text.body}</g>`;
  return svgDoc(W, H, 'スターシャワー', defs, body);
}

// インラインSVGで並べても id が衝突しないようファイル名を接頭辞にする
function uniquifyIds(svg, p) {
  return svg.replace(/id="([^"]+)"/g, `id="${p}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${p}-$1)`).replace(/href="#([^"]+)"/g, `href="#${p}-$1"`);
}

mkdirSync(OUT, { recursive: true });
const files = {
  'logo.svg': logo(),
  'icon_upgrade.svg': badge('upgrade', SYMBOL.upgrade),
  'icon_collection.svg': badge('collection', SYMBOL.collection),
  'icon_diary.svg': badge('diary', SYMBOL.diary),
  'icon_settings.svg': badge('settings', SYMBOL.settings),
  'star_shower.svg': starShower(),
};
for (const [n, svg] of Object.entries(files)) {
  const out = uniquifyIds(svg, n.replace('.svg', '')).replace(/\n\s+/g, '\n');
  writeFileSync(resolve(OUT, n), out);
  console.log(`${n}  ${(out.length / 1024).toFixed(1)}KB`);
}
