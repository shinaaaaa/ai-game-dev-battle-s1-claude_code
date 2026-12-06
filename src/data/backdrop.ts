/**
 * 背景オブジェクトの考察要素（タップで表示される短文）。
 * 転生回数＝月の満ち欠け（0〜7）で変化する。
 * 表示側は「同じ object のうち minRebirths <= 現在の転生回数 で最大のもの」を選ぶ想定。
 * object キー: window_moon / photo_frame / drip_clock / calendar / window_sill / shop_door
 */
export const BACKDROP_NOTES: { id: string; object: string; minRebirths: number; text: string }[] = [
  // ── 窓の月（満ち欠け 0〜7） ──
  { id: 'bd_moon_0', object: 'window_moon', minRebirths: 0, text: 'ほそい、ほそい三日月。ソルベールの月は、ずっとこの形のまま。' },
  { id: 'bd_moon_1', object: 'window_moon', minRebirths: 1, text: '月が、ほんの少しふくらんだ。街のみんなが窓から顔を出している。' },
  { id: 'bd_moon_2', object: 'window_moon', minRebirths: 2, text: '半分の月。光が床まで届いて、ミルティの影がのびた。' },
  { id: 'bd_moon_3', object: 'window_moon', minRebirths: 3, text: '十日ごろの月。欠けたところのふちが、まつげみたいにふるえている。' },
  { id: 'bd_moon_4', object: 'window_moon', minRebirths: 4, text: '十三夜の月。ノエル爺のこよみが、ここでずっと止まっていた形。' },
  { id: 'bd_moon_5', object: 'window_moon', minRebirths: 5, text: 'もうすぐ満月。月の光が、まぶたをすかした朝の光に少し似てきた。' },
  { id: 'bd_moon_6', object: 'window_moon', minRebirths: 6, text: '欠けているのは、あとひとかけらだけ。その穴は、ちょうど鍵穴の形をしている。' },
  { id: 'bd_moon_7', object: 'window_moon', minRebirths: 7, text: 'まんまるの月。ソルベールではじめての満月。どこかで、カーテンのあく音がした。' },

  // ── 棚の写真立て ──
  { id: 'bd_photo_0', object: 'photo_frame', minRebirths: 0, text: 'うらがえしの写真立て。ミルティに聞くと「まだ、見ちゃだめなの」と言われた。' },
  { id: 'bd_photo_3', object: 'photo_frame', minRebirths: 3, text: '写真立てが、少しだけ斜めにずれている。だれかが一度、そっと持ち上げたみたい。' },
  { id: 'bd_photo_6', object: 'photo_frame', minRebirths: 6, text: '写真立てがおもてを向いている。さくらの下で、白いリボンを結んだ手と手。' },

  // ── しずく時計 ──
  { id: 'bd_clock_0', object: 'drip_clock', minRebirths: 0, text: 'ぽたん、ぽたん。一秒にひとしずく。止まったことは一度もない。' },
  { id: 'bd_clock_2', object: 'drip_clock', minRebirths: 2, text: 'しずく時計の管に、小さなテープがはってある。「ひかり　さま」。' },
  { id: 'bd_clock_5', object: 'drip_clock', minRebirths: 5, text: 'しずくの落ちる間がのびてきた。もうすぐ、そそがなくてもよくなるのかもしれない。' },

  // ── 壁のカレンダー ──
  { id: 'bd_cal_0', object: 'calendar', minRebirths: 0, text: 'しずくの月、ふつか。何度見ても、ふつか。' },
  { id: 'bd_cal_1', object: 'calendar', minRebirths: 1, text: 'カレンダーが一枚めくれている。めくった跡に、ミルティのはなまる。' },
  { id: 'bd_cal_4', object: 'calendar', minRebirths: 4, text: '「わすれなの月」のページ。来月のところに、だれかの字で「さくらの月」と書き足してある。' },
  { id: 'bd_cal_7', object: 'calendar', minRebirths: 7, text: 'さいごのページは、日付のかわりに「あさ」とだけ書いてある。' },

  // ── 窓辺 ──
  { id: 'bd_sill_0', object: 'window_sill', minRebirths: 0, text: 'からっぽの植木鉢。季節のない街では、なにを植えたらいいかわからない。' },
  { id: 'bd_sill_2', object: 'window_sill', minRebirths: 2, text: '植木鉢に、さくらの花びらが一枚。窓はしまっているのに。' },
  { id: 'bd_sill_5', object: 'window_sill', minRebirths: 5, text: '植木鉢から、小さな芽がでている。ミルティは毎晩ミルクティーをあげようとして止められている。' },
  { id: 'bd_sill_7', object: 'window_sill', minRebirths: 7, text: '小さなさくらの木に、つぼみがひとつ。むこうの春と、同じ色。' },

  // ── お店のドア ──
  { id: 'bd_door_0', object: 'shop_door', minRebirths: 0, text: 'ドアのベル。お客さんが来ると、ちりんと鳴る。あなたが来ると、ちりりんと二回鳴る。' },
  { id: 'bd_door_4', object: 'shop_door', minRebirths: 4, text: 'ドアのすきまに、ポストンの手紙が一通はさまっている。宛名は「ミルティへ」。' },
  { id: 'bd_door_7', object: 'shop_door', minRebirths: 7, text: 'ドアの札が「いってきます」になっている。うらがえすと「おかえりなさい」。' },
];
