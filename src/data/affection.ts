/**
 * なかよし度のレベル名（第2イテレーション：ハートコイン1枚 = 0.25。docs/BALANCE.md の累計表に合わせて
 * しきい値を伸ばした。目安：5≒12分 / 20≒28分 / 60≒55分 / 250≒2時間 / 1500≒4時間 / 5000≒7時間 / 12000≒13時間）。
 * threshold 昇順。現在値以下で最大の threshold のものが現在レベル。
 * VOICE_LINES の minAffection もこの区切りに合わせている。
 */
export const AFFECTION_LEVELS: { threshold: number; name: string }[] = [
  { threshold: 0, name: 'はじめまして' },
  { threshold: 5, name: 'おとくいさま' },
  { threshold: 20, name: 'ともだち' },
  { threshold: 60, name: 'なかよし' },
  { threshold: 250, name: 'しんゆう' },
  { threshold: 1500, name: 'ひみつをわけあう仲' },
  { threshold: 5000, name: 'リボンでむすばれた仲' },
  { threshold: 12000, name: 'おはようを言いたいひと' },
];
