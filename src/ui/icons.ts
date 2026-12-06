/** UI用のインラインSVGアイコン（外部素材なし・自作） */

const svg = (body: string, vb = '0 0 48 48') =>
  `<svg viewBox="${vb}" aria-hidden="true" focusable="false" class="svg-ico">${body}</svg>`;

export const ICONS = {
  coin: svg(
    `<defs><radialGradient id="gc" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fffbe0"/><stop offset=".55" stop-color="#ffe27a"/><stop offset="1" stop-color="#ffb56b"/></radialGradient></defs>
     <circle cx="24" cy="24" r="20" fill="url(#gc)" stroke="#fff" stroke-width="3"/>
     <circle cx="24" cy="24" r="14" fill="none" stroke="#fff6c0" stroke-width="2" stroke-dasharray="3 3"/>
     <path d="M24 13l3 7 7.5.6-5.7 4.9 1.8 7.3L24 29l-6.6 3.8 1.8-7.3-5.7-4.9L21 20z" fill="#fff" stroke="#ffb0cf" stroke-width="1.5" stroke-linejoin="round"/>`,
  ),
  /** スターシュガー（こんぺいとう） */
  sugar: svg(
    `<defs><radialGradient id="gsu" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#ffd3ec"/><stop offset="1" stop-color="#b9a4ff"/></radialGradient></defs>
     <path d="M24 3.5c2.6 0 3.4 6.6 5.6 7.6 2.3 1 7.6-3 9.4-1.2 1.8 1.8-2.2 7.1-1.2 9.4 1 2.2 7.6 3 7.6 5.6s-6.6 3.4-7.6 5.6c-1 2.3 3 7.6 1.2 9.4-1.8 1.8-7.1-2.2-9.4-1.2-2.2 1-3 7.6-5.6 7.6s-3.4-6.6-5.6-7.6c-2.3-1-7.6 3-9.4 1.2-1.8-1.8 2.2-7.1 1.2-9.4-1-2.2-7.6-3-7.6-5.6s6.6-3.4 7.6-5.6c1-2.3-3-7.6-1.2-9.4 1.8-1.8 7.1 2.2 9.4 1.2 2.2-1 3-7.6 5.6-7.6z" fill="url(#gsu)" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/>
     <ellipse cx="18" cy="17" rx="4.5" ry="3" fill="#fff" opacity=".85" transform="rotate(-35 18 17)"/>
     <circle cx="30" cy="31" r="1.6" fill="#fff" opacity=".8"/>`,
  ),
  /** おねがいごと（ミッション）：流れ星と短冊 */
  wish: svg(
    `<path d="M15 10h18v28l-9-5-9 5z" fill="#b8dcff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
     <path d="M19 17h10M19 22h10M19 27h6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
     <path d="M37 3l2.2 5 5.3.5-4 3.5 1.2 5.2L37 14.5l-4.7 2.7 1.2-5.2-4-3.5 5.3-.5z" fill="#fff3a8" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
     <path d="M6 30c3-2 5-6 6-10" stroke="#ffb7d5" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
  ),
  /** きせかえ：ハンガーとリボン */
  dress: svg(
    `<path d="M17 9l7 6 7-6 6 5-4 6h-2l3 22H13l3-22h-2l-4-6z" fill="#ffc6e0" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
     <path d="M16 30h16" stroke="#fff" stroke-width="2.4" stroke-dasharray="2 3"/>
     <path d="M24 17c-3-4-8-3-6 0 1 1 4 1 6 0zm0 0c3-4 8-3 6 0-1 1-4 1-6 0z" fill="#c9b6ff" stroke="#fff" stroke-width="1.6"/>`,
  ),
  shard: svg(
    `<defs><linearGradient id="gs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8f7ff"/><stop offset=".5" stop-color="#c9b6ff"/><stop offset="1" stop-color="#9fd8ff"/></linearGradient></defs>
     <path d="M30 5a19 19 0 1 0 13 30A16 16 0 1 1 30 5z" fill="url(#gs)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
     <circle cx="17" cy="20" r="2" fill="#fff"/><circle cx="22" cy="31" r="1.4" fill="#fff"/>`,
  ),
  wand: svg(
    `<path d="M10 40L30 20" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M10 40L30 20" stroke="#c9b6ff" stroke-width="4" stroke-linecap="round"/>
     <path d="M33 5l3 7 7 .6-5.4 4.6 1.7 7L33 20.6 26.7 24l1.7-7L23 12.6l7-.6z" fill="#fff3a8" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
     <circle cx="14" cy="14" r="2" fill="#fff"/><circle cx="40" cy="32" r="2.2" fill="#fff"/>`,
  ),
  box: svg(
    `<rect x="7" y="19" width="34" height="22" rx="5" fill="#ffd1e6" stroke="#fff" stroke-width="3"/>
     <rect x="5" y="13" width="38" height="9" rx="4" fill="#ffb7d5" stroke="#fff" stroke-width="3"/>
     <rect x="21" y="13" width="6" height="28" fill="#c9b6ff"/>
     <path d="M24 13c-4-8-13-6-9-1 2 2 6 1 9 1zm0 0c4-8 13-6 9-1-2 2-6 1-9 1z" fill="#c9b6ff" stroke="#fff" stroke-width="2"/>`,
  ),
  book: svg(
    `<path d="M24 12c-6-4-13-4-18-2v28c5-2 12-2 18 2 6-4 13-4 18-2V10c-5-2-12-2-18 2z" fill="#fff" stroke="#c9b6ff" stroke-width="3" stroke-linejoin="round"/>
     <path d="M24 12v28" stroke="#c9b6ff" stroke-width="3"/>
     <path d="M11 18h8M11 24h8M29 18h8M29 24h8" stroke="#ffb7d5" stroke-width="2.4" stroke-linecap="round"/>
     <path d="M34 4v12l3-2 3 2V4" fill="#ff8cc0"/>`,
  ),
  heart: svg(
    `<path d="M24 41C8 30 4 21 8 13c4-7 12-7 16 0 4-7 12-7 16 0 4 8 0 17-16 28z" fill="#ff9cc8" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
     <ellipse cx="15" cy="17" rx="3.5" ry="2.4" fill="#fff" opacity=".8" transform="rotate(-30 15 17)"/>`,
  ),
  gear: svg(
    `<path d="M24 6l3.4 4.6 5.6-1.4.8 5.7 5.2 2.5-2.5 5.2L40 28l-5.2 2.5-.8 5.7-5.6-1.4L24 39.4l-3.4-4.6-5.6 1.4-.8-5.7L9 28l2.5-5.2L9 17.4l5.2-2.5.8-5.7 5.6 1.4z" fill="#b5f0e0" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
     <circle cx="24" cy="23" r="6" fill="#fff"/>`,
  ),
  lock: svg(
    `<rect x="11" y="21" width="26" height="20" rx="6" fill="#c9b6ff" stroke="#fff" stroke-width="3"/>
     <path d="M16 21v-5a8 8 0 0 1 16 0v5" fill="none" stroke="#c9b6ff" stroke-width="5"/>
     <circle cx="24" cy="30" r="3" fill="#fff"/>`,
  ),
  moon: svg(
    `<path d="M30 6a18 18 0 1 0 12 28A15 15 0 1 1 30 6z" fill="#fff3a8" stroke="#fff" stroke-width="3"/>`,
  ),
  close: svg(`<path d="M14 14l20 20M34 14L14 34" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>`),
  star: svg(
    `<path d="M24 4l5.6 12.2 13.3 1.4-10 9 2.8 13.1L24 33l-11.7 6.7 2.8-13.1-10-9 13.3-1.4z" fill="#fff3a8" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`,
  ),
};
