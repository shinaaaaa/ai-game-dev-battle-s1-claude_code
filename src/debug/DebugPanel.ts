import type { GameAPI, StageAPI } from '../core/contracts';
import { bus } from '../core/events';
import { SAVE_KEY, store } from '../core/store';
import type { CoinKind } from '../core/types';
import { formatNumber } from '../game/format';
import { SLOT_ROLES } from '../game/slot';

/**
 * デバッグパネル。store.settings.debugEnabled が true か URL に ?debug=1 がある時だけ 🐞 ボタンを表示。
 * テックリードが main.ts から mountDebugPanel(uiRoot, game, stage) を呼ぶ。
 */

const STYLE_ID = 'hp-debug-style';
const CSS = `
.hp-debug-btn{position:absolute;top:56px;right:8px;z-index:9000;width:36px;height:36px;border-radius:50%;
  border:2px solid #fff;background:rgba(201,182,255,.9);font-size:18px;line-height:1;cursor:pointer;
  box-shadow:0 2px 8px rgba(91,74,120,.35);pointer-events:auto}
.hp-debug-panel{position:absolute;top:98px;right:8px;z-index:9001;width:min(300px,calc(100% - 16px));max-height:70%;
  overflow:auto;background:rgba(255,246,233,.97);border:2px solid #c9b6ff;border-radius:14px;padding:8px;
  font-size:12px;color:#5b4a78;box-shadow:0 4px 16px rgba(91,74,120,.35);pointer-events:auto;touch-action:pan-y}
.hp-debug-panel h4{margin:6px 2px 4px;font-size:12px}
.hp-debug-panel .row{display:flex;flex-wrap:wrap;gap:4px}
.hp-debug-panel button{flex:1 1 auto;min-width:64px;padding:6px 4px;border:none;border-radius:8px;
  background:#ffd9ec;color:#5b4a78;font:inherit;font-weight:700;cursor:pointer}
.hp-debug-panel button:active{transform:scale(.96)}
.hp-debug-panel button.danger{background:#ffb3b3}
.hp-debug-panel .info{font-family:ui-monospace,monospace;font-size:11px;white-space:pre-wrap;
  background:#fff;border-radius:8px;padding:4px 6px;margin-top:4px}
`;

