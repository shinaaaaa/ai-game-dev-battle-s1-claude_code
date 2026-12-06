import type { CollectibleDef } from './schema';

/**
 * 第2イテレーションで追加したコレクション（28種）。
 * 新要素（ほしのゲート・スロット・ジャックポット・おかし工房・ミッション・衣装）と結びつけ、
 * 思い出の品（memento）で伏線を補強する。セットは sets.ts。
 */
export const COLLECTIBLES_EXTRA: CollectibleDef[] = [
  // ───────────── sweets ─────────────
  {
    id: 'sw_macaron_mint',
    name: 'ミントチョコのマカロン',
    category: 'sweets', rarity: 1, icon: '🍃', shape: 'macaron', color: '#bff2dc',
    flavor:
      'すっとする夢からつくるマカロン。キラリン隊には「はみがきの味」と不評だが、ミルティはこっそり気に入っている。ミルティの髪の毛先と同じ色なのは、たまたまだそうだ。',
    appearCondition: { type: 'totalEarned', value: 900 },
  },
  {
    id: 'sw_macaron_lemon',
    name: 'レモンカードのマカロン',
    category: 'sweets', rarity: 2, icon: '🌼', shape: 'macaron', color: '#fff1a0',
    flavor:
      'あまずっぱい夢のマカロン。おめざめレモンドロップと同じレモンを使っているが、こちらは目がさめない。ミルティは「さめないなら、だいじょうぶ」と言って、ひとつだけ味見する。',
    appearCondition: { type: 'totalEarned', value: 7000 },
  },
  {
    id: 'sw_macaron_sky',
    name: 'そらいろソーダのマカロン',
    category: 'sweets', rarity: 3, icon: '🫧', shape: 'macaron', color: '#c4e8ff',
    flavor:
      'ほしのゲートをくぐったコインの、しゅわっとした音からつくるマカロン。色は「昼の空」。ソルベールの職人はだれも昼の空を見たことがないので、水色のクレヨンを見本にしている。',
    appearCondition: { type: 'stat', key: 'chuckerIn', value: 300 },
  },
  {
    id: 'sw_donut_ring',
    name: 'ほしのわドーナツ',
    category: 'sweets', rarity: 2, icon: '🍩', shape: 'candy', color: '#ffd0e4',
    flavor:
      'ほしうらないがあたった夜に焼く、まんなかに穴のあいたドーナツ。穴からのぞくと、なくしたものが見つかるといわれている。ミルティがのぞくと、いつも白い天井しか見えない。',
    appearCondition: { type: 'stat', key: 'slotWins', value: 100 },
  },
  {
    id: 'sw_pudding_moon',
    name: 'おつきみプリン',
    category: 'sweets', rarity: 3, icon: '🍮', shape: 'cake', color: '#ffe8a8',
    flavor:
      'やわらかくて、かまなくても食べられるプリン。ミルティは食べるとき、なぜか口をあけて待ってしまう。だれかがスプーンで、ひとくちずつ運んでくれるのを待っているみたいに。',
    appearCondition: { type: 'totalEarned', value: 8e4 },
  },
  {
    id: 'sw_sugar_drop',
    name: 'スターシュガーのひとつぶ',
    category: 'sweets', rarity: 2, icon: '🧂', shape: 'gem', color: '#fff9e6',
    flavor:
      'ゆめコインを月明かりのおなべで煮つめてできる、星形のお砂糖。忘れられた夢の、いちばんあまいところだけが残る。にがいもののあとに、ひとつぶ。それがソルベールのならわし。',
    appearCondition: { type: 'stat', key: 'exchanged', value: 100 },
  },
  {
    id: 'sw_cookie_fullmoon',
    name: '満月クッキー',
    category: 'sweets', rarity: 5, icon: '🍪', shape: 'moon', color: '#fff2c2',
    flavor:
      'ソルベールで、まだだれも焼いたことのないクッキー。メレンゲさんは「この日のために、ずっとレシピをあたためていたんだ」と言う。焼き色は、ひとかけらだけ、まだ欠けている。',
    appearCondition: { type: 'rebirths', value: 6 },
  },

  // ───────────── star ─────────────
  {
    id: 'st_lyra',
    name: 'こと座のかけら',
    category: 'star', rarity: 2, icon: '🎵', shape: 'star', color: '#e3dcff',
    flavor:
      '耳にあてると、だれかの鼻歌がきこえる星座のかけら。じょうずではないし、ときどき音もはずれる。それでも、この歌を聞くと、ミルティはすぐに眠くなる。',
    appearCondition: { type: 'affection', value: 30 },
  },
  {
    id: 'st_round_stool',
    name: 'まるいす座のかけら',
    category: 'star', rarity: 3, icon: '🪑', shape: 'star', color: '#ffe6cc',
    flavor:
      'ソルベールの星図にだけある、ちいさな丸いいすの形の星座。ベッドのそばに、いつも同じいすがひとつ。座る人がいない夜は、一度もなかったらしい。',
    appearCondition: { type: 'rebirths', value: 2 },
  },
  {
    id: 'st_reach',
    name: 'リーチぼし',
    category: 'star', rarity: 2, icon: '✴️', shape: 'star', color: '#ffe9f6',
    flavor:
      'ほしうらないで、ふたつの星がそろったときに生まれる星。三つめを待っているあいだだけ、強くまたたく。待つのはどきどきするけれど、待っている時間がいちばんきれいなのだと、ノエル爺は言う。',
    appearCondition: { type: 'stat', key: 'slotSpins', value: 100 },
  },
  {
    id: 'st_triple',
    name: 'みつぼしのそろい目',
    category: 'star', rarity: 4, icon: '🌟', shape: 'star', color: '#fff4b8',
    flavor:
      'ほしうらないの「きのう」「きょう」「あした」が、ぜんぶ同じ星にそろったしるし。あしたも、きょうと同じくらいいい日になる、という意味。「あした」のリールがそろうのは、とてもめずらしい。',
    appearCondition: { type: 'stat', key: 'slotWins', value: 1500 },
  },
  {
    id: 'st_morning_star',
    name: 'あけのみょうじょう',
    category: 'star', rarity: 5, icon: '🌄', shape: 'star', color: '#ffeedd',
    flavor:
      '夜のいちばんおしまいに光る星。ソルベールの空には、これまで一度ものぼったことがなかった。この星が見えたら「いってらっしゃい」と言うのが、むこうがわのならわしらしい。',
    appearCondition: { type: 'rebirths', value: 7 },
  },

  // ───────────── memento ─────────────
  {
    id: 'me_pajama_button',
    name: '星と月のパジャマのボタン',
    category: 'memento', rarity: 2, icon: '🔘', shape: 'gem', color: '#cfe8ff',
    flavor:
      '水色のパジャマから取れた、ちいさなボタン。ミルティのパジャマとまったく同じ柄なのに、こちらはずっと洗いざらしで、色がやさしくあせている。何百回も洗われたみたいに。',
    appearCondition: { type: 'outfit', outfitId: 'pajama' },
  },
  {
    id: 'me_paper_cranes',
    name: 'おりづるのたば',
    category: 'memento', rarity: 3, icon: '🕊️', shape: 'ribbon', color: '#ffdff0',
    flavor:
      'いろんな色の紙で折った、ちいさな鳥の束。いろいろな子の手で折ったらしく、形がばらばら。数えてみると、千羽にひとつだけ足りない。さいごの一羽は、だれが折るのだろう。',
    appearCondition: { type: 'rebirths', value: 2 },
  },
  {
    id: 'me_spoon',
    name: 'ひとさじのスプーン',
    category: 'memento', rarity: 3, icon: '🥄', shape: 'key', color: '#eef3ff',
    flavor:
      'おかし工房の引き出しから出てきた、ちいさな銀のスプーン。お砂糖をはかるのに、ちょうどいい大きさ。柄には、だれかの指のあとが、すりへるほどついている。毎晩ひとさじずつ、なにかをあまくしてきた形。',
    appearCondition: { type: 'stat', key: 'exchanged', value: 1000 },
  },
  {
    id: 'me_obidome',
    name: 'ねふだつきの帯どめ',
    category: 'memento', rarity: 3, icon: '🎐', shape: 'ribbon', color: '#e6dcff',
    flavor:
      'ミントのとんぼ玉の帯どめ。ちいさなねふだがついたまま。だれかと花火を見に行くはずだった夏のために買われて、いちども使われなかった。ミルティは「まだ、取っちゃだめ」と言う。',
    appearCondition: { type: 'outfit', outfitId: 'yukata' },
  },
  {
    id: 'me_class_card',
    name: 'よせがきの色紙',
    category: 'memento', rarity: 4, icon: '📝', shape: 'letter', color: '#fff3d6',
    flavor:
      'たくさんの子の字で、まんなかの名前をかこむように書かれた色紙。名前だけがにじんで読めない。「いつものせき、あけておくね」「つぎのえんそく、いっしょにね」。ミルティは、だれのせきなのかなと首をかしげた。',
    appearCondition: { type: 'rebirths', value: 3 },
  },
  {
    id: 'me_wish_notebook',
    name: 'おねがいごと帳',
    category: 'memento', rarity: 2, icon: '📒', shape: 'letter', color: '#ffe4ef',
    flavor:
      'ミルティが、あなたへのおねがいを書きためているノート。かなったものには、はなまる。さいしょのページだけは、ミルティより前に、だれかがやさしい字で書いている。「まいにち、すこしずつ」。',
    appearCondition: { type: 'stat', key: 'missionsClaimed', value: 1 },
  },
  {
    id: 'me_music_box',
    name: 'ねじまきのオルゴール',
    category: 'memento', rarity: 4, icon: '🎶', shape: 'gem', color: '#f2e2ff',
    flavor:
      'こと座の鼻歌と同じ曲がながれるオルゴール。ねじが止まりかけると、いつのまにか、だれかが巻きなおしてくれている。ミルティは一度も巻いたことがないのに、止まったことは一度もない。',
    appearCondition: { type: 'affection', value: 600 },
  },
  {
    id: 'me_alarm_clock',
    name: '鳴らないめざまし時計',
    category: 'memento', rarity: 4, icon: '⏰', shape: 'heart', color: '#ffe0e0',
    flavor:
      '針は七時をさしたまま。ベルのスイッチは、そっと切ってある。うらに小さなメモ。「むりに起こさないでね。あの子が、自分でおきるまで」。ノエル爺の字に、よく似ている。',
    appearCondition: { type: 'rebirths', value: 5 },
  },

  // ───────────── unicorn ─────────────
  {
    id: 'un_bell',
    name: 'ポストンの鈴',
    category: 'unicorn', rarity: 2, icon: '🔔', shape: 'heart', color: '#fff0c8',
    flavor:
      'ポストンが首にさげている鈴の、予備のひとつ。ほしのゲートに結んであって、とどけたい気持ちのこもったコインがくぐると、ちりんと鳴る。ゲートが鳴るのは、なぜかいつもあなたのコインのときだけ。',
    appearCondition: { type: 'stat', key: 'chuckerIn', value: 500 },
  },
  {
    id: 'un_carousel',
    name: 'メリーゴーランドの木馬',
    category: 'unicorn', rarity: 3, icon: '🎠', shape: 'gem', color: '#ffd9f2',
    flavor:
      'ソルベールの遊園地で、いちばん古いユニコーンの木馬。ずっと回りつづけて、どこにも行かない。でも、止まったときにだけ、降りることができる。木馬はいつも、だれかが降りるのを待っている。',
    appearCondition: { type: 'totalEarned', value: 5e4 },
  },
  {
    id: 'un_rein',
    name: 'にじのたづな',
    category: 'unicorn', rarity: 3, icon: '🌈', shape: 'ribbon', color: '#e0f0ff',
    flavor:
      'ユニコーンを迷わせないための、リボンでできたたづな。にぎる人と、引かれるユニコーン、どちらの手首にも結べるように、両はしがちょうちょ結びになっている。',
    appearCondition: { type: 'affection', value: 100 },
  },
  {
    id: 'un_postmark_wake',
    name: '「めざめ」の消印',
    category: 'unicorn', rarity: 5, icon: '📬', shape: 'letter', color: '#fff8ee',
    flavor:
      'ポストンがはじめて押した「めざめ」の消印。起きている人から、夢へ。ずしっと重いのは、会いたい気持ちがまるごと入っているから。ポストンはこの消印を、宝物みたいにみがいている。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 8 },
        { type: 'item', itemId: 'mo_last_piece' },
      ],
    },
  },

  // ───────────── moon ─────────────
  {
    id: 'mo_tear',
    name: '月のなみだ',
    category: 'moon', rarity: 4, icon: '🌙', shape: 'gem', color: '#e8f0ff',
    flavor:
      'ムーンジャックポットの夜、月からこぼれたひとしずく。ふつうの月のしずくとちがって、あたたかい。ノエル爺は「だれかが、だれかのために泣いた夜だけ、月もいっしょに泣くんだよ」と言う。',
    appearCondition: { type: 'stat', key: 'jackpotWins', value: 1 },
  },
  {
    id: 'mo_pot',
    name: '月明かりのおなべ',
    category: 'moon', rarity: 2, icon: '🍲', shape: 'moon', color: '#f0e6ff',
    flavor:
      'おかし工房の主役。月明かりを注いで、ゆめコインをことこと煮つめる。ふたのつまみが三日月の形で、月が満ちるたびに、すこしずつ丸くなっていくらしい。',
    appearCondition: { type: 'stat', key: 'exchanged', value: 1 },
  },
  {
    id: 'mo_nightcap',
    name: '三日月のナイトキャップ',
    category: 'moon', rarity: 3, icon: '🌛', shape: 'moon', color: '#dfe6ff',
    flavor:
      'さきっぽに三日月のぽんぽんがついた、ねむるときの帽子。ユニコーンの角の穴があけてあって、ミルティにぴったり。かぶると、どこか遠くで、カーテンをしめる音がする。',
    appearCondition: { type: 'rebirths', value: 1 },
  },
  {
    id: 'mo_waxing_charm',
    name: 'みちていく月のおまもり',
    category: 'moon', rarity: 4, icon: '🧿', shape: 'moon', color: '#f6f0d8',
    flavor:
      'ノエル爺が月の満ち欠けを数えるのに使うおまもり。満ちるたびに、ひとつずつ光る石がふえる。ぜんぶ光ったら、もうおまもりはいらないのだと、爺はさびしそうに、うれしそうに言った。',
    appearCondition: { type: 'rebirths', value: 3 },
  },
];
