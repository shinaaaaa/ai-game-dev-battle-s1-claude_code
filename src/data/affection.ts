/**
 * なかよし度のレベル名（ハートコイン1枚 = 1 を想定）。
 * threshold 昇順。現在値以下で最大の threshold のものが現在レベル。
 * VOICE_LINES の minAffection もこの区切りに合わせている。
 */
export const AFFECTION_LEVELS: { threshold: number; name: string }[] = [
  { threshold: 0, name: 'はじめまして' },
  { threshold: 5, name: 'おとくいさま' },
  { threshold: 15, name: 'ともだち' },
  { threshold: 30, name: 'なかよし' },
  { threshold: 60, name: 'しんゆう' },
  { threshold: 100, name: 'ひみつをわけあう仲' },
  { threshold: 160, name: 'リボンでむすばれた仲' },
  { threshold: 250, name: 'おはようを言いたいひと' },
];
