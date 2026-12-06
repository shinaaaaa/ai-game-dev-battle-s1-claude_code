#!/usr/bin/env node
/**
 * E2E スモークテスト（Playwright、@playwright/test 不使用）。第2イテレーション（通貨分離・ゲート/スロット・
 * ムーンジャックポット・おかし工房・おねがいごと・きせかえ）対応版。
 *
 *   npm run test:e2e            … build → vite preview（E2E_PORT, 既定 4173）を起動 → テスト → 停止
 *   E2E_URL=http://localhost:4173/ node tests/e2e/smoke.cjs   … 起動済みサーバーに対して実行
 *
 * スクリーンショットは tests/e2e/screenshots/ に保存（git 管理外）。目視でレイアウト崩れを確認すること。
 *
 * 注意: GPU のないコンテナではソフトウェア描画で数fpsしか出ず、物理がリアルタイムより遅い。
 * 速度・体感はここでは判定せず、ロジックと DOM の状態だけを確認する。
 * ゲーム内の時間は Game の内部クロック（__game.game._clock）で測る。
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('playwright が見つかりません。`npm i -D playwright && npx playwright install chromium` してください。');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = path.join(__dirname, 'screenshots');
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE = process.env.E2E_URL || `http://localhost:${PORT}/`;
const SAVE_KEY = 'hoshikuzu-parade/save/v1';
const HEADLESS_ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
/** 外部フォント（Google Fonts）は環境によって取得できないので、その失敗だけはエラー扱いしない */
const IGNORABLE = [/fonts\.(googleapis|gstatic)\.com/];
/** ソフトウェア描画（swiftshader）由来の警告は無視する */
const IGNORABLE_WARN = [/GL Driver Message/, /GPU stall/, /WebGL/];

const results = [];
let failed = 0;
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  — ${detail}` : ''}`);
}

function waitForServer(url, timeoutMs = 30000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (Date.now() - t0 > timeoutMs) reject(new Error('preview server did not start'));
          else setTimeout(tryOnce, 300);
        });
    };
    tryOnce();
  });
}

async function startServerIfNeeded() {
  if (process.env.E2E_URL) return null;
  const alive = await waitForServer(BASE, 500).then(() => true, () => false);
  if (alive) return null;
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) throw new Error('dist がありません。先に npm run build してください');
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  const proc = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  await waitForServer(BASE);
  return proc;
}

/** ページを開いてコンソールのエラー・警告を集める */
async function openPage(browser, { width, height, mobile = false, query = '', init }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: mobile,
    isMobile: mobile,
  });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  const page = await ctx.newPage();
  const errors = [];
  const warnings = [];
  page.on('console', (m) => {
    const where = m.text() + ' ' + (m.location()?.url ?? '');
    if (m.type() === 'error' && !IGNORABLE.some((r) => r.test(where))) errors.push(m.text());
    if (m.type() === 'warning' && !IGNORABLE_WARN.some((r) => r.test(where))) warnings.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => {
    if (!IGNORABLE.some((x) => x.test(r.url()))) errors.push('requestfailed: ' + r.url());
  });
  await page.goto(BASE + query);
  await page.waitForSelector('.title-screen', { timeout: 60000 });
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  return { ctx, page, errors, warnings };
}

