/**
 * ミッション（おねがいごと）のテキスト。ID・条件・報酬はロジック担当の src/game/missions.ts。
 * name はミルティの口調のかわいい一言（おねがいごと帳に書いてある言葉）、description は達成条件の説明。
 * 世界観：ミルティの「おねがいごと帳」。さいしょのページには、だれかの字で「まいにち、すこしずつ」。
 */
export const MISSION_TEXTS: Record<string, { name: string; description: string }> = {
  // ── 投入（play）──
  ms_drop_100: { name: 'コイン、100まい入れてみてほしいな', description: 'ゆめコインを 100かい 投入する' },
  ms_drop_1000: { name: 'いっぱい落として、いっぱいあそぼ', description: 'ゆめコインを 1,000かい 投入する' },
  ms_drop_5000: { name: 'プッシャーさん、まだまだげんきだよ', description: 'ゆめコインを 5,000かい 投入する' },
  ms_drop_30000: { name: 'あなたのコインで、お店がいっぱい', description: 'ゆめコインを 30,000かい 投入する' },
  ms_drop_150000: { name: 'ほしの数より、たくさん落としたね', description: 'ゆめコインを 150,000かい 投入する' },
  ms_omake: { name: 'こまったときは、ミルティにまかせて', description: 'ミルティの「おまけ」を 1かい 受けとる' },
  ms_bet_5: { name: 'ほしのおさら、すこし大きくしよっか', description: '「ほしのおさら」（ベット）を Lv.3 にする' },
  ms_bet_50: { name: 'どきどきの、大きなおさら', description: '「ほしのおさら」（ベット）を Lv.8 にする' },
  ms_bet_1000: { name: 'こぼれるくらい、山もりで', description: '「ほしのおさら」（ベット）を Lv.15 にする' },
  ms_bet_100000: { name: 'お月さまも、びっくりするおさら', description: '「ほしのおさら」（ベット）を Lv.25 にする' },

  // ── ほしのゲート（gate）──
  ms_gate_1: { name: 'ゲート、くぐらせてみて', description: 'ほしのゲートに 1かい 入賞させる' },
  ms_gate_100: { name: 'ゲートくぐり、100かいできたらうれしいな', description: 'ほしのゲートに 100かい 入賞させる' },
  ms_gate_1000: { name: 'ちりん、ちりん。いい音いっぱい', description: 'ほしのゲートに 1,000かい 入賞させる' },
  ms_gate_10000: { name: 'ゲートの鈴、ずっと鳴らしてて', description: 'ほしのゲートに 10,000かい 入賞させる' },
  ms_gate_50000: { name: 'ねがいごと、ぜんぶとどいたかな', description: 'ほしのゲートに 50,000かい 入賞させる' },

  // ── スロット（slot）──
  ms_slot_win_1: { name: 'ほしうらない、あててみて', description: 'ほしうらないスロットで 1かい 当たる' },
  ms_slot_win_50: { name: 'きのう、きょう、あした。そろえてね', description: 'ほしうらないスロットで 50かい 当たる' },
  ms_slot_win_300: { name: 'お星さまと、なかよしになろ', description: 'ほしうらないスロットで 300かい 当たる' },
  ms_slot_win_2000: { name: 'あしたのリール、こわくないよ', description: 'ほしうらないスロットで 2,000かい 当たる' },
  ms_slot_win_6000: { name: 'ほしうらないの、めいじんさん', description: 'ほしうらないスロットで 6,000かい 当たる' },

  // ── ムーンジャックポット（jackpot）──
  ms_jackpot_try: { name: 'お月さまの抽選、見てみたいな', description: 'ムーンジャックポットの抽選に 1かい 入る' },
  ms_jackpot_win_1: { name: 'お月さまを、泣かせてみて', description: 'ムーンジャックポットに 1かい 当選する' },
  ms_jackpot_win_5: { name: 'うれしなみだ、もういっかい', description: 'ムーンジャックポットに 5かい 当選する' },
  ms_jackpot_win_20: { name: '月のなみだで、お店がぴかぴか', description: 'ムーンジャックポットに 20かい 当選する' },
  ms_jackpot_win_50: { name: 'お月さまと、なかよしさん', description: 'ムーンジャックポットに 50かい 当選する' },
  ms_jackpot_win_100: { name: '月がまんまるになるくらい', description: 'ムーンジャックポットに 100かい 当選する' },

  // ── スターシャワー（fever）──
  ms_fever_1: { name: 'スターシャワー、いっしょに見よ', description: 'スターシャワー（フィーバー）を 1かい おこす' },
  ms_fever_20: { name: 'ほしふる夜を、20かい。ねむくなっちゃう', description: 'スターシャワー（フィーバー）を 20かい おこす（ごほうび：衣装「ほしとつきのパジャマ」）' },
  ms_fever_100: { name: 'ほしくずのおそうじ、てつだってね', description: 'スターシャワー（フィーバー）を 100かい おこす' },
  ms_fever_400: { name: '夜空じゅう、きらきらにしちゃお', description: 'スターシャワー（フィーバー）を 400かい おこす' },
  ms_fever_1000: { name: 'ほしの数だけ、ありがとう', description: 'スターシャワー（フィーバー）を 1,000かい おこす' },

  // ── たからもの（collection）──
  ms_collect_3: { name: 'たからもの、みっつ見せて', description: 'たからものを 3しゅるい あつめる' },
  ms_collect_10: { name: 'ショーケースに、ならべたいな', description: 'たからものを 10しゅるい あつめる' },
  ms_collect_20: { name: 'お店の棚が、にぎやかになってきた', description: 'たからものを 20しゅるい あつめる' },
  ms_collect_30: { name: 'なつかしいもの、ふえてきたね', description: 'たからものを 30しゅるい あつめる' },
  ms_collect_40: { name: 'ひとつずつ、思い出してるみたい', description: 'たからものを 40しゅるい あつめる' },
  ms_collect_50: { name: 'まだ名前のない星座、見えてきた', description: 'たからものを 50しゅるい あつめる' },
  ms_collect_60: { name: 'もうすこしで、ぜんぶそろうね', description: 'たからものを 60しゅるい あつめる' },
  ms_collect_70: { name: 'ぜんぶ、ちゃんと覚えててくれた', description: 'たからものを 70しゅるい あつめる' },
  ms_item_ribbon: { name: 'リボンのかたわれ、さがしてほしいの', description: 'たからもの「片方だけの白いリボン」を見つける' },
  ms_item_letter: { name: 'ポストンの手紙、とどくといいな', description: 'たからもの「配達できなかった手紙」を見つける' },
  ms_item_last_piece: { name: 'さいごのかけら、いっしょに見つけて', description: 'たからもの「欠けた月のさいごのかけら」を見つける' },

  // ── 日記（story）──
  ms_diary_3: { name: '日記、ちょっとだけなら読んでいいよ', description: 'ミルティの日記を 3わ ひらく' },
  ms_diary_8: { name: 'はずかしいけど、つづきもどうぞ', description: 'ミルティの日記を 8わ ひらく' },
  ms_diary_15: { name: 'あなたになら、ぜんぶ見せてもいいかな', description: 'ミルティの日記を 15わ ひらく' },
  ms_diary_22: { name: '書いたこと、いっしょに思い出して', description: 'ミルティの日記を 22わ ひらく' },
  ms_diary_30: { name: 'さいごのページまで、読んでくれる？', description: 'ミルティの日記を 30わ ひらく' },

  // ── 月の満ち欠け（moon）──
  ms_rebirth_1: { name: 'お月さま、すこしだけ満たしてみて', description: '「月の満ち欠け」を 1かい めぐらせる' },
  ms_rebirth_2: { name: '半分のお月さま、見たいな', description: '「月の満ち欠け」を 2かい めぐらせる' },
  ms_rebirth_3: { name: 'カレンダー、もっとめくろ', description: '「月の満ち欠け」を 3かい めぐらせる' },
  ms_rebirth_4: { name: '十三夜のつぎへ、いこ', description: '「月の満ち欠け」を 4かい めぐらせる' },
  ms_rebirth_5: { name: 'もうすぐ、まんまるだね', description: '「月の満ち欠け」を 5かい めぐらせる' },
  ms_rebirth_6: { name: 'のこりは、ひとかけらだけ', description: '「月の満ち欠け」を 6かい めぐらせる' },
  ms_rebirth_7: { name: '満月の夜まで、となりにいてね', description: '「月の満ち欠け」を 7かい めぐらせる' },

  // ── なかよし（friend）──
  ms_friend_5: { name: 'もうすこし、なかよくなりたいな', description: 'なかよし度を 5 にする' },
  ms_friend_30: { name: 'ともだちって、よんでもいい？', description: 'なかよし度を 30 にする' },
  ms_friend_150: { name: 'ひみつ、ひとつ教えてあげる', description: 'なかよし度を 150 にする' },
  ms_friend_1000: { name: 'リボン、見せっこしよ', description: 'なかよし度を 1,000 にする' },
  ms_friend_5000: { name: 'おはようって、言いたいひと', description: 'なかよし度を 5,000 にする' },
  ms_talk_30: { name: 'もっとおしゃべりしよ。つつかないでね', description: 'ミルティと 30かい おしゃべりする（タップ）' },

  // ── おかし工房（sweets）──
  ms_exchange_1: { name: 'おなべで、ことこと煮てみよ', description: 'おかし工房で 1かい 両替する' },
  ms_exchange_10000: { name: 'お砂糖づくり、じょうずになったね', description: 'おかし工房で ゆめコインを のべ 10,000まい 両替する' },
  ms_sugar_1e6: { name: 'スターシュガー、山もりにしたいな', description: 'スターシュガーを のべ 100万 あつめる' },
  ms_upgrades_100: { name: 'ふたりのお店、もっとゆめかわに', description: 'お店の強化を のべ 100かい する' },
};
