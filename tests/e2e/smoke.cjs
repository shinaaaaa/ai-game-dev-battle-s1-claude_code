#!/usr/bin/env node
/**
 * E2E スモークテスト（Playwright、@playwright/test 不使用）。
 *
 *   npm run test:e2e            … build → vite preview(4173) を起動 → テスト → 停止
 *   E2E_URL=http://localhost:4173/ node tests/e2e/smoke.cjs   … 起動済みサーバーに対して実行
 *
 * スクリーンショットは tests/e2e/screenshots/ に保存（git 管理外）。目視でレイアウト崩れを確認すること。
 *
 * 注意: GPU のないコンテナではソフトウェア描画で数fpsしか出ず、物理がリアルタイムより遅い。
 * 速度・体感はここでは判定せず、ロジックと DOM の状態だけを確認する。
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
const PORT = 4173;
const BASE = process.env.E2E_URL || `http://localhost:${PORT}/`;
const HEADLESS_ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
/** 外部フォント（Google Fonts）は環境によって取得できないので、その失敗だけはエラー扱いしない */
const IGNORABLE = [/fonts\.(googleapis|gstatic)\.com/];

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

/** ページを開いてコンソールエラーを集める */
async function openPage(browser, { width, height, mobile = false, query = '' }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: mobile,
    isMobile: mobile,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORABLE.some((r) => r.test(m.text() + ' ' + (m.location()?.url ?? '')))) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => {
    if (!IGNORABLE.some((x) => x.test(r.url()))) errors.push('requestfailed: ' + r.url());
  });
  await page.goto(BASE + query);
  await page.waitForSelector('.title-screen', { timeout: 60000 });
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  return { ctx, page, errors };
}