async function startGame(page) {
  await page.click('.title-screen', { position: { x: 20, y: 200 } });
  await page.waitForFunction(() => !document.querySelector('.title-screen'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
}

const game = (page, fn, arg) => page.evaluate(fn, arg);
const gclock = (page) => game(page, () => __game.game._clock);

/** ゲーム内クロックで ms 経過するまで待つ */
async function waitGameMs(page, ms) {
  const t = (await gclock(page)) + ms;
  await page.waitForFunction((t) => __game.game._clock >= t, t, { timeout: ms * 15 + 30000, polling: 100 });
}

/** スロット・ジャックポットが落ち着くまで待つ */
async function waitSlotIdle(page, timeout = 120000) {
  await page.waitForFunction(() => {
    const e = __game.game.getEconomy();
    return !e.slotBusy && e.slotStock === 0;
  }, null, { timeout, polling: 200 });
}

/** 盤面上で UI ルートに直接当たり、投入レーンに変換できる座標を探す */
async function findDropPoint(page) {
  return page.evaluate(() => {
    const root = document.getElementById('ui');
    const r = document.getElementById('app').getBoundingClientRect();
    for (let fy = 0.3; fy <= 0.75; fy += 0.05) {
      for (const fx of [0.5, 0.6, 0.4, 0.7, 0.3]) {
        const x = r.left + r.width * fx;
        const y = r.top + r.height * fy;
        const hit = document.elementFromPoint(x, y);
        if ((hit === root || hit?.classList.contains('fx-canvas')) && __game.stage.screenToDropX(x, y) !== null) return { x, y };
      }
    }
    return null;
  });
}

async function closeTopModal(page) {
  const n0 = await page.locator('.modal-backdrop:not(.closing)').count();
  const btn = page.locator('.modal-backdrop:not(.closing)').last().locator('.btn-close, .modal-x').first();
  await btn.click();
  await page.waitForFunction((n) => document.querySelectorAll('.modal-backdrop:not(.closing)').length < n, n0, { timeout: 5000 });
  await page.waitForTimeout(300);
}

async function closeAllModals(page) {
  for (let i = 0; i < 6 && (await page.locator('.modal-backdrop:not(.closing)').count()); i++) {
    if (await page.locator('.dialog-offline').count()) {
      await page.locator('.dialog-offline .btn-primary').click();
      await page.waitForTimeout(400);
      continue;
    }
    await closeTopModal(page);
  }
}

/** ナビ（バッジのきらめきアニメで「不安定」と判定されるので force で押す） */
const nav = (page, id) => page.click(`.nav-${id}`, { force: true });

/** レイアウトの自動チェック（はみ出し・重なり・文字切れ・スクロール） */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const app = document.getElementById('app').getBoundingClientRect();
    const R = (e) => e.getBoundingClientRect();
    const visible = (e) => {
      const r = R(e);
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const q = (s) => [...document.querySelectorAll(s)].filter(visible);
    const inside = (r, name) => {
      if (r.left < app.left - 1 || r.right > app.right + 1 || r.top < app.top - 1 || r.bottom > app.bottom + 1)
        out.push(`${name} が画面外にはみ出し (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
    };
    const overlap = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
    q('.hud .pill, .hud-sub, .fever, .nav-btn, .slot-body, .slot-jp').forEach((e, i) => inside(R(e), e.className + '#' + i));
    const navs = q('.nav-btn').map(R);
    for (let i = 0; i < navs.length; i++) for (let j = i + 1; j < navs.length; j++) if (overlap(navs[i], navs[j])) out.push(`nav ${i} と ${j} が重なり`);
    for (const e of q('.nav-label, .hud-num, .hud-cap, .fever-label, .tab, .btn, .slot-jp-num')) {
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(`「${e.textContent.trim().slice(0, 16)}」が切れている`);
    }
    const pills = q('.hud-row .pill').map(R);
    if (pills.length === 2 && overlap(pills[0], pills[1])) out.push('HUD のコインとシュガーが重なり');
    const pairs = [
      ['.hud-row', '.slot-body'], ['.fever', '.slot-body'], ['.slot-body', '.chara-btn'], ['.slot-body', '.nav'],
      ['.hud-row', '.nav'], ['.fever', '.chara-btn'], ['.toast', '.nav'], ['.toast', '.hud-row'],
      // おしらせカード・吹き出しはスロット（保留ランプ含む）に重ならない
      ['.notice', '.slot-body'], ['.notice', '.slot-stock'], ['.bubble.show', '.slot-body'], ['.bubble.show', '.slot-stock'],
    ];
    for (const [a, b] of pairs) for (const ea of q(a)) for (const eb of q(b)) if (overlap(R(ea), R(eb))) out.push(`${a} と ${b} が重なり`);
    q('.modal-box').forEach((e) => inside(R(e), 'modal-box'));
    for (const m of q('.modal-body')) {
      if (m.scrollHeight > m.clientHeight + 2 && !/(auto|scroll)/.test(getComputedStyle(m).overflowY)) out.push('モーダルの中身がスクロールできない');
    }
    return out;
  });
}

async function run() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await startServerIfNeeded();
  const browser = await chromium.launch({ args: HEADLESS_ARGS });
  const allWarnings = new Set();
  try {
    /* ───────── 1. 起動・タイトル・投入・おまけ・モーダル（スマホ縦 390x844） ───────── */
    console.log('\n[1] 起動 / タイトル / 投入 / おまけ / モーダル (390x844 touch)');
    {
      const { ctx, page, errors, warnings } = await openPage(browser, { width: 390, height: 844, mobile: true });
      const credits = await page.evaluate(() => document.querySelector('.title-ai')?.textContent ?? '');
      check('タイトルに AI 生成表記', /AI/.test(credits) && /生成/.test(credits), credits.slice(0, 30) + '…');
      await page.screenshot({ path: path.join(SHOTS, '390x844_title.png') });

      // タイトルからクレジット（タップでゲームが始まらないこと）
      await page.click('.title-link');
      await page.waitForSelector('.panel-credits', { timeout: 5000 });
      const ctext = await page.textContent('.panel-credits');
      check('クレジットに AI 生成表記', /AI（生成AIおよび音声合成技術）によって生成/.test(ctext));
      check('クレジットに免責事項', /免責事項/.test(ctext) && /現状有姿/.test(ctext));
      check('クレジットに VOICEVOX:春日部つむぎ', ctext.includes('VOICEVOX:春日部つむぎ'));
      await closeTopModal(page);
      check('クレジットを閉じてもタイトルのまま', (await page.locator('.title-screen:not(.closing)').count()) === 1);

      await startGame(page);
      check('タイトルをタップして開始', (await page.locator('.title-screen').count()) === 0);
      const audio = await game(page, () => __game.audio.debugState());
      check('タップで AudioContext が解錠', audio.contextState === 'running' && audio.unlocked, JSON.stringify({ state: audio.contextState, bgm: audio.bgm }));
      const hud0 = await page.textContent('.hud');
      check('HUD にゆめコインとスターシュガー', /ゆめコイン/.test(hud0) && /スターシュガー/.test(hud0) && !/NaN|undefined/.test(hud0), hud0.replace(/\s+/g, ' ').slice(0, 60));

      // 投入：物理を止めて（獲得による増加を除外して）比較する。1回の投入でベット枚を消費する
      const pt = await findDropPoint(page);
      check('投入できる座標がある', !!pt, JSON.stringify(pt));
      if (pt) {
        await game(page, () => __game.stage.setPaused(true));
        const before = await game(page, () => ({ coins: __game.store.data.coins, board: __game.stage.getCoinCount(), bet: __game.game.getEconomy().bet, perTap: __game.game.getExtra().perTap, dropped: __game.store.data.stats.dropped ?? 0 }));
        // 吹き出し・トースト・背景の小物がたまたま重なっていたら、座標を探し直す
        let after;
        for (let i = 0; i < 4; i++) {
          const p = i === 0 ? pt : (await findDropPoint(page)) ?? pt;
          await page.touchscreen.tap(p.x, p.y);
          await page.waitForTimeout(200);
          after = await game(page, () => ({ coins: __game.store.data.coins, board: __game.stage.getCoinCount(), dropped: __game.store.data.stats.dropped ?? 0 }));
          if (after.dropped !== before.dropped) break;
          await page.waitForTimeout(1500);
        }
        check('投入で所持コインがベット×枚数だけ減る', after.coins === before.coins - before.bet * before.perTap, `${before.coins} → ${after.coins} (bet ${before.bet})`);
        check('投入で盤面の枚数が増える', after.board === before.board + before.perTap, `${before.board} → ${after.board}`);
        check('投入回数が記録される', after.dropped === before.dropped + before.perTap);

        // 所持0・盤面が動いている（スロット回転中）ときは、おまけは出ない
        await game(page, () => {
          __game.store.data.coins = 0;
          __game.game.debug.forceSlot('miss');
        });
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(200);
        const busy = await game(page, () => ({ coins: __game.store.data.coins, omake: __game.store.data.stats.omake ?? 0 }));
        check('スロット回転中はおまけが出ない（連打の抜け道にならない）', busy.coins === 0 && busy.omake === 0, JSON.stringify(busy));
        // 盤面が落ち着いたら、所持0・シュガー0でもおまけで遊び続けられる
        await waitSlotIdle(page);
        await game(page, () => {
          __game.store.data.coins = 0;
          __game.store.data.sugar = 0;
        });
        await waitGameMs(page, 2800);
        let omake;
        for (let i = 0; i < 4; i++) {
          const p = i === 0 ? pt : (await findDropPoint(page)) ?? pt;
          await page.touchscreen.tap(p.x, p.y);
          await page.waitForTimeout(200);
          omake = await game(page, () => ({ coins: __game.store.data.coins, omake: __game.store.data.stats.omake ?? 0 }));
          if (omake.omake > 0) break;
          await page.waitForTimeout(1500);
        }
        check('所持0・シュガー0でも、落ち着けばおまけが補充されて投入できる', omake.omake >= 1 && omake.coins > 0, JSON.stringify(omake));
        await game(page, () => __game.stage.setPaused(false));
      }
      await page.screenshot({ path: path.join(SHOTS, '390x844_main.png') });

      // ほしのゲート → スロット保留 → 回転 → 役の払い出し
      {
        const s0 = await game(page, () => ({ sugar: __game.store.data.sugar, spins: __game.store.data.stats.slotSpins ?? 0, wins: __game.store.data.stats.slotWins ?? 0 }));
        await game(page, () => __game.game.debug.forceSlot('sugarM'));
        const spinning = await page.waitForSelector('.slot.spinning', { timeout: 5000 }).then(() => true, () => false);
        check('スロット: 回転演出が始まる', spinning);
        const banner = await page.waitForSelector('.slot.win, .slot-win', { timeout: 60000 }).then(() => true, () => false);
        await waitSlotIdle(page);
        const s1 = await game(page, () => ({ sugar: __game.store.data.sugar, spins: __game.store.data.stats.slotSpins ?? 0, wins: __game.store.data.stats.slotWins ?? 0 }));
        check('スロット: 役「シュガーたくさん」でシュガーが増える', s1.sugar > s0.sugar && s1.spins >= s0.spins + 1 && s1.wins >= s0.wins + 1, JSON.stringify({ s0, s1 }));
        check('スロット: 当たりの表示', banner);
        // ゲート入賞で保留が貯まり、最大4を超えた分はあふれる
        await game(page, () => { for (let i = 0; i < 8; i++) __game.game.debug.forceChucker(); });
        const st = await game(page, () => ({ e: __game.game.getEconomy(), lamps: document.querySelectorAll('.slot .lamp.on').length }));
        check('ゲート入賞: 保留は最大4（あふれても壊れない）', st.e.slotStock <= st.e.slotStockMax && st.lamps <= 4 && st.e.slotBusy, JSON.stringify({ stock: st.e.slotStock, lamps: st.lamps }));
        await page.screenshot({ path: path.join(SHOTS, '390x844_slot.png') });
        await waitSlotIdle(page, 240000);
        check('ゲート入賞: 保留をすべて消化する', true);
      }

      // おかし工房（両替）→ シュガーで強化を買う
      {
        await game(page, () => __game.game.debug.addCoins(1000));
        await nav(page, 'upgrades');
        await page.waitForSelector('.panel-upgrades .kobo');
        const e0 = await game(page, () => ({ coins: __game.store.data.coins, sugar: __game.store.data.sugar, rate: __game.game.getEconomy().exchangeRate }));
        await page.locator('.panel-upgrades .kobo-chip', { hasText: '100まい' }).click();
        await page.locator('.panel-upgrades .btn-kobo').click({ force: true });
        await page.waitForTimeout(400);
        if (await page.locator('.modal-dialog .btn-danger').count()) await page.locator('.modal-dialog .btn-danger').click();
        const e1 = await game(page, () => ({ coins: __game.store.data.coins, sugar: __game.store.data.sugar, exchanged: __game.store.data.stats.exchanged ?? 0 }));
        check('おかし工房: ゆめコイン100枚をシュガーに両替', e1.coins === e0.coins - e1.exchanged && e1.exchanged > 0 && e1.exchanged <= 100 && e1.sugar > e0.sugar,
          `coins ${e0.coins}→${e1.coins} sugar ${e0.sugar}→${e1.sugar} (rate ${e0.rate})`);
        await page.screenshot({ path: path.join(SHOTS, '390x844_kobo.png') });

        await game(page, () => __game.game.debug.addSugar(500));
        await page.waitForTimeout(300);
        const u0 = await game(page, () => ({ sugar: __game.store.data.sugar, up: __game.game.getUpgrades().find((u) => !u.locked && u.affordable && u.currency === 'sugar') }));
        const card = page.locator('.panel-upgrades .btn-buy.ready').first();
        const hasBuy = (await card.count()) > 0;
        if (hasBuy) {
          await card.click({ force: true });
          await page.waitForTimeout(400);
        }
        const u1 = await game(page, (id) => ({ sugar: __game.store.data.sugar, bought: __game.store.data.stats.upgradesBought ?? 0, lv: __game.store.data.upgrades[id] ?? 0 }), u0.up?.id);
        check('シュガーで強化を買える', hasBuy && u1.bought >= 1 && u1.sugar < u0.sugar && u1.lv >= 1, JSON.stringify({ id: u0.up?.id, before: u0.sugar, after: u1.sugar, lv: u1.lv }));
        await closeAllModals(page);
      }

      // おねがいごと（ミッション）の受け取り
      {
        await game(page, () => __game.game.debug.completeAllMissions());
        await page.waitForTimeout(300);
        const badge = await page.evaluate(() => document.querySelector('.nav-missions .nav-badge')?.hidden === false);
        check('おねがいごと: 受け取れるとバッジが出る', badge);
        await nav(page, 'missions');
        await page.waitForSelector('.panel-missions');
        const m0 = await game(page, () => ({ sugar: __game.store.data.sugar, claimed: __game.store.data.stats.missionsClaimed ?? 0 }));
        await page.locator('.panel-missions .mis-card .btn-claim').first().click({ force: true });
        await page.waitForTimeout(800);
        const m1 = await game(page, () => ({ sugar: __game.store.data.sugar, claimed: __game.store.data.stats.missionsClaimed ?? 0 }));
        check('おねがいごと: 1つ受け取る', m1.claimed === m0.claimed + 1 && m1.sugar > m0.sugar, JSON.stringify({ m0, m1 }));
        await page.screenshot({ path: path.join(SHOTS, '390x844_missions.png') });
        await page.locator('.panel-missions .btn-claim-all').click({ force: true });
        await page.waitForTimeout(900);
        const m2 = await game(page, () => ({ left: __game.game.getMissions().filter((m) => m.done && !m.claimed).length, outfits: __game.store.data.outfits }));
        check('おねがいごと: まとめて受け取る（衣装の報酬も入る）', m2.left === 0 && m2.outfits.includes('pajama'), JSON.stringify(m2));
        await closeAllModals(page);
      }

      // きせかえ
      {
        await game(page, () => __game.game.debug.unlockAllOutfits());
        await nav(page, 'profile');
        await page.waitForSelector('.panel-profile');
        await page.locator('.panel-profile .tab', { hasText: 'きせかえ' }).click();
        await page.waitForSelector('.outfit-card');
        const o0 = await game(page, () => __game.store.data.outfit);
        await page.locator('.outfit-card.owned:not(.worn)').first().click({ force: true });
        await page.locator('.outfit-action .btn-primary').click({ force: true });
        await page.waitForTimeout(400);
        const o1 = await game(page, () => ({ outfit: __game.store.data.outfit, worn: document.querySelectorAll('.outfit-card.worn').length }));
        check('きせかえ: 衣装を着替えられる', o1.outfit !== o0 && o1.worn === 1, `${o0} → ${o1.outfit}`);
        await page.screenshot({ path: path.join(SHOTS, '390x844_outfit.png') });
        await closeAllModals(page);
      }

      // 各モーダルの開閉（裏の盤面にタップが貫通しない）
      const panels = [
        ['upgrades', 'panel-upgrades'],
        ['missions', 'panel-missions'],
        ['collection', 'panel-collection'],
        ['diary', 'panel-diary'],
        ['profile', 'panel-profile'],
        ['settings', 'panel-settings'],
      ];
      for (const [id, panel] of panels) {
        await nav(page, id);
        const opened = await page.waitForSelector(`.${panel}`, { timeout: 5000 }).then(() => true, () => false);
        await page.waitForTimeout(350);
        await page.screenshot({ path: path.join(SHOTS, `390x844_${panel}.png`) });
        let through = false;
        if (pt) {
          await game(page, () => __game.stage.setPaused(true));
          const c0 = await game(page, () => __game.stage.getCoinCount());
          await page.touchscreen.tap(pt.x, Math.min(pt.y, 140));
          await page.waitForTimeout(150);
          through = (await game(page, () => __game.stage.getCoinCount())) !== c0;
          await game(page, () => __game.stage.setPaused(false));
        }
        if (await page.locator(`.${panel}`).count()) await closeTopModal(page).catch(() => {});
        const closed = (await page.locator('.modal-backdrop:not(.closing)').count()) === 0;
        check(`モーダル ${panel} の開閉`, opened && closed && !through, through ? '裏にタップが貫通' : '');
      }
      // 設定 → クレジット（2段重ね）
      await nav(page, 'settings');
      await page.waitForSelector('.panel-settings');
      const setText = await page.textContent('.panel-settings');
      check('設定画面に AI 生成表記', /AI/.test(setText) && /生成/.test(setText));
      await page.locator('.panel-settings .btn-sub.btn-wide').click();
      await page.waitForSelector('.panel-credits');
      await closeTopModal(page);
      await closeTopModal(page);
      check('設定→クレジットの2段モーダルを閉じられる', (await page.locator('.modal-backdrop:not(.closing)').count()) === 0);

      check('コンソールエラー 0 件（シナリオ1）', errors.length === 0, errors.slice(0, 5).join(' | '));
      warnings.forEach((w) => allWarnings.add(w));
      await ctx.close();
    }

    /* ───────── 2. デバッグメニュー・ジャックポット・フィーバー上限・転生・リロード保持 ───────── */
    console.log('\n[2] デバッグ (?debug=1) / ジャックポット / フィーバー / 転生 / リロード後の保持');
    {
      const { ctx, page, errors, warnings } = await openPage(browser, { width: 390, height: 844, mobile: true, query: '?debug=1' });
      await startGame(page);
      check('デバッグボタンが表示される', await page.isVisible('.hp-debug-btn'));
      await page.click('.hp-debug-btn');
      const dbg = page.locator('.hp-debug-panel');
      const btn = (name) => dbg.getByRole('button', { name, exact: true });
      const c0 = await game(page, () => __game.store.data.coins);
      await btn('コイン+100万').click();
      const c1 = await game(page, () => __game.store.data.coins);
      check('デバッグ: コイン追加', c1 - c0 >= 1e6, `${c0} → ${c1}`);
      const s0 = await game(page, () => __game.store.data.sugar);
      await btn('シュガー+1万').click();
      check('デバッグ: シュガー追加', (await game(page, () => __game.store.data.sugar)) - s0 >= 1e4);
      await btn('かけら+100').click();
      check('デバッグ: かけら追加', (await game(page, () => __game.store.data.moonShards)) >= 100);
      await btn('全要素アンロック').click();
      const un = await game(page, () => ({
        locked: __game.game.getUpgrades().filter((u) => u.locked).length,
        items: Object.keys(__game.store.data.collection).length,
        diary: __game.store.data.diaryUnlocked.length,
      }));
      check('デバッグ: 全解放', un.locked === 0 && un.items >= 30 && un.diary >= 10, JSON.stringify(un));
      await btn('なかよしMAX').click();
      check('デバッグ: なかよしMAX', (await game(page, () => __game.game.getAffection().next)) === null);
      await btn('+1時間').click();
      const offline = await page.waitForSelector('.dialog-offline', { timeout: 5000 }).then(() => true, () => false);
      const offText = offline ? await page.textContent('.dialog-offline') : '';
      check('デバッグ: 時間スキップでおかえりダイアログ（シュガー）', offline && /スターシュガー/.test(offText) && !/NaN/.test(offText), offText.replace(/\s+/g, ' ').slice(0, 60));
      if (offline) {
        // デバッグパネルはモーダルより手前に重なるので、いったん閉じてから受け取る
        await page.click('.hp-debug-btn');
        await page.locator('.dialog-offline .btn-primary').click();
        await page.waitForTimeout(400);
        await page.click('.hp-debug-btn');
      }
      for (const kind of ['⭐ほし', '🦄ユニコーン']) await btn(kind).click();
      check('デバッグ: 特殊コイン投下', (await game(page, () => __game.stage.getCoinCount())) > 0);
      await page.click('.hp-debug-btn'); // パネルを閉じる

      // ムーンジャックポット（当たり）
      {
        await waitSlotIdle(page);
        const j0 = await game(page, () => ({ coins: __game.store.data.coins, wins: __game.store.data.stats.jackpotWins ?? 0, pool: __game.game.getEconomy().jackpotPool, bet: __game.game.getEconomy().bet }));
        await game(page, () => __game.game.debug.forceJackpot(true));
        const shown = await page.waitForSelector('.jp', { timeout: 5000 }).then(() => true, () => false);
        check('ジャックポット: 全画面演出が出る', shown);
        const won = await page.waitForSelector('.jp.win', { timeout: 60000 }).then(() => true, () => false);
        await page.screenshot({ path: path.join(SHOTS, '390x844_jackpot.png') });
        await waitSlotIdle(page);
        const j1 = await game(page, () => ({ coins: __game.store.data.coins, wins: __game.store.data.stats.jackpotWins ?? 0, pool: __game.game.getEconomy().jackpotPool }));
        // 当選額のうち最大120枚は盤面へ払い出され（拾うと戻る）、残りが直接加算される
        check('ジャックポット: 当選してプールが初期値に戻る', won && j1.wins === j0.wins + 1 && j1.coins >= j0.coins && j1.pool <= Math.max(j0.pool, 100 * j0.bet), JSON.stringify({ j0, j1 }));
        const closed = await page.waitForFunction(() => !document.querySelector('.jp'), null, { timeout: 20000 }).then(() => true, () => false);
        check('ジャックポット: 演出が閉じる', closed);
      }

      // フィーバー（スターシャワー）：延長されても基本時間の 1.5 倍で必ず終わる
      {
        const f = await game(page, () => {
          const g = __game.game;
          g.debug.forceFever();
          const dur = g.getExtra().feverDurationMs;
          // つきコイン回収とスロットのスターシャワー役で延長を重ねる
          for (let i = 0; i < 30; i++) g.onCoinCollected('moon', -1, -1);
          return { t0: g._clock, dur, remain: g.getDerived().feverRemainMs, cls: document.getElementById('ui').classList.contains('in-fever') };
        });
        check('フィーバー: 開始', f.remain > 0, `remain ${Math.round(f.remain)}ms`);
        await page.waitForTimeout(300);
        check('フィーバー: 画面がフィーバー表示', await game(page, () => document.getElementById('ui').classList.contains('in-fever')));
        await page.screenshot({ path: path.join(SHOTS, '390x844_fever.png') });
        await game(page, () => { for (let i = 0; i < 3; i++) __game.game.debug.forceSlot('fever'); });
        const remainMax = await game(page, () => __game.game.getDerived().feverRemainMs);
        check('フィーバー: 残り時間は基本の1.5倍以内', remainMax <= f.dur * 1.5 + 1, `${Math.round(remainMax)} <= ${f.dur * 1.5}`);
        await page.waitForFunction(() => !__game.game.getDerived().inFever, null, { timeout: f.dur * 1.5 * 15 + 30000, polling: 100 });
        const lasted = (await gclock(page)) - f.t0;
        // ポーリング間隔ぶん（ゲーム内で最大 1 秒程度）の誤差は許す
        check('フィーバー: feverDurationMs×1.5 以内に終わる', lasted <= f.dur * 1.5 + 1000, `${Math.round(lasted)}ms (上限 ${f.dur * 1.5})`);
        await waitSlotIdle(page, 240000);
      }

      // アプリがバックグラウンドに回ってもフィーバーが壊れない
      {
        await game(page, () => __game.game.debug.forceFever());
        await page.waitForTimeout(300);
        await game(page, () => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        const saved = await game(page, (k) => JSON.parse(localStorage.getItem(k)).stats.feverRemainMs, SAVE_KEY);
        await game(page, () => {
          __game.game.hiddenAt = Date.now() - 2 * 3600 * 1000; // 2時間離れていたことにする
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForTimeout(500);
        const bg = await game(page, () => ({ d: __game.game.getDerived(), offline: !!document.querySelector('.dialog-offline') }));
        check('バックグラウンド: 隠れたときにフィーバーの残りがセーブされる', saved > 0, `${saved}ms`);
        check('バックグラウンド: 戻るとフィーバー継続＋おかえり報酬', bg.d.inFever && bg.offline, JSON.stringify({ inFever: bg.d.inFever, remain: Math.round(bg.d.feverRemainMs), offline: bg.offline }));
        await closeAllModals(page);
        await page.waitForFunction(() => !__game.game.getDerived().inFever, null, { timeout: 300000, polling: 200 });
      }
      check('コンソールエラー 0 件（デバッグ操作）', errors.length === 0, errors.slice(0, 5).join(' | '));

      // 転生（UI から）。スロット回転中でも転生でき、スロットが固まらない
      await page.click('.hp-debug-btn');
      await btn('シュガー+1億').click();
      await page.click('.hp-debug-btn');
      await game(page, () => { __game.game.debug.forceSlot('sugarS'); __game.game.debug.forceChucker(); });
      await nav(page, 'upgrades');
      await page.waitForSelector('.panel-upgrades');
      await page.locator('.panel-upgrades .tab', { hasText: '満ち欠け' }).click();
      await page.waitForTimeout(300);
      const go = page.locator('.panel-upgrades .rebirth .btn-primary');
      check('転生ボタンが押せる', await go.isEnabled());
      await page.screenshot({ path: path.join(SHOTS, '390x844_rebirth.png') });
      await go.click({ force: true });
      await page.locator('.modal-dialog .btn-primary', { hasText: '満ちさせる' }).click();
      await page.waitForTimeout(800);
      const rb = await game(page, () => ({ rebirths: __game.store.data.rebirths, coins: __game.store.data.coins, sugar: __game.store.data.sugar, shards: __game.store.data.moonShards, eco: __game.game.getEconomy() }));
      check('転生できる（シュガーと保留はリセット）', rb.rebirths === 1 && rb.sugar === 0 && rb.eco.slotStock === 0 && !rb.eco.slotBusy, JSON.stringify({ rebirths: rb.rebirths, coins: rb.coins, sugar: rb.sugar, shards: rb.shards }));
      // 転生で打ち切られた回転の表示が残り続けないこと（その後の新しい入賞で回っているのは正常）
      await page.waitForTimeout(6000);
      let stuck = true;
      for (let i = 0; i < 6 && stuck; i++) {
        stuck = await game(page, () => !!document.querySelector('.slot.spinning') && !__game.game.getEconomy().slotBusy);
        if (stuck) await page.waitForTimeout(500);
      }
      check('転生後にスロット表示が固まらない', !stuck);
      await closeAllModals(page);

      // リロード後に所持コイン・シュガー・転生回数・衣装・フィーバーが保持される
      await game(page, () => {
        __game.game.debug.addCoins(123456);
        __game.game.debug.addSugar(777);
        __game.game.debug.unlockAllOutfits();
        __game.game.setOutfit('magical');
        __game.game.debug.forceFever();
        __game.game.save();
      });
      const saved = await game(page, () => ({ coins: __game.store.data.coins, sugar: __game.store.data.sugar, rebirths: __game.store.data.rebirths, outfit: __game.store.data.outfit, board: __game.stage.getSnapshot().coins.length }));
      await page.reload();
      await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
      const loaded = await game(page, () => ({
        coins: __game.store.data.coins,
        sugar: __game.store.data.sugar,
        rebirths: __game.store.data.rebirths,
        outfit: __game.store.data.outfit,
        board: __game.stage.getCoinCount(),
        inFever: __game.game.getDerived().inFever,
      }));
      check('リロード後も所持コインが保持', loaded.coins >= saved.coins && saved.coins >= 123456, `${saved.coins} → ${loaded.coins}`);
      check('リロード後もシュガーが保持', loaded.sugar >= saved.sugar && saved.sugar >= 777, `${saved.sugar} → ${loaded.sugar}`);
      check('リロード後も転生回数・衣装が保持', loaded.rebirths === 1 && loaded.outfit === saved.outfit, JSON.stringify({ rebirths: loaded.rebirths, outfit: loaded.outfit }));
      check('リロード後も盤面が復元', Math.abs(loaded.board - saved.board) <= Math.max(10, saved.board * 0.1), `${saved.board} → ${loaded.board}`);
      check('フィーバー中のリロードでフィーバーが再開', loaded.inFever);
      await startGame(page);
      check('コンソールエラー 0 件（リロード後）', errors.length === 0, errors.slice(0, 5).join(' | '));

      // データリセット（設定画面から、2段階確認）
      await closeAllModals(page);
      await nav(page, 'settings');
      await page.waitForSelector('.panel-settings');
      await page.locator('.panel-settings .btn-danger-soft').click();
      await page.locator('.modal-dialog .btn-danger').click();
      await page.waitForTimeout(400);
      await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.locator('.modal-dialog .btn-danger').last().click()]);
      await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
      const reset = await game(page, () => ({ coins: __game.store.data.coins, sugar: __game.store.data.sugar, rebirths: __game.store.data.rebirths, items: Object.keys(__game.store.data.collection).length, outfit: __game.store.data.outfit }));
      check('データリセット後は初期状態', reset.rebirths === 0 && reset.coins === 100 && reset.sugar === 0 && reset.items === 0 && reset.outfit === 'default', JSON.stringify(reset));
      check('コンソールエラー 0 件（リセット後）', errors.length === 0, errors.slice(0, 5).join(' | '));
      warnings.forEach((w) => allWarnings.add(w));
      await ctx.close();
    }

    /* ───────── 3. 第1イテレーションのセーブからの移行 ───────── */
    console.log('\n[3] 旧セーブ（第1イテレーション）からの移行');
    {
      const now = Date.now();
      const old = {
        version: 1, coins: 3.2e12, totalEarned: 8.5e13, totalDropped: 42000,
        upgrades: { honey: 35, spoon: 6, orgel: 12, gear: 8, syrup: 10, cards: 7, m_bless: 3, m_purse: 2 },
        feverGauge: 0.55, feverCount: 87, affection: 140.5, moonShards: 42, rebirths: 2,
        collection: {}, diaryUnlocked: [], profileUnlocked: [], flags: {},
        stats: { rouletteSpins: 520, collected: 30000, pendingShards: 2 },
        settings: { masterVolume: 0.5, bgmVolume: 0.6, seVolume: 0.8, voiceVolume: 0.9, voiceEnabled: true, bgmEnabled: true, seEnabled: true, quality: 'auto', vibration: true, debugEnabled: false },
        lastSavedAt: now - 3 * 3600 * 1000, createdAt: now - 5 * 86400 * 1000,
      };
      const { ctx, page, errors, warnings } = await openPage(browser, {
        width: 390, height: 844, mobile: true,
        init: { fn: ([k, s]) => { if (!sessionStorage.getItem('e2e-seeded')) { sessionStorage.setItem('e2e-seeded', '1'); localStorage.setItem(k, s); } }, arg: [SAVE_KEY, JSON.stringify(old)] },
      });
      await startGame(page);
      // タイトル表示中に出た移行トーストは、タイトルが閉じてから表示される
      const renewal = await page
        .locator('.toast', { hasText: 'リニューアル' })
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
        .then(() => true, () => false);
      check('旧セーブ: 移行トーストがタイトル後に見える', renewal);
      await closeAllModals(page);
      const m = await game(page, () => {
        const g = __game.game;
        const views = { e: g.getEconomy(), d: g.getDerived(), x: g.getExtra(), r: g.getRebirthPreview(), u: g.getUpgrades(), m: g.getMissions(), s: __game.store.data };
        const bad = [];
        const walk = (o, p) => { if (typeof o === 'number' && !Number.isFinite(o)) bad.push(p); else if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], p + '.' + k); };
        walk(views, '');
        return { bad, coins: __game.store.data.coins, sugar: __game.store.data.sugar, hud: document.querySelector('.hud').innerText, econV2: __game.store.data.flags.econV2 };
      });
      check('旧セーブ: 移行される（コインは残機に丸め、シュガーを付与）', m.econV2 === true && m.coins < 1e5 && m.sugar > 0, JSON.stringify({ coins: m.coins, sugar: m.sugar }));
      check('旧セーブ: 数値に NaN / Infinity がない', m.bad.length === 0, m.bad.slice(0, 5).join(', '));
      check('旧セーブ: HUD に NaN がなく、所持数どおりに表示', !/NaN|undefined|Infinity|億|兆/.test(m.hud), m.hud.replace(/\s+/g, ' ').slice(0, 60));
      await page.screenshot({ path: path.join(SHOTS, '390x844_migrated.png') });
      check('コンソールエラー 0 件（旧セーブ）', errors.length === 0, errors.slice(0, 5).join(' | '));
      warnings.forEach((w) => allWarnings.add(w));
      await ctx.close();
    }

    /* ───────── 4. 画面サイズ別レイアウト ───────── */
    console.log('\n[4] レイアウト（スクリーンショットは目視でも確認すること）');
    for (const v of [
      { width: 390, height: 844, mobile: true },
      { width: 360, height: 640, mobile: true },
      { width: 430, height: 932, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ]) {
      const tag = `${v.width}x${v.height}`;
      const { ctx, page, errors, warnings } = await openPage(browser, v);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_title.png`) });
      await startGame(page);
      await page.waitForTimeout(800);
      const p1 = await layoutProblems(page);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_main.png`) });
      await game(page, () => {
        __game.game.debug.forceSlot('coins');
        __game.game.debug.completeAllMissions();
        __game.game.talkToChara();
      });
      await page.waitForTimeout(600);
      const p2 = await layoutProblems(page);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_slot.png`) });
      await nav(page, 'upgrades');
      await page.waitForSelector('.panel-upgrades');
      await page.waitForTimeout(400);
      const p3 = await layoutProblems(page);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_upgrades.png`) });
      await closeTopModal(page);
      const app = await page.evaluate(() => {
        const r = document.getElementById('app').getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      const aspect = app.h / app.w;
      const probs = [...new Set([...p1, ...p2, ...p3])];
      check(`${tag}: レイアウト崩れなし`, probs.length === 0, probs.join(' / '));
      check(`${tag}: アスペクト比 9:16〜9:21 を維持`, aspect >= 16 / 9 - 0.01 && aspect <= 21 / 9 + 0.01, `${app.w}x${app.h}`);
      check(`${tag}: コンソールエラー 0 件`, errors.length === 0, errors.slice(0, 5).join(' | '));
      warnings.forEach((w) => allWarnings.add(w));
      await ctx.close();
    }
    check('コンソール警告 0 件（全シナリオ・GPU ドライバの警告を除く）', allWarnings.size === 0, [...allWarnings].slice(0, 5).join(' | '));
  } finally {
    await browser.close();
    if (server) server.kill();
  }

  const pass = results.length - failed;
  console.log(`\n${pass}/${results.length} passed. screenshots: ${path.relative(ROOT, SHOTS)}/`);
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
