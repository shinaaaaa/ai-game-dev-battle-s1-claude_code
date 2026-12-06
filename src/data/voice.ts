import type { VoiceLine } from './schema';

/**
 * ミルティのボイス（字幕 text / 読み上げ speech）。
 * id は public/assets/voice/<id>.ogg のファイル名になる（英数字と _ のみ。形式 v_<trigger>_<nn>）。
 * minAffection はなかよし度しきい値（src/data/affection.ts と対応）。
 *
 * ■ speech の書き方（第2イテレーションで全面見直し。「生成音声っぽさ」を減らす）
 * - 1フレーズ（読点・句点・！・？で区切った単位）は 10〜15 拍程度。20 拍を超えない（tests/data で検査）。
 * - 読点を打ちすぎない。意味のまとまり（アクセント句 2〜3 個）ごとに区切る。
 * - 読みが一意な漢字は残す（アクセント推定が安定する）。誤読しやすい語だけ かなにする
 *   （例：月→つき、角→つの、爺→じい、今夜→こんや、お店→おみせ）。
 * - 「～」「♪」「！？」「……」は使わない。間は「、」「。」で表す。
 */
export const VOICE_LINES: VoiceLine[] = [
  // ── title ──
  { id: 'v_title_01', trigger: 'title', text: 'ほしくずパレード！ミルティと月のおかしやさん♪', speech: 'ほしくずパレード！ ミルティと、つきのおかしやさん。', expression: 'joy' },
  { id: 'v_title_02', trigger: 'title', text: 'いらっしゃいませ～！ 今夜もお店、ひらいてます！', speech: 'いらっしゃいませ！ こんやも、おみせ、ひらいてます。', expression: 'smile' },
  { id: 'v_title_03', trigger: 'title', text: 'ねむれない夜は、ソルベールへどうぞ。', speech: '眠れない夜は、ソルベールへどうぞ。', expression: 'wink', minAffection: 60 },

  // ── start ──
  { id: 'v_start_01', trigger: 'start', text: 'さあ、ゆめコインを落としてみよっ！', speech: 'さあ、ゆめコインを、落としてみよっ！', expression: 'joy' },
  { id: 'v_start_02', trigger: 'start', text: 'ぽわっと、いっちゃお！', speech: 'ぽわっと、いっちゃお！', expression: 'wink' },
  { id: 'v_start_03', trigger: 'start', text: 'きょうはどんな夢が転がってくるかな？', speech: 'きょうは、どんな夢が、転がってくるかな？', expression: 'smile' },

  // ── return（オフライン報酬） ──
  { id: 'v_return_01', trigger: 'return', text: 'おかえりなさい！ ちゃんとお店番してたよ！', speech: 'おかえりなさい！ ちゃんと、おみせばんしてたよ。', expression: 'joy' },
  { id: 'v_return_02', trigger: 'return', text: 'おかえり～。コイン、こんなにたまってたよ！', speech: 'おかえり。コイン、こんなにたまってたよ！', expression: 'smile' },
  { id: 'v_return_03', trigger: 'return', text: 'あ、来てくれた。……待ってたんだから。', speech: 'あ、来てくれた。待ってたんだから。', expression: 'shy', minAffection: 60 },
  { id: 'v_return_04', trigger: 'return', text: 'おかえり。今夜も、つづき、きかせてくれる？', speech: 'おかえり。こんやも、つづき、聞かせてくれる？', expression: 'smile', minAffection: 1500 },

  // ── tap（なかよし度で段階的に） ──
  { id: 'v_tap_01', trigger: 'tap', text: 'ひゃっ！ つ、つつかないで～！', speech: 'ひゃっ！ つ、つつかないで！', expression: 'surprise' },
  { id: 'v_tap_02', trigger: 'tap', text: 'ミルティです！ 見習いだけど、腕はたしかだよ！', speech: 'ミルティです！ 見習いだけど、腕はたしかだよ。', expression: 'joy' },
  { id: 'v_tap_03', trigger: 'tap', text: 'マカロン、焼きたてだよ。ひとつどう？', speech: 'マカロン、焼きたてだよ。ひとつ、どう？', expression: 'smile' },
  { id: 'v_tap_04', trigger: 'tap', text: 'このつの？ ユニコーンさんとおそろいなの！', speech: 'このつの？ ユニコーンさんと、おそろいなの。', expression: 'wink' },
  { id: 'v_tap_05', trigger: 'tap', text: 'えへへ、ほめられると、すぐ調子にのっちゃう。', speech: 'えへへ。ほめられると、すぐ、調子にのっちゃう。', expression: 'shy' },
  { id: 'v_tap_06', trigger: 'tap', text: 'あっ、エプロンのひもほどけてた！', speech: 'あっ。エプロンのひも、ほどけてた！', expression: 'surprise', minAffection: 5 },
  { id: 'v_tap_07', trigger: 'tap', text: 'ゆめコインはね、だれかが忘れた夢なんだよ。', speech: 'ゆめコインはね、だれかが忘れた、夢なんだよ。', expression: 'normal', minAffection: 5 },
  { id: 'v_tap_08', trigger: 'tap', text: 'あなたのコイン、なんだかあったかいね。', speech: 'あなたのコイン、なんだか、あったかいね。', expression: 'smile', minAffection: 5 },
  { id: 'v_tap_09', trigger: 'tap', text: 'メレンゲさんのパン、ふわふわで飛んでくの。', speech: 'メレンゲさんのパン、ふわふわで、飛んでくの。', expression: 'joy', minAffection: 20 },
  { id: 'v_tap_10', trigger: 'tap', text: 'ミルクティー、すき。なんでかな、ほっとするの。', speech: 'ミルクティー、すき。なんでかな、ほっとするの。', expression: 'smile', minAffection: 20 },
  { id: 'v_tap_11', trigger: 'tap', text: 'このリボン？ ないしょ。……たからものなの。', speech: 'このリボン？ ないしょ。たからものなの。', expression: 'shy', minAffection: 20 },
  { id: 'v_tap_12', trigger: 'tap', text: '月ってね、ずっと欠けたままなんだよ。', speech: 'つきってね、ずっと、欠けたままなんだよ。', expression: 'normal', minAffection: 60 },
  { id: 'v_tap_13', trigger: 'tap', text: 'あけぼのの魔女？ こ、こわくないもん。', speech: 'あけぼのの魔女？ こ、こわくないもん。', expression: 'sad', minAffection: 60 },
  { id: 'v_tap_14', trigger: 'tap', text: 'しずく時計の音、なんだか落ちつくんだ。', speech: 'しずくどけいの音、なんだか、落ちつくんだ。', expression: 'sleepy', minAffection: 60 },
  { id: 'v_tap_15', trigger: 'tap', text: 'ねえ、朝って、どんな色だと思う？', speech: 'ねえ。朝って、どんな色だと思う？', expression: 'normal', minAffection: 250 },
  { id: 'v_tap_16', trigger: 'tap', text: 'あなたの声、どこかで聞いたことある気がする。', speech: 'あなたの声、どこかで、聞いたことある気がする。', expression: 'shy', minAffection: 250 },
  { id: 'v_tap_17', trigger: 'tap', text: '目をとじるとね、ぴっ、ぴって音がするの。', speech: '目をとじるとね、ぴっ、ぴっ、て、音がするの。', expression: 'sleepy', minAffection: 250 },
  { id: 'v_tap_18', trigger: 'tap', text: 'スタンプ、あとひとつなの。……だれとの約束だっけ。', speech: 'スタンプ、あとひとつなの。だれとの約束だっけ。', expression: 'sad', minAffection: 1500 },
  { id: 'v_tap_19', trigger: 'tap', text: 'あなたの手首、ちょっとだけ見せて？', speech: 'あなたの手首、ちょっとだけ、見せて？', expression: 'shy', minAffection: 1500 },
  { id: 'v_tap_20', trigger: 'tap', text: 'おはなしのつづき、ずっと待ってたんだよ。', speech: 'おはなしのつづき、ずっと、待ってたんだよ。', expression: 'smile', minAffection: 5000 },
  { id: 'v_tap_21', trigger: 'tap', text: '目がさめても、覚えててくれる？', speech: '目がさめても、覚えててくれる？', expression: 'sad', minAffection: 5000 },
  { id: 'v_tap_22', trigger: 'tap', text: 'リボン、ほどいてくれる日、たのしみにしてるね。', speech: 'リボン、ほどいてくれる日、たのしみにしてるね。', expression: 'smile', minAffection: 12000 },
  { id: 'v_tap_23', trigger: 'tap', text: 'だいすきだよ。ずっと、となりにいてくれて。', speech: 'だいすきだよ。ずっと、となりに、いてくれて。', expression: 'shy', minAffection: 12000 },

  // ── collectBig ──
  { id: 'v_collectBig_01', trigger: 'collectBig', text: 'わあっ、ざくざく出てきた！', speech: 'わあっ、ざくざく出てきた！', expression: 'joy' },
  { id: 'v_collectBig_02', trigger: 'collectBig', text: 'すごいすごい！ 夢がいっぱい！', speech: 'すごい、すごい！ 夢が、いっぱい！', expression: 'surprise' },
  { id: 'v_collectBig_03', trigger: 'collectBig', text: 'えへへ、あなたって天才かも！', speech: 'えへへ。あなたって、天才かも！', expression: 'wink', minAffection: 20 },

  // ── feverStart ──
  { id: 'v_feverStart_01', trigger: 'feverStart', text: 'スターシャワー、いっくよ～！', speech: 'スターシャワー、いっくよ！', expression: 'fever' },
  { id: 'v_feverStart_02', trigger: 'feverStart', text: 'ぽわっと、いっちゃお！ ほしふる夜だよ！', speech: 'ぽわっと、いっちゃお！ 星ふる夜だよ。', expression: 'fever' },
  { id: 'v_feverStart_03', trigger: 'feverStart', text: 'いっしょにいこ！ 星ぜんぶ、ふらせちゃお！', speech: 'いっしょにいこ！ 星ぜんぶ、ふらせちゃお！', expression: 'fever', minAffection: 250 },

  // ── feverEnd ──
  { id: 'v_feverEnd_01', trigger: 'feverEnd', text: 'ふぅ～、きらきらだったね！', speech: 'ふう。きらきら、だったね。', expression: 'smile' },
  { id: 'v_feverEnd_02', trigger: 'feverEnd', text: 'ほしくず、おそうじしなきゃ……。', speech: 'ほしくず、おそうじしなきゃ。', expression: 'sleepy' },
  { id: 'v_feverEnd_03', trigger: 'feverEnd', text: 'ちょっとだけ、ねむくなっちゃった……。', speech: 'ちょっとだけ、眠くなっちゃった。', expression: 'sleepy', minAffection: 60 },

  // ── jackpot（ムーンジャックポット） ──
  { id: 'v_jackpot_01', trigger: 'jackpot', text: 'ジャックポット！？ お、おみせがあふれちゃう！', speech: 'ジャックポット！ お、おみせが、あふれちゃう！', expression: 'surprise' },
  { id: 'v_jackpot_02', trigger: 'jackpot', text: 'やったぁ！ 星がぜんぶ味方したね！', speech: 'やったあ！ 星がぜんぶ、味方したね！', expression: 'joy' },
  { id: 'v_jackpot_03', trigger: 'jackpot', text: 'こんなの、ノエル爺にもじまんできちゃう！', speech: 'こんなの、ノエルじいにも、じまんできちゃう！', expression: 'fever', minAffection: 60 },
  { id: 'v_jackpot_04', trigger: 'jackpot', text: 'ムーンジャックポット！ 月がないちゃった！', speech: 'ムーンジャックポット！ つきが、泣いちゃった！', expression: 'fever' },
  { id: 'v_jackpot_05', trigger: 'jackpot', text: 'コインのなみだが、ざあざあ降ってくるよ！', speech: 'コインのなみだが、ざあざあ降ってくるよ！', expression: 'surprise' },
  { id: 'v_jackpot_06', trigger: 'jackpot', text: '月のなみだ、あったかい。……うれしなみだだね。', speech: 'つきのなみだ、あったかい。うれしなみだだね。', expression: 'shy', minAffection: 1500 },

  // ── roulette ──
  { id: 'v_roulette_01', trigger: 'roulette', text: 'ほしうらない、スタート！', speech: 'ほしうらない、スタート！', expression: 'joy' },
  { id: 'v_roulette_02', trigger: 'roulette', text: 'どの星にとまるかな？ どきどき……！', speech: 'どの星に、とまるかな？ どきどき。', expression: 'surprise' },
  { id: 'v_roulette_03', trigger: 'roulette', text: 'えいっ！ いいの来ますように！', speech: 'えいっ！ いいの、来ますように。', expression: 'wink' },

  // ── upgrade ──
  { id: 'v_upgrade_01', trigger: 'upgrade', text: 'パワーアップ！ プッシャーさん、ごきげんだよ！', speech: 'パワーアップ！ プッシャーさん、ごきげんだよ。', expression: 'joy' },
  { id: 'v_upgrade_02', trigger: 'upgrade', text: 'ありがとう！ お店がまたひとつ、ゆめかわに！', speech: 'ありがとう！ おみせがまたひとつ、ゆめかわに。', expression: 'smile' },
  { id: 'v_upgrade_03', trigger: 'upgrade', text: 'ふふ、ふたりのお店、どんどん育ってくね。', speech: 'ふふ。ふたりのおみせ、どんどん育ってくね。', expression: 'shy', minAffection: 250 },

  // ── newItem ──
  { id: 'v_newItem_01', trigger: 'newItem', text: 'あっ、はじめて見るのが出てきた！', speech: 'あっ。はじめて見るのが、出てきた！', expression: 'surprise' },
  { id: 'v_newItem_02', trigger: 'newItem', text: 'コレクションに、しまっておくね！', speech: 'コレクションに、しまっておくね。', expression: 'smile' },
  { id: 'v_newItem_03', trigger: 'newItem', text: 'これ……なんだか、なつかしい。', speech: 'これ、なんだか、なつかしい。', expression: 'sad', minAffection: 60 },

  // ── diary ──
  { id: 'v_diary_01', trigger: 'diary', text: 'わわっ、日記は読んじゃだめ～！', speech: 'わわっ。日記は、読んじゃだめ！', expression: 'surprise' },
  { id: 'v_diary_02', trigger: 'diary', text: 'あれ？ こんなこと、書いたっけ……。', speech: 'あれ？ こんなこと、書いたっけ。', expression: 'normal' },
  { id: 'v_diary_03', trigger: 'diary', text: 'あなたになら、読まれてもいいかな。', speech: 'あなたになら、読まれてもいいかな。', expression: 'shy', minAffection: 250 },

  // ── idle ──
  { id: 'v_idle_01', trigger: 'idle', text: 'ふぁ……ちょっとうとうとしちゃった。', speech: 'ふあ。ちょっと、うとうとしちゃった。', expression: 'sleepy' },
  { id: 'v_idle_02', trigger: 'idle', text: 'るんるん♪ マカロン、なにいろにしよっかな。', speech: 'るんるん。マカロン、なにいろにしよっかな。', expression: 'smile' },
  { id: 'v_idle_03', trigger: 'idle', text: 'ねえ、ねむっちゃった？ ……おやすみ。', speech: 'ねえ、眠っちゃった？ おやすみ。', expression: 'sleepy', minAffection: 20 },
  { id: 'v_idle_04', trigger: 'idle', text: 'ぴっ、ぴっ……あ、ううん、なんでもない。', speech: 'ぴっ、ぴっ。あ、ううん。なんでもない。', expression: 'sad', minAffection: 250 },

  // ── empty（コイン切れ→おまけ補充） ──
  { id: 'v_empty_01', trigger: 'empty', text: 'コインなくなっちゃった？ はい、おまけ！', speech: 'コイン、なくなっちゃった？ はい、おまけ！', expression: 'wink' },
  { id: 'v_empty_02', trigger: 'empty', text: 'だいじょうぶ、ミルティのとっておき、あげる！', speech: 'だいじょうぶ。ミルティのとっておき、あげる！', expression: 'smile' },
  { id: 'v_empty_03', trigger: 'empty', text: 'あなたには、いつもおまけしちゃうんだから。', speech: 'あなたには、いつも、おまけしちゃうんだから。', expression: 'shy', minAffection: 60 },

  // ── rebirth（月の満ち欠け） ──
  { id: 'v_rebirth_01', trigger: 'rebirth', text: 'お月さまが、すこしだけ満ちたよ！', speech: 'おつきさまが、すこしだけ、満ちたよ！', expression: 'joy' },
  { id: 'v_rebirth_02', trigger: 'rebirth', text: 'カレンダーがめくれた……！ はじめてだよ。', speech: 'カレンダーが、めくれた！ はじめてだよ。', expression: 'surprise' },
  { id: 'v_rebirth_03', trigger: 'rebirth', text: '月が満ちたら、なにか思い出せそうな気がする。', speech: 'つきが満ちたら、なにか、思い出せそうな気がする。', expression: 'normal', minAffection: 250 },
  { id: 'v_rebirth_04', trigger: 'rebirth', text: 'もうすぐ、まんまるだね。……いっしょにいてね。', speech: 'もうすぐ、まんまるだね。いっしょに、いてね。', expression: 'shy', minAffection: 5000 },

  // ── affectionUp ──
  { id: 'v_affectionUp_01', trigger: 'affectionUp', text: 'ハートコイン！ えへへ、うれしいな。', speech: 'ハートコイン！ えへへ、うれしいな。', expression: 'shy' },
  { id: 'v_affectionUp_02', trigger: 'affectionUp', text: 'もっとなかよくなれた気がする！', speech: 'もっと、なかよくなれた気がする！', expression: 'joy' },
  { id: 'v_affectionUp_03', trigger: 'affectionUp', text: 'あなたといると、胸のおくがぽわってするの。', speech: 'あなたといると、胸のおくが、ぽわってするの。', expression: 'shy', minAffection: 250 },
  { id: 'v_affectionUp_04', trigger: 'affectionUp', text: 'もう、ぜったい忘れないよ。あなたのこと。', speech: 'もう、ぜったい忘れないよ。あなたのこと。', expression: 'smile', minAffection: 5000 },

  // ───────────── 第2イテレーション追加 ─────────────

  // ── chucker（ほしのゲート入賞） ──
  { id: 'v_chucker_01', trigger: 'chucker', text: 'ゲート、くぐった！', speech: 'ゲート、くぐった！', expression: 'joy' },
  { id: 'v_chucker_02', trigger: 'chucker', text: 'ちりんっ。ねがいごと、うけつけました！', speech: 'ちりん。ねがいごと、受けつけました！', expression: 'wink' },
  { id: 'v_chucker_03', trigger: 'chucker', text: 'ナイスショット！ ねらってたでしょ？', speech: 'ナイスショット！ ねらってたでしょ？', expression: 'smile' },
  { id: 'v_chucker_04', trigger: 'chucker', text: 'ほしうらない、ひとつ追加だよ。', speech: 'ほしうらない、ひとつ追加だよ。', expression: 'normal' },
  { id: 'v_chucker_05', trigger: 'chucker', text: 'あなたのコインだと、ゲートが鳴るの。', speech: 'あなたのコインだと、ゲートが鳴るの。', expression: 'shy', minAffection: 60 },
  { id: 'v_chucker_06', trigger: 'chucker', text: 'いまの、すっごくきれいに入った！', speech: 'いまの、すっごく、きれいに入った！', expression: 'joy', minAffection: 5 },

  // ── slotReach（リーチ演出） ──
  { id: 'v_slotReach_01', trigger: 'slotReach', text: 'リーチ！ おねがい、そろって！', speech: 'リーチ！ おねがい、そろって！', expression: 'surprise' },
  { id: 'v_slotReach_02', trigger: 'slotReach', text: 'きのうと、きょうがそろったよ。あとは、あした！', speech: 'きのうと、きょうがそろったよ。あとは、あした！', expression: 'joy' },
  { id: 'v_slotReach_03', trigger: 'slotReach', text: 'どきどき……息、とめちゃう。', speech: 'どきどき。息、とめちゃう。', expression: 'shy' },
  { id: 'v_slotReach_04', trigger: 'slotReach', text: 'とまって、とまって、そこでとまって！', speech: 'とまって、とまって。そこで、とまって！', expression: 'fever' },
  { id: 'v_slotReach_05', trigger: 'slotReach', text: 'あなたが見ててくれたら、そろう気がする。', speech: 'あなたが見ててくれたら、そろう気がする。', expression: 'smile', minAffection: 250 },
  { id: 'v_slotReach_06', trigger: 'slotReach', text: '月が光ってる。これ、もしかして……！', speech: 'つきが光ってる。これ、もしかして。', expression: 'surprise', minAffection: 20 },

  // ── slotWin ──
  { id: 'v_slotWin_01', trigger: 'slotWin', text: 'そろったー！ ほしうらない、だいきち！', speech: 'そろった！ ほしうらない、だいきち！', expression: 'joy' },
  { id: 'v_slotWin_02', trigger: 'slotWin', text: 'やったね！ あしたも、いい日になるよ。', speech: 'やったね！ あしたも、いい日になるよ。', expression: 'smile' },
  { id: 'v_slotWin_03', trigger: 'slotWin', text: 'コインのシャワー、いっくよ！', speech: 'コインのシャワー、いっくよ！', expression: 'fever' },
  { id: 'v_slotWin_04', trigger: 'slotWin', text: 'お星さま、ありがとう！ ふたりで山分けね。', speech: 'お星さま、ありがとう！ ふたりで、山分けね。', expression: 'wink' },
  { id: 'v_slotWin_05', trigger: 'slotWin', text: 'あしたのリール、ちゃんととまってくれた。', speech: 'あしたのリール、ちゃんと、とまってくれた。', expression: 'shy', minAffection: 1500 },

  // ── slotLose ──
  { id: 'v_slotLose_01', trigger: 'slotLose', text: 'あう……おしかった！', speech: 'あう。おしかった！', expression: 'sad' },
  { id: 'v_slotLose_02', trigger: 'slotLose', text: 'だいじょうぶ、つぎはきっと来るよ。', speech: 'だいじょうぶ。つぎは、きっと来るよ。', expression: 'smile' },
  { id: 'v_slotLose_03', trigger: 'slotLose', text: 'あしたのリール、はずかしがりやさんなの。', speech: 'あしたのリール、はずかしがりやさんなの。', expression: 'normal' },
  { id: 'v_slotLose_04', trigger: 'slotLose', text: 'むう。星さん、いじわる。', speech: 'むう。星さん、いじわる。', expression: 'sad' },
  { id: 'v_slotLose_05', trigger: 'slotLose', text: 'はずれても、あなたといるとたのしいよ。', speech: 'はずれても、あなたといると、たのしいよ。', expression: 'shy', minAffection: 250 },

  // ── mission（おねがいごと達成） ──
  { id: 'v_mission_01', trigger: 'mission', text: 'おねがいごと、かなえてくれた！', speech: 'おねがいごと、かなえてくれた！', expression: 'joy' },
  { id: 'v_mission_02', trigger: 'mission', text: 'はなまる、つけておくね！', speech: 'はなまる、つけておくね。', expression: 'smile' },
  { id: 'v_mission_03', trigger: 'mission', text: 'ありがとう。ごほうび、受けとってね。', speech: 'ありがとう。ごほうび、受けとってね。', expression: 'wink' },
  { id: 'v_mission_04', trigger: 'mission', text: 'まいにち、すこしずつ。いいペースだね。', speech: 'まいにち、すこしずつ。いいペースだね。', expression: 'smile', minAffection: 20 },
  { id: 'v_mission_05', trigger: 'mission', text: 'あなたって、ほんとに約束まもるひとだね。', speech: 'あなたって、ほんとに、約束をまもるひとだね。', expression: 'shy', minAffection: 1500 },

  // ── outfit（衣装の獲得・着替え） ──
  { id: 'v_outfit_01', trigger: 'outfit', text: 'じゃーん！ にあう？', speech: 'じゃーん！ にあう？', expression: 'joy' },
  { id: 'v_outfit_02', trigger: 'outfit', text: 'くるっとまわって……どうかな？', speech: 'くるっと、まわって。どうかな？', expression: 'wink' },
  { id: 'v_outfit_03', trigger: 'outfit', text: 'あたらしいお洋服、うれしいな。', speech: 'あたらしいお洋服、うれしいな。', expression: 'smile' },
  { id: 'v_outfit_04', trigger: 'outfit', text: 'ちょっと、はずかしいかも。', speech: 'ちょっと、はずかしいかも。', expression: 'shy' },
  { id: 'v_outfit_05', trigger: 'outfit', text: 'この服、はじめてなのに、なつかしいの。', speech: 'この服、はじめてなのに、なつかしいの。', expression: 'normal', minAffection: 60 },
  { id: 'v_outfit_06', trigger: 'outfit', text: 'あなたが選んでくれた服なら、なんでもすき。', speech: 'あなたが選んでくれた服なら、なんでもすき。', expression: 'shy', minAffection: 5000 },

  // ── sugarExchange（おかし工房で両替） ──
  { id: 'v_sugarExchange_01', trigger: 'sugarExchange', text: 'ことこと煮つめて、スターシュガーのできあがり！', speech: 'ことこと煮つめて、スターシュガーの、できあがり！', expression: 'joy' },
  { id: 'v_sugarExchange_02', trigger: 'sugarExchange', text: 'コイン、お砂糖にしちゃってだいじょうぶ？', speech: 'コイン、お砂糖にしちゃって、だいじょうぶ？', expression: 'surprise' },
  { id: 'v_sugarExchange_03', trigger: 'sugarExchange', text: 'あまーいにおい。おなべ、ぴかぴかだよ。', speech: 'あまい、におい。おなべ、ぴかぴかだよ。', expression: 'smile' },
  { id: 'v_sugarExchange_04', trigger: 'sugarExchange', text: 'なやんだぶん、きっとおいしくなるよ。', speech: 'なやんだぶん、きっと、おいしくなるよ。', expression: 'wink' },
  { id: 'v_sugarExchange_05', trigger: 'sugarExchange', text: 'ひとさじ多めに入れちゃお。だれかのまね。', speech: 'ひとさじ、多めに入れちゃお。だれかの、まね。', expression: 'shy', minAffection: 250 },
];
