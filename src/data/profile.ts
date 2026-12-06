import type { ProfileEntry } from './schema';

/** ミルティのプロフィール。下にいくほど解放条件が厳しく、核心に近づく。 */
export const PROFILE: ProfileEntry[] = [
  {
    id: 'pf_name',
    label: 'なまえ',
    value: 'ミルティ・ルミエール（Milty Lumière）',
    unlock: { type: 'always' },
  },
  {
    id: 'pf_job',
    label: 'おしごと',
    value: '「月のおかしやさん」の見習い魔法菓子職人。スターシュガー・プッシャーの番人もかねている。',
    unlock: { type: 'always' },
  },
  {
    id: 'pf_age',
    label: 'ねんれい',
    value: '？？？（本人いわく「たぶん、おねえさん」）',
    unlock: { type: 'always' },
  },
  {
    id: 'pf_height',
    label: 'しんちょう',
    value: '138cm＋ユニコーンの角（3cm）。角はぜったいに数に入れてほしい。',
    unlock: { type: 'affection', value: 5 },
  },
  {
    id: 'pf_likes',
    label: 'すきなもの',
    value: 'ミルクティー、いちごミルクのマカロン、ほしくずキャンディ、おはなしの「つづき」',
    unlock: { type: 'affection', value: 5 },
  },
  {
    id: 'pf_dislikes',
    label: 'にがてなもの',
    value: 'まっくらで音のしない部屋、レモンドロップ（なめると、どこかへ行っちゃいそうになる）',
    unlock: { type: 'affection', value: 20 },
  },
  {
    id: 'pf_catchphrase',
    label: 'くちぐせ',
    value: '「ぽわっと、いっちゃお！」――元気が出るおまじない。だれかに教えてもらった気がする。',
    unlock: { type: 'totalEarned', value: 4000 },
  },
  {
    id: 'pf_birthday',
    label: 'たんじょうび',
    value: 'さくらの月 ？日（ソルベールに春は来ないので、まだお祝いしたことがない）',
    unlock: { type: 'item', itemId: 'sw_cake_birthday' },
  },
  {
    id: 'pf_treasure',
    label: 'たからもの',
    value: '手首の白いリボン。おふろでも、ぜったいにはずさない。',
    unlock: { type: 'affection', value: 60 },
  },
  {
    id: 'pf_ribbon',
    label: '白いリボンのこと',
    value: 'ひとつのリボンをふたつに切った、その片方。「おきたら、ほどいてあげる」という約束といっしょに結ばれた。もう片方は、約束した人の手首にある。',
    unlock: { type: 'item', itemId: 'me_ribbon_half' },
  },
  {
    id: 'pf_dream',
    label: 'ゆめ',
    value: '満月クッキーを焼くこと。それから、スタンプカードの十こめを、だれかといっしょに押すこと。',
    unlock: { type: 'item', itemId: 'me_stamp_card' },
  },
  {
    id: 'pf_secret',
    label: 'ひみつ',
    value: 'いつからこの街にいるのか、思い出せない。目をとじると、ときどき「ぴっ、ぴっ」という音がきこえる。',
    unlock: { type: 'affection', value: 250 },
  },
  {
    id: 'pf_name_origin',
    label: 'なまえのゆらい',
    value: '「みるてぃ」は、小さいころミルクティーをうまく言えなかったときの呼びかた。「ルミエール」は、とおい国のことばで「ひかり」。',
    unlock: {
      type: 'all',
      conditions: [
        { type: 'item', itemId: 'me_milktea_can' },
        { type: 'item', itemId: 'me_wristband' },
      ],
    },
  },
  {
    id: 'pf_true_name',
    label: 'ほんとうのなまえ',
    value: 'ひかり。ながい眠りのなかで、大切な人が毎晩話してくれた絵本の主人公「ミルティ」になって、夢の街でお店をひらいていた女の子。',
    unlock: {
      type: 'all',
      conditions: [
        { type: 'item', itemId: 'un_lost_letter' },
        { type: 'rebirths', value: 4 },
      ],
    },
  },
  {
    id: 'pf_you',
    label: 'あなたのこと',
    value: '毎晩となりで、おはなしのつづきを話してくれた人。ゆめコインがあたたかいのは、あなたが一度も、ひかりのことを忘れなかったから。',
    unlock: {
      type: 'all',
      conditions: [
        { type: 'rebirths', value: 5 },
        { type: 'affection', value: 5000 },
      ],
    },
  },
  {
    id: 'pf_morning',
    label: 'あさのこと',
    value: 'もう、こわくない。目がさめても、覚えていてもらえた夢は消えないから。「いってきます」と「おかえり」を、どっちも言えるようになった。',
    unlock: { type: 'item', itemId: 'mo_last_piece' },
  },
];