function debugRequested(): boolean {
  if (store.settings.debugEnabled) return true;
  try {
    return new URLSearchParams(location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

export function mountDebugPanel(root: HTMLElement, game: GameAPI, stage: StageAPI): void {
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const btn = document.createElement('button');
  btn.className = 'hp-debug-btn';
  btn.type = 'button';
  btn.textContent = '🐞';
  btn.title = 'デバッグ';

  const panel = document.createElement('div');
  panel.className = 'hp-debug-panel';
  panel.hidden = true;

  // パネル操作が盤面へのタップ（コイン投入）にならないように
  for (const el of [btn, panel]) {
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  const info = document.createElement('div');
  info.className = 'info';

  const section = (title: string, buttons: Array<[string, () => void, string?]>) => {
    const h = document.createElement('h4');
    h.textContent = title;
    const row = document.createElement('div');
    row.className = 'row';
    for (const [label, fn, cls] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        try {
          fn();
        } catch (err) {
          console.error('[debug]', err);
        }
        renderInfo();
      });
      row.appendChild(b);
    }
    panel.append(h, row);
  };

  const kinds: Array<[string, CoinKind]> = [
    ['⭐ほし', 'star'], ['🌙つき', 'moon'], ['💗ハート', 'heart'], ['🦄ユニコーン', 'unicorn'], ['🌈にじ', 'rainbow'],
  ];

  section('ゆめコイン / シュガー / 月のかけら', [
    ['コイン+1000', () => game.debug.addCoins(1e3)],
    ['コイン+100万', () => game.debug.addCoins(1e6)],
    ['シュガー+1万', () => game.debug.addSugar(1e4)],
    ['シュガー+1億', () => game.debug.addSugar(1e8)],
    ['シュガー+1兆', () => game.debug.addSugar(1e12)],
    ['かけら+100', () => game.debug.addShards(100)],
  ]);
  section('イベント', [
    ['フィーバー', () => game.debug.forceFever()],
    ['ゲート入賞', () => game.debug.forceChucker()],
    ['JP抽選(当)', () => game.debug.forceJackpot(true)],
    ['JP抽選(外)', () => game.debug.forceJackpot(false)],
    ['JP抽選', () => game.debug.forceJackpot()],
  ]);
  section('スロット（役を指定）', SLOT_ROLES.map((r) => [r.label, () => game.debug.forceSlot(r.id)] as [string, () => void])
    .concat([['ハズレ', () => game.debug.forceSlot('miss')]]));
  section('特殊コイン投下', kinds.map(([l, k]) => [l, () => game.debug.dropSpecial(k)] as [string, () => void]));
  section('解放', [
    ['全要素アンロック', () => game.debug.unlockAll()],
    ['なかよしMAX', () => game.debug.maxAffection()],
    ['ミッション全達成', () => game.debug.completeAllMissions()],
    ['衣装全解放', () => game.debug.unlockAllOutfits()],
  ]);
  section('時間スキップ（オフライン報酬）', [
    ['+1時間', () => game.debug.setTimeSkip(3600)],
    ['+8時間', () => game.debug.setTimeSkip(8 * 3600)],
  ]);
  section('セーブ', [
    ['いますぐセーブ', () => game.save()],
    [
      'セーブ削除',
      () => {
        if (!confirm('セーブデータを削除して最初からにしますか？')) return;
        try {
          localStorage.removeItem(SAVE_KEY);
          localStorage.removeItem('hoshikuzu-parade/ui-prefs/v1');
        } catch {
          /* noop */
        }
        game.resetAll();
        location.reload();
      },
      'danger',
    ],
  ]);
  panel.appendChild(info);

  function renderInfo() {
    if (panel.hidden) return;
    const d = store.data;
    const g = game.getDerived();
    const r = game.getRebirthPreview();
    const e = game.getEconomy();
    info.textContent = [
      `coins ${formatNumber(d.coins)} / earned ${formatNumber(d.totalEarned)} bet ${formatNumber(e.bet)}`,
      `sugar ${formatNumber(d.sugar)} run ${formatNumber(e.runSugar)} rate ${e.exchangeRate}`,
      `slot stock ${e.slotStock}${e.slotBusy ? ' (spin)' : ''} pool ${formatNumber(e.jackpotPool)} jp ${(e.jackpotWinRate * 100).toFixed(0)}%`,
      `auto ${g.autoDropPerSec.toFixed(2)}/s sp ${(g.specialRate * 100).toFixed(1)}% gate ${d.stats.chuckerIn ?? 0} jpWin ${d.stats.jackpotWins ?? 0}`,
      `gauge ${(d.feverGauge * 100).toFixed(0)}% fever ${g.inFever ? (g.feverRemainMs / 1000).toFixed(1) + 's' : '-'}`,
      `shards ${d.moonShards} (+${d.stats.pendingShards ?? 0}) rebirths ${d.rebirths} ${r.available ? '→+' + r.shards : ''}`,
      `affection ${d.affection.toFixed(1)} items ${Object.keys(d.collection).length} board ${stage.getCoinCount()}`,
    ].join('\n');
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    renderInfo();
  });

  root.append(btn, panel);

  const updateVisibility = () => {
    const on = debugRequested();
    btn.style.display = on ? '' : 'none';
    if (!on) panel.hidden = true;
  };
  updateVisibility();
  bus.on('settings:changed', updateVisibility);

  let last = 0;
  bus.on('state:changed', () => {
    const now = performance.now();
    if (now - last < 250) return;
    last = now;
    renderInfo();
  });
}
