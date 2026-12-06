import type { VoiceLine } from './schema';

/**
 * ミルティのボイス（字幕 text / 読み上げ speech）。
 * id は public/assets/voice/<id>.ogg のファイル名になる（英数字と _ のみ。形式 v_<trigger>_<nn>）。
 * speech は音声合成向けにひらがな寄り・記号を整理した表記。
 * minAffection はなかよし度しきい値（src/data/affection.ts と対応）。
 */
export const VOICE_LINES: VoiceLine[] = [
  // ── title ──
  { id: 'v_title_01', trigger: 'title', text: 'ほしくずパレード！ミルティと月のおかしやさん♪', speech: 'ほしくずパレード！ ミルティと、つきの、おかしやさん。', expression: 'joy' },
  { id: 'v_title_02', trigger: 'title', text: 'いらっしゃいませ～！ 今夜もお店、ひらいてます！', speech: 'いらっしゃいませー！ こんやも、おみせ、ひらいてます！', expression: 'smile' },
  { id: 'v_title_03', trigger: 'title', text: 'ねむれない夜は、ソルベールへどうぞ。', speech: 'ねむれないよるは、ソルベールへ、どうぞ。', expression: 'wink', minAffection: 30 },

  // ── start ──
  { id: 'v_start_01', trigger: 'start', text: 'さあ、ゆめコインを落としてみよっ！', speech: 'さあ、ゆめコインを、おとしてみよっ！', expression: 'joy' },
  { id: 'v_start_02', trigger: 'start', text: 'ぽわっと、いっちゃお！', speech: 'ぽわっと、いっちゃお！', expression: 'wink' },
  { id: 'v_start_03', trigger: 'start', text: 'きょうはどんな夢が転がってくるかな？', speech: 'きょうは、どんなゆめが、ころがってくるかな？', expression: 'smile' },

  // ── return（オフライン報酬） ──
  { id: 'v_return_01', trigger: 'return', text: 'おかえりなさい！ ちゃんとお店番してたよ！', speech: 'おかえりなさい！ ちゃんと、おみせばん、してたよ！', expression: 'joy' },
  { id: 'v_return_02', trigger: 'return', text: 'おかえり～。コイン、こんなにたまってたよ！', speech: 'おかえりー。コイン、こんなに、たまってたよ！', expression: 'smile' },
  { id: 'v_return_03', trigger: 'return', text: 'あ、来てくれた。……待ってたんだから。', speech: 'あ、きてくれた。……まってたんだから。', expression: 'shy', minAffection: 30 },
  { id: 'v_return_04', trigger: 'return', text: 'おかえり。今夜も、つづき、きかせてくれる？', speech: 'おかえり。こんやも、つづき、きかせてくれる？', expression: 'smile', minAffection: 100 },

  // ── tap（なかよし度で段階的に） ──
  { id: 'v_tap_01', trigger: 'tap', text: 'ひゃっ！ つ、つつかないで～！', speech: 'ひゃっ！ つ、つつかないでー！', expression: 'surprise' },
  { id: 'v_tap_02', trigger: 'tap', text: 'ミルティです！ 見習いだけど、腕はたしかだよ！', speech: 'ミルティです！ みならいだけど、うではたしかだよ！', expression: 'joy' },
  { id: 'v_tap_03', trigger: 'tap', text: 'マカロン、焼きたてだよ。ひとつどう？', speech: 'マカロン、やきたてだよ。ひとつ、どう？', expression: 'smile' },
  { id: 'v_tap_04', trigger: 'tap', text: 'このつの？ ユニコーンさんとおそろいなの！', speech: 'このつの？ ユニコーンさんと、おそろいなの！', expression: 'wink' },
  { id: 'v_tap_05', trigger: 'tap', text: 'えへへ、ほめられると、すぐ調子にのっちゃう。', speech: 'えへへ、ほめられると、すぐ、ちょうしにのっちゃう。', expression: 'shy' },
  { id: 'v_tap_06', trigger: 'tap', text: 'あっ、エプロンのひもほどけてた！', speech: 'あっ、エプロンのひも、ほどけてた！', expression: 'surprise', minAffection: 5 },
  { id: 'v_tap_07', trigger: 'tap', text: 'ゆめコインはね、だれかが忘れた夢なんだよ。', speech: 'ゆめコインはね、だれかが、わすれた、ゆめなんだよ。', expression: 'normal', minAffection: 5 },
  { id: 'v_tap_08', trigger: 'tap', text: 'あなたのコイン、なんだかあったかいね。', speech: 'あなたのコイン、なんだか、あったかいね。', expression: 'smile', minAffection: 5 },
  { id: 'v_tap_09', trigger: 'tap', text: 'メレンゲさんのパン、ふわふわで飛んでくの。', speech: 'メレンゲさんのパン、ふわふわで、とんでくの。', expression: 'joy', minAffection: 15 },
  { id: 'v_tap_10', trigger: 'tap', text: 'ミルクティー、すき。なんでかな、ほっとするの。', speech: 'ミルクティー、すき。なんでかな、ほっとするの。', expression: 'smile', minAffection: 15 },
  { id: 'v_tap_11', trigger: 'tap', text: 'このリボン？ ないしょ。……たからものなの。', speech: 'このリボン？ ないしょ。……たからものなの。', expression: 'shy', minAffection: 15 },
  { id: 'v_tap_12', trigger: 'tap', text: '月ってね、ずっと欠けたままなんだよ。', speech: 'つきってね、ずっと、かけたままなんだよ。', expression: 'normal', minAffection: 30 },
  { id: 'v_tap_13', trigger: 'tap', text: 'あけぼのの魔女？ こ、こわくないもん。', speech: 'あけぼののまじょ？ こ、こわくないもん。', expression: 'sad', minAffection: 30 },
  { id: 'v_tap_14', trigger: 'tap', text: 'しずく時計の音、なんだか落ちつくんだ。', speech: 'しずくどけいの、おと、なんだか、おちつくんだ。', expression: 'sleepy', minAffection: 30 },
  { id: 'v_tap_15', trigger: 'tap', text: 'ねえ、朝って、どんな色だと思う？', speech: 'ねえ、あさって、どんな、いろだと、おもう？', expression: 'normal', minAffection: 60 },
  { id: 'v_tap_16', trigger: 'tap', text: 'あなたの声、どこかで聞いたことある気がする。', speech: 'あなたのこえ、どこかで、きいたことある、きがする。', expression: 'shy', minAffection: 60 },
  { id: 'v_tap_17', trigger: 'tap', text: '目をとじるとね、ぴっ、ぴって音がするの。', speech: 'めをとじるとね、ぴっ、ぴっ、て、おとがするの。', expression: 'sleepy', minAffection: 60 },
  { id: 'v_tap_18', trigger: 'tap', text: 'スタンプ、あとひとつなの。……だれとの約束だっけ。', speech: 'スタンプ、あとひとつなの。……だれとの、やくそくだっけ。', expression: 'sad', minAffection: 100 },
  { id: 'v_tap_19', trigger: 'tap', text: 'あなたの手首、ちょっとだけ見せて？', speech: 'あなたのてくび、ちょっとだけ、みせて？', expression: 'shy', minAffection: 100 },
  { id: 'v_tap_20', trigger: 'tap', text: 'おはなしのつづき、ずっと待ってたんだよ。', speech: 'おはなしの、つづき、ずっと、まってたんだよ。', expression: 'smile', minAffection: 160 },
  { id: 'v_tap_21', trigger: 'tap', text: '目がさめても、覚えててくれる？', speech: 'めがさめても、おぼえてて、くれる？', expression: 'sad', minAffection: 160 },
  { id: 'v_tap_22', trigger: 'tap', text: 'リボン、ほどいてくれる日、たのしみにしてるね。', speech: 'リボン、ほどいてくれるひ、たのしみに、してるね。', expression: 'smile', minAffection: 250 },
  { id: 'v_tap_23', trigger: 'tap', text: 'だいすきだよ。ずっと、となりにいてくれて。', speech: 'だいすきだよ。ずっと、となりに、いてくれて。', expression: 'shy', minAffection: 250 },

  // ── collectBig ──
  { id: 'v_collectBig_01', trigger: 'collectBig', text: 'わあっ、ざくざく出てきた！', speech: 'わあっ、ざくざく、でてきた！', expression: 'joy' },
  { id: 'v_collectBig_02', trigger: 'collectBig', text: 'すごいすごい！ 夢がいっぱい！', speech: 'すごい、すごい！ ゆめが、いっぱい！', expression: 'surprise' },
  { id: 'v_collectBig_03', trigger: 'collectBig', text: 'えへへ、あなたって天才かも！', speech: 'えへへ、あなたって、てんさいかも！', expression: 'wink', minAffection: 15 },

  // ── feverStart ──
  { id: 'v_feverStart_01', trigger: 'feverStart', text: 'スターシャワー、いっくよ～！', speech: 'スターシャワー、いっくよー！', expression: 'fever' },
  { id: 'v_feverStart_02', trigger: 'feverStart', text: 'ぽわっと、いっちゃお！ ほしふる夜だよ！', speech: 'ぽわっと、いっちゃお！ ほしふる、よるだよ！', expression: 'fever' },
  { id: 'v_feverStart_03', trigger: 'feverStart', text: 'いっしょにいこ！ 星ぜんぶ、ふらせちゃお！', speech: 'いっしょに、いこ！ ほし、ぜんぶ、ふらせちゃお！', expression: 'fever', minAffection: 60 },

  // ── feverEnd ──
  { id: 'v_feverEnd_01', trigger: 'feverEnd', text: 'ふぅ～、きらきらだったね！', speech: 'ふうー、きらきら、だったね！', expression: 'smile' },
  { id: 'v_feverEnd_02', trigger: 'feverEnd', text: 'ほしくず、おそうじしなきゃ……。', speech: 'ほしくず、おそうじ、しなきゃ。', expression: 'sleepy' },
  { id: 'v_feverEnd_03', trigger: 'feverEnd', text: 'ちょっとだけ、ねむくなっちゃった……。', speech: 'ちょっとだけ、ねむく、なっちゃった。', expression: 'sleepy', minAffection: 30 },

  // ── jackpot ──
  { id: 'v_jackpot_01', trigger: 'jackpot', text: 'ジャックポット！？ お、おみせがあふれちゃう！', speech: 'ジャックポット！？ お、おみせが、あふれちゃう！', expression: 'surprise' },
  { id: 'v_jackpot_02', trigger: 'jackpot', text: 'やったぁ！ 星がぜんぶ味方したね！', speech: 'やったあ！ ほしが、ぜんぶ、みかたしたね！', expression: 'joy' },
  { id: 'v_jackpot_03', trigger: 'jackpot', text: 'こんなの、ノエル爺にもじまんできちゃう！', speech: 'こんなの、ノエルじいにも、じまんできちゃう！', expression: 'fever', minAffection: 30 },

  // ── roulette ──
  { id: 'v_roulette_01', trigger: 'roulette', text: 'ほしうらない、スタート！', speech: 'ほしうらない、スタート！', expression: 'joy' },
  { id: 'v_roulette_02', trigger: 'roulette', text: 'どの星にとまるかな？ どきどき……！', speech: 'どのほしに、とまるかな？ どきどき。', expression: 'surprise' },
  { id: 'v_roulette_03', trigger: 'roulette', text: 'えいっ！ いいの来ますように！', speech: 'えいっ！ いいの、きますように！', expression: 'wink' },

  // ── upgrade ──
  { id: 'v_upgrade_01', trigger: 'upgrade', text: 'パワーアップ！ プッシャーさん、ごきげんだよ！', speech: 'パワーアップ！ プッシャーさん、ごきげんだよ！', expression: 'joy' },
  { id: 'v_upgrade_02', trigger: 'upgrade', text: 'ありがとう！ お店がまたひとつ、ゆめかわに！', speech: 'ありがとう！ おみせが、またひとつ、ゆめかわに！', expression: 'smile' },
  { id: 'v_upgrade_03', trigger: 'upgrade', text: 'ふふ、ふたりのお店、どんどん育ってくね。', speech: 'ふふ、ふたりのおみせ、どんどん、そだってくね。', expression: 'shy', minAffection: 60 },

  // ── newItem ──
  { id: 'v_newItem_01', trigger: 'newItem', text: 'あっ、はじめて見るのが出てきた！', speech: 'あっ、はじめてみるのが、でてきた！', expression: 'surprise' },
  { id: 'v_newItem_02', trigger: 'newItem', text: 'コレクションに、しまっておくね！', speech: 'コレクションに、しまっておくね！', expression: 'smile' },
  { id: 'v_newItem_03', trigger: 'newItem', text: 'これ……なんだか、なつかしい。', speech: 'これ……なんだか、なつかしい。', expression: 'sad', minAffection: 30 },

  // ── diary ──
  { id: 'v_diary_01', trigger: 'diary', text: 'わわっ、日記は読んじゃだめ～！', speech: 'わわっ、にっきは、よんじゃ、だめー！', expression: 'surprise' },
  { id: 'v_diary_02', trigger: 'diary', text: 'あれ？ こんなこと、書いたっけ……。', speech: 'あれ？ こんなこと、かいたっけ。', expression: 'normal' },
  { id: 'v_diary_03', trigger: 'diary', text: 'あなたになら、読まれてもいいかな。', speech: 'あなたになら、よまれても、いいかな。', expression: 'shy', minAffection: 60 },

  // ── idle ──
  { id: 'v_idle_01', trigger: 'idle', text: 'ふぁ……ちょっとうとうとしちゃった。', speech: 'ふあ……ちょっと、うとうと、しちゃった。', expression: 'sleepy' },
  { id: 'v_idle_02', trigger: 'idle', text: 'るんるん♪ マカロン、なにいろにしよっかな。', speech: 'るんるん。マカロン、なにいろに、しよっかな。', expression: 'smile' },
  { id: 'v_idle_03', trigger: 'idle', text: 'ねえ、ねむっちゃった？ ……おやすみ。', speech: 'ねえ、ねむっちゃった？ ……おやすみ。', expression: 'sleepy', minAffection: 15 },
  { id: 'v_idle_04', trigger: 'idle', text: 'ぴっ、ぴっ……あ、ううん、なんでもない。', speech: 'ぴっ、ぴっ……あ、ううん、なんでもない。', expression: 'sad', minAffection: 60 },

  // ── empty（コイン切れ→おまけ補充） ──
  { id: 'v_empty_01', trigger: 'empty', text: 'コインなくなっちゃった？ はい、おまけ！', speech: 'コイン、なくなっちゃった？ はい、おまけ！', expression: 'wink' },
  { id: 'v_empty_02', trigger: 'empty', text: 'だいじょうぶ、ミルティのとっておき、あげる！', speech: 'だいじょうぶ。ミルティの、とっておき、あげる！', expression: 'smile' },
  { id: 'v_empty_03', trigger: 'empty', text: 'あなたには、いつもおまけしちゃうんだから。', speech: 'あなたには、いつも、おまけ、しちゃうんだから。', expression: 'shy', minAffection: 30 },

  // ── rebirth（月の満ち欠け） ──
  { id: 'v_rebirth_01', trigger: 'rebirth', text: 'お月さまが、すこしだけ満ちたよ！', speech: 'おつきさまが、すこしだけ、みちたよ！', expression: 'joy' },
  { id: 'v_rebirth_02', trigger: 'rebirth', text: 'カレンダーがめくれた……！ はじめてだよ。', speech: 'カレンダーが、めくれた！ はじめてだよ。', expression: 'surprise' },
  { id: 'v_rebirth_03', trigger: 'rebirth', text: '月が満ちたら、なにか思い出せそうな気がする。', speech: 'つきが、みちたら、なにか、おもいだせそうな、きがする。', expression: 'normal', minAffection: 60 },
  { id: 'v_rebirth_04', trigger: 'rebirth', text: 'もうすぐ、まんまるだね。……いっしょにいてね。', speech: 'もうすぐ、まんまるだね。……いっしょに、いてね。', expression: 'shy', minAffection: 160 },

  // ── affectionUp ──
  { id: 'v_affectionUp_01', trigger: 'affectionUp', text: 'ハートコイン！ えへへ、うれしいな。', speech: 'ハートコイン！ えへへ、うれしいな。', expression: 'shy' },
  { id: 'v_affectionUp_02', trigger: 'affectionUp', text: 'もっとなかよくなれた気がする！', speech: 'もっと、なかよく、なれた、きがする！', expression: 'joy' },
  { id: 'v_affectionUp_03', trigger: 'affectionUp', text: 'あなたといると、胸のおくがぽわってするの。', speech: 'あなたといると、むねのおくが、ぽわって、するの。', expression: 'shy', minAffection: 60 },
  { id: 'v_affectionUp_04', trigger: 'affectionUp', text: 'もう、ぜったい忘れないよ。あなたのこと。', speech: 'もう、ぜったい、わすれないよ。あなたのこと。', expression: 'smile', minAffection: 160 },
];
