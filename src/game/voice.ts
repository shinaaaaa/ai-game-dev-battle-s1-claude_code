import type { Expression, VoiceLine, VoiceTrigger } from '../data/schema';

/** すぐに喋ってよいトリガー（クールダウンを無視） */
export const VOICE_PRIORITY: ReadonlySet<VoiceTrigger> = new Set<VoiceTrigger>([
  'tap', 'title', 'start', 'return', 'rebirth', 'jackpot', 'feverStart',
]);

/** 通常トリガーのクールダウン */
export const VOICE_COOLDOWN_MS = 7000;

/**
 * VOICE_LINES から状況に合うセリフを重み付き抽選。
 * minAffection は「なかよし度レベル」と比較する。直前と同じ行はなるべく避ける。
 */
export function pickVoiceLine(
  lines: readonly VoiceLine[],
  trigger: VoiceTrigger,
  affectionLevel: number,
  lastId: string | null = null,
  rng: () => number = Math.random,
): VoiceLine | null {
  let cands = lines.filter((l) => l.trigger === trigger && (l.minAffection ?? 0) <= affectionLevel);
  if (cands.length > 1 && lastId) cands = cands.filter((l) => l.id !== lastId);
  if (cands.length === 0) return null;
  // なかよし度が高いほど、条件の高いセリフが出やすい（minAffection 分だけ重みを少し上乗せ）
  const weightOf = (l: VoiceLine) => (l.weight ?? 1) * (1 + 0.15 * (l.minAffection ?? 0));
  const total = cands.reduce((a, l) => a + weightOf(l), 0);
  let r = rng() * total;
  for (const l of cands) {
    if ((r -= weightOf(l)) < 0) return l;
  }
  return cands[cands.length - 1];
}

/**
 * データ未投入時のフォールバック字幕（ボイスファイルなし）。
 * シナリオデータに該当トリガーのセリフがあればそちらが優先される。
 */
export const FALLBACK_LINES: Partial<Record<VoiceTrigger, Array<{ text: string; expression: Expression }>>> = {
  start: [{ text: 'いらっしゃいませ！ ぽわっと、いっちゃお！', expression: 'smile' }],
  return: [{ text: 'おかえりなさい！ るすのあいだ、コインあつめておいたよ♪', expression: 'joy' }],
  empty: [{ text: 'コインがなくなっちゃった？ ミルティのおまけ、どうぞ！', expression: 'wink' }],
  feverStart: [{ text: 'スターシャワー、はじまるよ～！', expression: 'fever' }],
  jackpot: [{ text: 'じゃ、ジャックポット！？ すごいすごい！', expression: 'surprise' }],
  rebirth: [{ text: '月がまたひとつ満ちたね。……つぎの夜も、いっしょにいてくれる？', expression: 'shy' }],
  tap: [
    { text: 'なあに？ ミルティになにかご用？', expression: 'smile' },
    { text: 'えへへ、くすぐったいよ～', expression: 'shy' },
  ],
};