async function startGame(page) {
  await page.click('.title-screen', { position: { x: 20, y: 200 } });
  await page.waitForFunction(() => !document.querySelector('.title-screen'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
}

const game = (page, fn, arg) => page.evaluate(fn, arg);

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

/** レイアウトの自動チェック（はみ出し・重なり） */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const app = document.getElementById('app').getBoundingClientRect();
    const inside = (r, name) => {
      if (r.width === 0 || r.height === 0) return;
      if (r.left < app.left - 1 || r.right > app.right + 1 || r.top < app.top - 1 || r.bottom > app.bottom + 1)
        out.push(`${name} が画面外にはみ出し (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
    };
    const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const q = (s) => [...document.querySelectorAll(s)];
    q('.hud .pill, .fever-bar, .nav-btn').forEach((e, i) => inside(e.getBoundingClientRect(), e.className + '#' + i));
    const navs = q('.nav-btn').map((e) => e.getBoundingClientRect());
    for (let i = 0; i < navs.length; i++) for (let j = i + 1; j < navs.length; j++) if (overlap(navs[i], navs[j])) out.push(`nav ${i} と ${j} が重なり`);
    q('.nav-label').forEach((e) => {
      if (e.scrollWidth > e.clientWidth + 1) out.push(`nav ラベル「${e.textContent}」が切れている`);
    });
    const pills = q('.hud-row .pill').map((e) => e.getBoundingClientRect());
    if (pills.length === 2 && overlap(pills[0], pills[1])) out.push('HUD のコインとかけらが重なり');
    const hud = document.querySelector('.hud')?.getBoundingClientRect();
    const nav = document.querySelector('.nav')?.getBoundingClientRect();
    if (hud && nav && hud.bottom > nav.top) out.push('HUD とナビが重なり');
    q('.modal-box').forEach((e) => inside(e.getBoundingClientRect(), 'modal-box'));
    return out;
  });
}

async function run() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await startServerIfNeeded();
  const browser = await chromium.launch({ args: HEADLESS_ARGS });
  try {
    /* ───────── 1. 起動・タイトル・投入・モーダル（スマホ縦 390x844） ───────── */
    console.log('\n[1] 起動 / タイトル / 投入 / モーダル (390x844 touch)');
    {
      const { ctx, page, errors } = await openPage(browser, { width: 390, height: 844, mobile: true });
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
      await page.screenshot({ path: path.join(SHOTS, '390x844_credits.png') });
      await closeTopModal(page);
      check('クレジットを閉じてもタイトルのまま', (await page.locator('.title-screen:not(.closing)').count()) === 1);

      await startGame(page);
      check('タイトルをタップして開始', (await page.locator('.title-screen').count()) === 0);
      const audio = await game(page, () => __game.audio.debugState());
      check('タップで AudioContext が解錠', audio.contextState === 'running' && audio.unlocked, JSON.stringify({ state: audio.contextState, bgm: audio.bgm }));

      // 投入：物理を止めて（獲得による増加を除外して）比較する
      const pt = await findDropPoint(page);
      check('投入できる座標がある', !!pt, JSON.stringify(pt));
      if (pt) {
        await game(page, () => __game.stage.setPaused(true));
        const before = await game(page, () => ({ coins: __game.store.data.coins, board: __game.stage.getCoinCount(), perTap: __game.game.getExtra().perTap }));
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(200);
        const after = await game(page, () => ({ coins: __game.store.data.coins, board: __game.stage.getCoinCount() }));
        check('投入で所持コインが減る', after.coins === before.coins - before.perTap, `${before.coins} → ${after.coins}`);
        check('投入で盤面の枚数が増える', after.board === before.board + before.perTap, `${before.board} → ${after.board}`);
        await game(page, () => __game.stage.setPaused(false));
        // 所持0でも詰まらない（ミルティのおまけ）
        await game(page, () => {
          __game.store.data.coins = 0;
          __game.stage.setPaused(true);
        });
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(200);
        const omake = await game(page, () => ({ coins: __game.store.data.coins, omake: __game.store.data.stats.omake ?? 0 }));
        check('所持0でも投入でき、おまけが補充される', omake.omake >= 1 && omake.coins > 0, JSON.stringify(omake));
        await game(page, () => __game.stage.setPaused(false));
      }
      await page.screenshot({ path: path.join(SHOTS, '390x844_main.png') });

      // 各モーダルの開閉
      const panels = [
        ['nav-upgrades', 'panel-upgrades'],
        ['nav-collection', 'panel-collection'],
        ['nav-diary', 'panel-diary'],
        ['nav-profile', 'panel-profile'],
        ['nav-settings', 'panel-settings'],
      ];
      for (const [nav, panel] of panels) {
        await page.click(`.${nav}`);
        const opened = await page.waitForSelector(`.${panel}`, { timeout: 5000 }).then(() => true, () => false);
        await page.waitForTimeout(350);
        await page.screenshot({ path: path.join(SHOTS, `390x844_${panel}.png`) });
        // モーダル表示中のタップ投入が貫通しないこと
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
      await page.click('.nav-settings');
      await page.waitForSelector('.panel-settings');
      const setText = await page.textContent('.panel-settings');
      check('設定画面に AI 生成表記', /AI/.test(setText) && /生成/.test(setText));
      await page.locator('.panel-settings .btn-sub.btn-wide').click();
      await page.waitForSelector('.panel-credits');
      await closeTopModal(page);
      await closeTopModal(page);
      check('設定→クレジットの2段モーダルを閉じられる', (await page.locator('.modal-backdrop:not(.closing)').count()) === 0);

      check('コンソールエラー 0 件（シナリオ1）', errors.length === 0, errors.slice(0, 5).join(' | '));
      await ctx.close();
    }

    /* ───────── 2. デバッグメニュー・転生・リロード保持 ───────── */
    console.log('\n[2] デバッグ (?debug=1) / 転生 / リロード後の保持');
    {
      const { ctx, page, errors } = await openPage(browser, { width: 390, height: 844, mobile: true, query: '?debug=1' });
      await startGame(page);
      check('デバッグボタンが表示される', await page.isVisible('.hp-debug-btn'));
      await page.click('.hp-debug-btn');
      const dbg = page.locator('.hp-debug-panel');
      const c0 = await game(page, () => __game.store.data.coins);
      await dbg.getByRole('button', { name: '+1億', exact: true }).click();
      const c1 = await game(page, () => __game.store.data.coins);
      check('デバッグ: コイン追加', c1 - c0 >= 1e8, `${c0} → ${c1}`);
      await dbg.getByRole('button', { name: 'かけら+100' }).click();
      check('デバッグ: かけら追加', (await game(page, () => __game.store.data.moonShards)) >= 100);
      await dbg.getByRole('button', { name: 'フィーバー' }).click();
      await page.waitForTimeout(200);
      const fever = await game(page, () => ({ d: __game.game.getDerived(), cls: document.getElementById('ui').classList.contains('in-fever') }));
      check('デバッグ: フィーバー強制', fever.d.inFever && fever.cls, `remain ${Math.round(fever.d.feverRemainMs)}ms`);
      await page.screenshot({ path: path.join(SHOTS, '390x844_fever_debug.png') });
      await page.evaluate(() => __game.game.debug.forceSlot('fever'));
      await page.waitForTimeout(300);
      check('デバッグ: スロット', await page.evaluate(() => !document.querySelector('.slot')?.classList.contains('idle')));
      await dbg.getByRole('button', { name: '全要素アンロック' }).click();
      const un = await game(page, () => ({
        locked: __game.game.getUpgrades().filter((u) => u.locked).length,
        items: Object.keys(__game.store.data.collection).length,
        diary: __game.store.data.diaryUnlocked.length,
      }));
      check('デバッグ: 全解放', un.locked === 0 && un.items >= 30 && un.diary >= 10, JSON.stringify(un));
      await dbg.getByRole('button', { name: 'なかよしMAX' }).click();
      check('デバッグ: なかよしMAX', (await game(page, () => __game.game.getAffection().next)) === null);
      await dbg.getByRole('button', { name: '+1時間' }).click();
      const offline = await page.waitForSelector('.dialog-offline', { timeout: 5000 }).then(() => true, () => false);
      check('デバッグ: 時間スキップでおかえりダイアログ', offline);
      if (offline) {
        await page.locator('.dialog-offline .btn-primary').click();
        await page.waitForTimeout(400);
      }
      for (const kind of ['⭐ほし', '🦄ユニコーン']) await dbg.getByRole('button', { name: kind }).click();
      check('デバッグ: 特殊コイン投下', (await game(page, () => __game.stage.getCoinCount())) > 0);
      await page.click('.hp-debug-btn'); // パネルを閉じる
      check('コンソールエラー 0 件（デバッグ操作）', errors.length === 0, errors.slice(0, 5).join(' | '));

      // 転生（UI から）
      await page.click('.nav-upgrades');
      await page.waitForSelector('.panel-upgrades');
      await page.locator('.panel-upgrades .tab', { hasText: '月の満ち欠け' }).click();
      await page.waitForTimeout(300);
      const go = page.locator('.panel-upgrades .rebirth .btn-primary');
      check('転生ボタンが押せる', await go.isEnabled());
      await page.screenshot({ path: path.join(SHOTS, '390x844_rebirth.png') });
      await go.click();
      await page.locator('.modal-dialog .btn-primary', { hasText: '満ちさせる' }).click();
      await page.waitForTimeout(800);
      const rb = await game(page, () => ({ rebirths: __game.store.data.rebirths, coins: __game.store.data.coins, shards: __game.store.data.moonShards }));
      check('転生できる', rb.rebirths === 1, JSON.stringify(rb));

      // リロード後に所持コイン・転生回数・フィーバーが保持される
      await game(page, () => __game.game.debug.addCoins(123456));
      await game(page, () => __game.game.debug.forceFever());
      await game(page, () => __game.game.save());
      const saved = await game(page, () => ({ coins: __game.store.data.coins, rebirths: __game.store.data.rebirths, board: __game.stage.getSnapshot().coins.length }));
      await page.reload();
      await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
      const loaded = await game(page, () => ({
        coins: __game.store.data.coins,
        rebirths: __game.store.data.rebirths,
        board: __game.stage.getCoinCount(),
        inFever: __game.game.getDerived().inFever,
      }));
      check('リロード後も所持コインが保持', loaded.coins >= saved.coins && saved.coins >= 123456, `${saved.coins} → ${loaded.coins}`);
      check('リロード後も転生回数が保持', loaded.rebirths === saved.rebirths && loaded.rebirths === 1);
      check('リロード後も盤面が復元', Math.abs(loaded.board - saved.board) <= Math.max(10, saved.board * 0.1), `${saved.board} → ${loaded.board}`);
      check('フィーバー中のリロードでフィーバーが再開', loaded.inFever);
      await startGame(page);
      check('コンソールエラー 0 件（リロード後）', errors.length === 0, errors.slice(0, 5).join(' | '));

      // データリセット（設定画面から、2段階確認）
      await page.click('.nav-settings');
      await page.waitForSelector('.panel-settings');
      await page.locator('.panel-settings .btn-danger-soft').click();
      await page.locator('.modal-dialog .btn-danger').click();
      await page.waitForTimeout(400);
      await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.locator('.modal-dialog .btn-danger').last().click()]);
      await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
      const reset = await game(page, () => ({ coins: __game.store.data.coins, rebirths: __game.store.data.rebirths, items: Object.keys(__game.store.data.collection).length }));
      check('データリセット後は初期状態', reset.rebirths === 0 && reset.coins === 100 && reset.items === 0, JSON.stringify(reset));
      check('コンソールエラー 0 件（リセット後）', errors.length === 0, errors.slice(0, 5).join(' | '));
      await ctx.close();
    }

    /* ───────── 3. 画面サイズ別レイアウト ───────── */
    console.log('\n[3] レイアウト（スクリーンショットは目視でも確認すること）');
    for (const v of [
      { width: 390, height: 844, mobile: true },
      { width: 360, height: 640, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ]) {
      const tag = `${v.width}x${v.height}`;
      const { ctx, page, errors } = await openPage(browser, v);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_title.png`) });
      await startGame(page);
      await page.waitForTimeout(800);
      const p1 = await layoutProblems(page);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_main.png`) });
      await page.click('.nav-upgrades');
      await page.waitForSelector('.panel-upgrades');
      await page.waitForTimeout(400);
      const p2 = await layoutProblems(page);
      await page.screenshot({ path: path.join(SHOTS, `layout_${tag}_upgrades.png`) });
      await closeTopModal(page);
      const app = await page.evaluate(() => {
        const r = document.getElementById('app').getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      const aspect = app.h / app.w;
      check(`${tag}: レイアウト崩れなし`, p1.length === 0 && p2.length === 0, [...p1, ...p2].join(' / '));
      check(`${tag}: アスペクト比 9:16〜9:21 を維持`, aspect >= 16 / 9 - 0.01 && aspect <= 21 / 9 + 0.01, `${app.w}x${app.h}`);
      check(`${tag}: コンソールエラー 0 件`, errors.length === 0, errors.slice(0, 5).join(' | '));
      await ctx.close();
    }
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
