import type { CollectibleDef } from './schema';
import { COLLECTIBLES_EXTRA } from './collectiblesExtra';

/**
 * コレクション（盤面に流れてくるアイテム）。
 * flavor は「世界の雑学」＋「伏線」。思い出の品（memento）が考察の核。
 * 伏線の対応表は docs/CHARACTER_WORLD.md §6 を参照。
 */
const COLLECTIBLES_BASE: CollectibleDef[] = [
  // ───────────── sweets（スイーツ） ─────────────
  {
    id: 'sw_macaron_strawberry',
    name: 'いちごミルクのマカロン',
    category: 'sweets', rarity: 1, icon: '🍓', shape: 'macaron', color: '#ffc1da',
    flavor:
      'ソルベールでいちばん売れている、浅い夢からつくるマカロン。かじると、ちいさな笑い声がきこえる。ミルティは毎朝これを焼くけれど、この街に「朝」が来たことは、まだ一度もない。',
    appearCondition: { type: 'always' },
  },
  {
    id: 'sw_macaron_lavender',
    name: 'よふかしラベンダーのマカロン',
    category: 'sweets', rarity: 1, icon: '💜', shape: 'macaron', color: '#dcc8ff',
    flavor:
      '眠れない子のまくらもとに届けると、まぶたがとろんと重くなる。ミルティの髪と同じ色なので、お客さんによく「自分を売ってるの？」とからかわれる。',
    appearCondition: { type: 'always' },
  },
  {
    id: 'sw_cupcake_cloud',
    name: 'ひつじ雲のカップケーキ',
    category: 'sweets', rarity: 1, icon: '🧁', shape: 'cupcake', color: '#fff4fa',
    flavor:
      'ひつじのパン屋メレンゲさんが、数えきれなかったひつじの毛で焼くカップケーキ。ふわふわすぎて、たまに空へ帰ってしまう。',
    appearCondition: { type: 'always' },
  },
  {
    id: 'sw_cupcake_mint',
    name: 'そよかぜミントのカップケーキ',
    category: 'sweets', rarity: 2, icon: '🌿', shape: 'cupcake', color: '#c8f5e1',
    flavor:
      'ひとくち食べると、窓をあけたときの風のにおいがする。ソルベールに窓をあける習慣はないのに、ミルティはこの味を「なつかしい」と言う。',
    appearCondition: { type: 'totalEarned', value: 2500 },
  },
  {
    id: 'sw_candy_starpop',
    name: 'ほしくずキャンディ',
    category: 'sweets', rarity: 2, icon: '🍬', shape: 'candy', color: '#fff3a8',
    flavor:
      'キラリン隊が掃き集めた星くずを、棒にくっつけて固めたもの。なめているあいだだけ、口の中で小さな流れ星がはじける。',
    appearCondition: { type: 'totalEarned', value: 500 },
  },
  {
    id: 'sw_cake_milktea',
    name: 'ミルクティーのシフォンケーキ',
    category: 'sweets', rarity: 3, icon: '🍰', shape: 'cake', color: '#f3dcc4',
    flavor:
      'ミルティのいちばん好きな味。なのに作るたびに「あまさが、ひとさじ足りない」と首をかしげる。いつも砂糖をひとさじ多く入れてくれた人が、いた気がするのだ。',
    appearCondition: { type: 'totalEarned', value: 1.5e4 },
  },
  {
    id: 'sw_candy_lemon',
    name: 'おめざめレモンドロップ',
    category: 'sweets', rarity: 3, icon: '🍋', shape: 'candy', color: '#fff7b0',
    flavor:
      'なめると、ほんの少しだけ目がさめる。ソルベールでは「あぶないおかし」として棚のいちばん上にしまわれている。ミルティは、ときどき背のびをしてそれを見上げている。',
    appearCondition: { type: 'totalEarned', value: 6e4 },
  },
  {
    id: 'sw_cake_birthday',
    name: 'ろうそくのないバースデーケーキ',
    category: 'sweets', rarity: 4, icon: '🎂', shape: 'cake', color: '#ffd6e8',
    flavor:
      'だれの誕生日なのか、だれも覚えていない。ろうそくを立てる穴だけが、ちょうど十一こ。そのうち二つは、あとから開けたように新しい。',
    appearCondition: { type: 'rebirths', value: 1 },
  },
  {
    id: 'sw_macaron_dawn',
    name: 'あけぼの色のマカロン',
    category: 'sweets', rarity: 5, icon: '🌅', shape: 'macaron', color: '#ffe3d6',
    flavor:
      '夜と朝のあいだの、ほんの一瞬の色。ソルベールの職人はだれもこの色を知らないはずなのに、ミルティの焼いたマカロンだけが、いつからかこの色になった。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 4 },
        { type: 'totalEarned', value: 1e10 },
      ],
    },
  },

  // ───────────── star（星座のかけら） ─────────────
  {
    id: 'st_fragment_small',
    name: 'ちいさな星のかけら',
    category: 'star', rarity: 1, icon: '⭐', shape: 'star', color: '#fff6c9',
    flavor:
      'だれかが夜空を見上げて「あしたもいい日になりますように」と願うたび、星のはしっこが欠けおちる。ソルベールの道は、これで舗装されている。',
    appearCondition: { type: 'always' },
  },
  {
    id: 'st_ursa_minor',
    name: 'こぐま座のかけら',
    category: 'star', rarity: 2, icon: '🧸', shape: 'star', color: '#d6e6ff',
    flavor:
      '「ひとりで眠るのがこわい」という願いからできた星座のかけら。ぎゅっとにぎると、すこしだけ、だれかの手のぬくもりがする。',
    appearCondition: { type: 'totalEarned', value: 2000 },
  },
  {
    id: 'st_kompeito',
    name: 'こんぺいとう星雲',
    category: 'star', rarity: 2, icon: '🌸', shape: 'candy', color: '#ffddee',
    flavor:
      '星がまだ角ばっていたころの、子どもの星。転がるうちに角がとれて、いつかまるい星になる。いそがなくても、いいんだって。',
    appearCondition: { type: 'totalEarned', value: 4000 },
  },
  {
    id: 'st_wishing',
    name: 'ねがいぼし',
    category: 'star', rarity: 2, icon: '🌠', shape: 'star', color: '#ffe0f0',
    flavor:
      'ひとつだけ願いをこめられる星。ソルベールの子は「おかしが食べたい」と願う。ミルティだけは、毎回「     」と願って、なにを願ったか自分でも忘れてしまう。',
    appearCondition: { type: 'totalEarned', value: 7000 },
  },
  {
    id: 'st_shooting_tail',
    name: 'ながれぼしのしっぽ',
    category: 'star', rarity: 3, icon: '💫', shape: 'star', color: '#e0d4ff',
    flavor:
      '流れ星が急ぎすぎて落としていったしっぽ。流れ星はいつも「むこうがわ」へ急いでいる。むこうがわがどこなのか、街のだれも知らない。',
    appearCondition: { type: 'totalEarned', value: 4e4 },
  },
  {
    id: 'st_heartbeat',
    name: 'ぴっ、ぴっ、とまたたく星',
    category: 'star', rarity: 3, icon: '✨', shape: 'star', color: '#c9fff0',
    flavor:
      'いつも同じリズムでまたたく、ふしぎな星。ソルベールのだれもが「この音を聞くと安心する」と言う。この星がまたたくのをやめたことは、一度もない。',
    appearCondition: { type: 'totalEarned', value: 6e4 },
  },
  {
    id: 'st_polaris',
    name: 'みちしるべの北極星',
    category: 'star', rarity: 4, icon: '🧭', shape: 'star', color: '#fffbe0',
    flavor:
      'どんな夜でも動かない星。迷子の夢はこの星を見て「帰り道」を思い出す。でもミルティは、この星を見ると、なぜかそっと目をそらしてしまう。',
    appearCondition: { type: 'rebirths', value: 2 },
  },
  {
    id: 'st_twin_pendant',
    name: 'ふたご星のペンダント',
    category: 'star', rarity: 4, icon: '💠', shape: 'gem', color: '#e8d9ff',
    flavor:
      'ふたつでひとつの星。かたほうはソルベールに、もうかたほうは「むこうがわ」で、毎晩おなじ時間に光るらしい。いまも、あなたのほうへ少しかたむいている。',
    appearCondition: { type: 'affection', value: 250 },
  },
  {
    id: 'st_nameless',
    name: 'まだ名前のない星座',
    category: 'star', rarity: 5, icon: '🎀', shape: 'star', color: '#ffffff',
    flavor:
      'あなたが拾った星のかけらを、ひとつずつ線でつなぐと、ちょうちょ結びのリボンの形になる。名前は、ふたりで決めることになっている。',
    appearCondition: { type: 'collectionCount', value: 45 },
  },

  // ───────────── memento（思い出の品） ─────────────
  {
    id: 'me_glass_drop',
    name: 'しずく時計のガラス玉',
    category: 'memento', rarity: 2, icon: '💧', shape: 'gem', color: '#d4f1ff',
    flavor:
      '街の真ん中の「しずく時計」から、ころんと落ちたガラス玉。時計は一秒にひとしずく、遠い空から夢をそそいでいる。その細くてすきとおった管を、ミルティはどこかで見たことがある気がする。',
    appearCondition: { type: 'totalEarned', value: 1500 },
  },
  {
    id: 'me_ribbon_half',
    name: '片方だけの白いリボン',
    category: 'memento', rarity: 3, icon: '🎀', shape: 'ribbon', color: '#ffffff',
    flavor:
      'ミルティの手首のリボンと、まったく同じ布。端には、はさみで切ったあとがある。一本のリボンを、ふたつに分けたのだ。もう片方を持っている人は、いまどこにいるのだろう。',
    appearCondition: { type: 'totalEarned', value: 4000 },
  },
  {
    id: 'me_crayon_sky',
    name: '水色のクレヨン',
    category: 'memento', rarity: 2, icon: '🖍️', shape: 'candy', color: '#bfe6ff',
    flavor:
      '半分の長さまで使いこまれたクレヨン。ソルベールの空はいつも夜なのに、これは「昼の空」の色をしている。だれかと交代で、同じ絵に空をぬったらしい。',
    appearCondition: { type: 'totalEarned', value: 1.5e4 },
  },
  {
    id: 'me_letter_unfinished',
    name: '書きかけの手紙',
    category: 'memento', rarity: 3, icon: '✉️', shape: 'letter', color: '#fff0f5',
    flavor:
      '「おきたら、いちばんに――」そこで手紙は終わっている。宛名はにじんで読めないけれど、ハネのくせ字は、ミルティの字にそっくりだ。',
    appearCondition: { type: 'totalEarned', value: 2e4 },
  },
  {
    id: 'me_stamp_card',
    name: '月のおかしやさんのスタンプカード',
    category: 'memento', rarity: 3, icon: '🎫', shape: 'letter', color: '#ffe9c7',
    flavor:
      'スタンプは九こ。十こめの欄だけが空いていて、横に小さく「いっしょにいく日」と書いてある。ソルベールのお店は、スタンプカードなんて配っていないのに。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 1 },
        { type: 'totalEarned', value: 3e5 },
      ],
    },
  },
  {
    id: 'me_milktea_can',
    name: 'あたたかいミルクティーの缶',
    category: 'memento', rarity: 3, icon: '🥫', shape: 'heart', color: '#f5dec6',
    flavor:
      'まだ、ほんのりあたたかい。むかし、小さな女の子は「ミルクティー」をうまく言えなくて「みるてぃ」と呼んでいたそうだ。缶のふちには、だれかが毎晩置いていった跡がある。',
    appearCondition: { type: 'affection', value: 20 },
  },
  {
    id: 'me_cherry_petal',
    name: '窓辺のさくらの花びら',
    category: 'memento', rarity: 3, icon: '🌸', shape: 'heart', color: '#ffd9e5',
    flavor:
      'ソルベールには季節がない。なのにこの花びらは、ときどき窓のすきまから舞いこんでくる。「むこうは、もう二回目の春なのかな」とミルティはつぶやいた。',
    appearCondition: { type: 'totalEarned', value: 1e5 },
  },
  {
    id: 'me_wristband',
    name: '名前の書かれたほそいバンド',
    category: 'memento', rarity: 4, icon: '🏷️', shape: 'ribbon', color: '#e6f7ff',
    flavor:
      '白くて、ほそくて、ほどけないバンド。にじんだ文字で「ひ　か　り」と読める。夢はふつう名前を持たないから、名前の書かれた落とし物はソルベールではとてもめずらしい。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 1 },
        { type: 'totalEarned', value: 1e6 },
      ],
    },
  },
  {
    id: 'me_call_button',
    name: 'おすと だれかが来てくれるボタン',
    category: 'memento', rarity: 3, icon: '🔔', shape: 'heart', color: '#ffc9d6',
    flavor:
      'まるくて、コードのついたボタン。おすと遠くでやさしいチャイムが鳴って、ぱたぱたと足音が近づいてくる……ような気がする。ミルティは「こわい夢を見たときに、おしていいやつ」と言う。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 1 },
        { type: 'totalEarned', value: 1e7 },
      ],
    },
  },
  {
    id: 'me_picturebook',
    name: 'ぼろぼろの絵本『月のおかしやさん』',
    category: 'memento', rarity: 4, icon: '📖', shape: 'letter', color: '#e9ddff',
    flavor:
      '表紙の女の子は、ラベンダーとミントの髪をしている。最後のページは白紙で、えんぴつで「つづきは、またあしたね」とだけ。その字は、ミルティの字ではない。',
    appearCondition: { type: 'rebirths', value: 1 },
  },
  {
    id: 'me_photo_frame',
    name: 'うらがえしの写真立て',
    category: 'memento', rarity: 4, icon: '🖼️', shape: 'letter', color: '#fff8e1',
    flavor:
      'お店の棚に、ずっとうらがえしで置いてある写真立て。「見たら、帰らなきゃいけない気がするの」とミルティは言う。うらには「ふたりで、さくらの下で」と書いてある。',
    appearCondition: { type: 'rebirths', value: 3 },
  },
  {
    id: 'me_dawn_key',
    name: 'あけぼのの鍵',
    category: 'memento', rarity: 5, icon: '🗝️', shape: 'key', color: '#ffe7b8',
    flavor:
      '朝へつづく扉をあける鍵。月の番人ノエル爺が「あの子が、自分で望んだときにだけ」と言って、プッシャーのいちばん奥にしまったもの。いま、あなたの手の中にある。',
    appearCondition: { type: 'rebirths', value: 4 },
  },

  // ───────────── unicorn（ユニコーン） ─────────────
  {
    id: 'un_mane',
    name: 'ユニコーンのたてがみ',
    category: 'unicorn', rarity: 2, icon: '🦄', shape: 'ribbon', color: '#f7e1ff',
    flavor:
      'ソルベールのユニコーンは、夜空を走るたびにたてがみを少しずつ落としていく。拾った人は、その夜こわい夢を見ないといわれている。',
    appearCondition: { type: 'totalEarned', value: 900 },
  },
  {
    id: 'un_stamp',
    name: 'ゆめの切手',
    category: 'unicorn', rarity: 2, icon: '📮', shape: 'letter', color: '#dff7ea',
    flavor:
      'ユニコーンの郵便屋ポストンが使う切手。消印は「まどろみ」と「めざめ」の二種類だけ。「めざめ」の消印の手紙を、ポストンはまだ一度も配達したことがない。',
    appearCondition: { type: 'totalEarned', value: 1e4 },
  },
  {
    id: 'un_horseshoe',
    name: 'にじいろの蹄鉄',
    category: 'unicorn', rarity: 3, icon: '🌈', shape: 'moon', color: '#e1f5ff',
    flavor:
      'ユニコーンが雲の上を走るときにはく、にじ色の蹄鉄。すり減ったぶんだけ、だれかの夜に、にじがかかったということ。',
    appearCondition: { type: 'totalEarned', value: 3e4 },
  },
  {
    id: 'un_postbag',
    name: 'ポストンの郵便かばん',
    category: 'unicorn', rarity: 3, icon: '👜', shape: 'heart', color: '#ffe1ec',
    flavor:
      '夢と夢のあいだで手紙をはこぶかばん。底のほうに、宛先が「ミルティへ」となった手紙が、毎晩一通ずつたまっていく。ポストンは「届けかたがわからない」と困った顔をする。',
    appearCondition: { type: 'totalEarned', value: 6e4 },
  },
  {
    id: 'un_horn',
    name: 'ちいさなユニコーンの角',
    category: 'unicorn', rarity: 4, icon: '🦄', shape: 'gem', color: '#fff0fa',
    flavor:
      'ミルティのカチューシャの角と、まったく同じ形。ユニコーンの角には「ねむりをまもる」力がある。だれかがそれを画用紙にかいて、ねむる女の子のまくらもとに貼ってくれたことがあるらしい。',
    appearCondition: { type: 'affection', value: 60 },
  },
  {
    id: 'un_lost_letter',
    name: '配達できなかった手紙',
    category: 'unicorn', rarity: 5, icon: '💌', shape: 'letter', color: '#fffafc',
    flavor:
      '宛先は「ゆめのなかの ミルティへ」。差出人は「まいばん、となりで おはなしのつづきを話す人より」。ポストンは百年配達をしてきて、はじめて「起きている人から夢へ」の手紙を見た。',
    appearCondition: { type: 'rebirths', value: 4 },
  },

  // ───────────── moon（月） ─────────────
  {
    id: 'mo_dewdrop',
    name: '月のしずく',
    category: 'moon', rarity: 1, icon: '💧', shape: 'gem', color: '#eef0ff',
    flavor:
      '忘れられた夢が空へのぼり、月の光で固まる前の、ほんのひとしずく。あと少しで、ゆめコインになるところだった。',
    appearCondition: { type: 'always' },
  },
  {
    id: 'mo_crescent_cookie',
    name: '三日月クッキー',
    category: 'moon', rarity: 2, icon: '🌙', shape: 'moon', color: '#ffe9b0',
    flavor:
      'ソルベール名物。月の欠けた形をまねて焼くのが決まり。「いつか満月クッキーを焼く日が来たら、街じゅうでお祝いしよう」と、パン屋のメレンゲさんは言っている。',
    appearCondition: { type: 'totalEarned', value: 4000 },
  },
  {
    id: 'mo_lantern',
    name: '月あかりのランタン',
    category: 'moon', rarity: 3, icon: '🏮', shape: 'moon', color: '#fff7d1',
    flavor:
      '月の番人ノエル爺が、夜まわりのときにさげるランタン。灯りは、街のだれかが「おやすみ」と言うたびに、すこしずつ足されていく。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 2 },
        { type: 'totalEarned', value: 5e8 },
      ],
    },
  },
  {
    id: 'mo_calendar',
    name: '満ちない月のこよみ',
    category: 'moon', rarity: 3, icon: '📅', shape: 'letter', color: '#e6e0ff',
    flavor:
      'ノエル爺がつけている月のこよみ。どのページも同じ「十三夜」でとまっている。「欠けているんじゃない。満ちるのを、待っているんだよ」と爺は言う。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 3 },
        { type: 'totalEarned', value: 3e9 },
      ],
    },
  },
  {
    id: 'mo_moonstone',
    name: 'ねむりの月長石',
    category: 'moon', rarity: 4, icon: '🔮', shape: 'gem', color: '#dde7ff',
    flavor:
      'のぞきこむと、白い天井と、カーテンのすきまの光が見える。ソルベールの宝石職人は「これは月の石じゃない。だれかのまぶたの裏の景色だ」と首をふった。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 4 },
        { type: 'totalEarned', value: 1e10 },
      ],
    },
  },
  {
    id: 'mo_halo',
    name: '月のかさ',
    category: 'moon', rarity: 4, icon: '⭕', shape: 'moon', color: '#f0e8ff',
    flavor:
      '月のまわりにかかる、うすい光の輪。むこうがわでは「あしたは天気がかわるしるし」と言われているらしい。ソルベールでは、だれかが目をさましかけているしるし。',
    appearCondition: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 5 },
        { type: 'totalEarned', value: 3e10 },
      ],
    },
  },
  {
    id: 'mo_last_piece',
    name: '欠けた月のさいごのかけら',
    category: 'moon', rarity: 5, icon: '🌕', shape: 'moon', color: '#fffde8',
    flavor:
      '月にあいた穴に、ぴったりはまる形。手のひらにのせると、遠くでだれかが「ひかり」と呼ぶ声がする。とてもやさしくて、すこし泣きそうな声。',
    appearCondition: { type: 'rebirths', value: 7 },
  },
];

const CATEGORY_ORDER: CollectibleDef['category'][] = ['sweets', 'star', 'memento', 'unicorn', 'moon'];

/** 第1イテレーション（43種）＋第2イテレーション追加分。カテゴリ順にならべる（同カテゴリ内は追加順）。 */
export const COLLECTIBLES: CollectibleDef[] = CATEGORY_ORDER.flatMap((cat) =>
  [...COLLECTIBLES_BASE, ...COLLECTIBLES_EXTRA].filter((c) => c.category === cat),
);
