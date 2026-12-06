import type { CollectionSet } from './schema';

/**
 * コレクションのセット。そろえるとボーナス（実効果はロジック担当が接続。ここはテキストのみ）。
 * セット名はネタバレにならないよう、真相に関わるものはぼかした名前にしている
 * （例：「ひかりの病室の記憶」→「まっしろなおへやの記憶」）。
 * ひとつのアイテムが複数のセットに入ることはない（tests/data で検査）。
 */
export const COLLECTION_SETS: CollectionSet[] = [
  {
    id: 'set_macaron',
    name: 'マカロンセット',
    itemIds: [
      'sw_macaron_strawberry', 'sw_macaron_lavender', 'sw_macaron_mint',
      'sw_macaron_lemon', 'sw_macaron_sky', 'sw_macaron_dawn',
    ],
    bonusText: 'ショーケースがマカロンでいっぱい！ スターシュガーの獲得が すこし ふえるよ。',
  },
  {
    id: 'set_showcase',
    name: 'おかしやさんのショーケース',
    itemIds: [
      'sw_cupcake_cloud', 'sw_cupcake_mint', 'sw_candy_starpop', 'sw_cake_milktea',
      'sw_donut_ring', 'sw_pudding_moon', 'sw_candy_lemon',
    ],
    bonusText: 'お店のたなが にぎやかに。たからものが盤面に出やすくなるよ。',
  },
  {
    id: 'set_constellation',
    name: '星座のかけら',
    itemIds: ['st_fragment_small', 'st_ursa_minor', 'st_round_stool', 'st_polaris', 'st_twin_pendant'],
    bonusText: '夜空に星座がうかぶよ。ほしのゲートが すこし ひろくなる。',
  },
  {
    id: 'set_fortune',
    name: 'ほしうらないの星',
    itemIds: ['st_kompeito', 'st_wishing', 'st_shooting_tail', 'st_reach', 'st_triple'],
    bonusText: 'ほしうらないの星が味方に。スロットのリーチが すこし 来やすくなるよ。',
  },
  {
    id: 'set_white_room',
    name: 'まっしろなおへやの記憶',
    itemIds: [
      'me_glass_drop', 'st_heartbeat', 'me_call_button', 'mo_moonstone',
      'me_wristband', 'me_paper_cranes', 'sw_cake_birthday',
    ],
    bonusText: 'ぴっ、ぴっ、の音が やさしくきこえる。なかよし度が すこし あがりやすくなるよ。',
  },
  {
    id: 'set_promise',
    name: 'やくそくのかけら',
    itemIds: [
      'me_ribbon_half', 'me_stamp_card', 'me_letter_unfinished', 'me_obidome',
      'me_photo_frame', 'me_class_card', 'me_cherry_petal',
    ],
    bonusText: 'いつかの約束が、ちかくに感じる。月のかけらが すこし ふえるよ。',
  },
  {
    id: 'set_picturebook',
    name: '絵本『月のおかしやさん』',
    itemIds: ['me_picturebook', 'me_crayon_sky', 'un_horn', 'me_wish_notebook', 'me_music_box', 'me_milktea_can'],
    bonusText: 'おはなしの つづきが 読める気がする。ミルティのおしゃべりが ふえるよ。',
  },
  {
    id: 'set_bedtime',
    name: 'おやすみのしたく',
    itemIds: ['me_pajama_button', 'mo_nightcap', 'me_alarm_clock', 'st_lyra'],
    bonusText: 'ぐっすり眠れそう。おるすばんの あいだの おみやげが すこし ふえるよ。',
  },
  {
    id: 'set_postoffice',
    name: 'ポストンの郵便局',
    itemIds: ['un_stamp', 'un_postbag', 'un_bell', 'un_lost_letter', 'un_postmark_wake'],
    bonusText: '手紙がちゃんと とどくようになったよ。ミッションのごほうびが すこし ふえる。',
  },
  {
    id: 'set_unicorn',
    name: 'ユニコーンの夜',
    itemIds: ['un_mane', 'un_horseshoe', 'un_carousel', 'un_rein'],
    bonusText: 'ユニコーンが夜空をかけるよ。ユニコーンコインが すこし 出やすくなる。',
  },
  {
    id: 'set_workshop',
    name: 'おかし工房のどうぐ',
    itemIds: ['mo_pot', 'sw_sugar_drop', 'me_spoon', 'mo_lantern'],
    bonusText: 'おなべの火かげんが じょうずに。工房の両替が すこし おとくになるよ。',
  },
  {
    id: 'set_moon',
    name: '月の満ち欠け',
    itemIds: [
      'mo_dewdrop', 'mo_crescent_cookie', 'mo_calendar', 'mo_halo', 'mo_waxing_charm',
      'mo_tear', 'mo_last_piece', 'sw_cookie_fullmoon',
    ],
    bonusText: 'まんまるの月が、お店をてらすよ。ジャックポットのたまりかたが すこし はやくなる。',
  },
  {
    id: 'set_dawn',
    name: 'あさのはじまり',
    itemIds: ['me_dawn_key', 'st_morning_star', 'st_nameless'],
    bonusText: 'おはよう、と、おかえり。ぜんぶの獲得が すこし ふえるよ。',
  },
];
