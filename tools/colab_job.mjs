#!/usr/bin/env node
/**
 * Colab 常駐ワーカー（colab/asset_worker.ipynb）にジョブを投入する CLI。
 * ジョブ JSON を作り、ジョブ用ブランチ `colab-jobs` の jobs/pending/ に commit して push する（git コマンドのみ使用）。
 *
 *   node tools/colab_job.mjs chara  --expr sad,fever --strength sad=0.85,fever=0.85 --tags-extra "sad=streaming tears"
 *   node tools/colab_job.mjs chara  --new-base --expr all --n-base 8 --note "角1本・リボン左手首だけで作り直し"
 *   node tools/colab_job.mjs outfit --outfit gothic --mode txt2img --strength 0.9 --outfit-tags "black gothic lolita dress, ..."
 *   node tools/colab_job.mjs bg     --name title --prompt "no humans, scenery, ..." --size 1080x1920
 *   node tools/colab_job.mjs bgm    --songs main,fever --cand 3
 *   node tools/colab_job.mjs bgm    --song result --prompt "[instrumental], ..." --bpm 100 --duration 60
 *   node tools/colab_job.mjs --file my_job.json          # 手書きの JSON をそのまま投入
 *   node tools/colab_job.mjs status [--logs <id>]        # キューとワーカーの状態
 *   node tools/colab_job.mjs pause | resume               # ワーカーの新規受付を止める / 再開
 *   node tools/colab_job.mjs restart                      # ワーカーに最新スクリプトで再起動させる（ノートの再読み込み不要）
 *
 * 共通オプション
 *   --branch <結果を push するブランチ>  既定 assets/colab-jobs
 *   --base <結果ブランチが無いときの起点>  既定 claude/stoic-brahmagupta-o6ivvn
 *   --params '<JSON>'   params にマージ（細かい指定はこれで何でも渡せる）
 *   --note "メモ"  --priority <数値（小さいほど先）>  --seed <n>  --cand <n>
 *   --remote <url>      push 先リポジトリ（既定: このリポジトリの origin）
 *   --dry-run           JSON を表示するだけで push しない
 *
 * params の一覧は docs/ASSET_PIPELINE.md の「常駐ワーカー」を参照。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const JOBS_BRANCH = 'colab-jobs';
const DEFAULT_BRANCH = 'assets/colab-jobs';
const DEFAULT_BASE = 'claude/stoic-brahmagupta-o6ivvn';
const EXPRESSIONS = ['normal', 'smile', 'joy', 'surprise', 'wink', 'sleepy', 'sad', 'shy', 'fever'];
const TYPES = ['chara', 'outfit', 'bg', 'bgm'];

// ------------------------------------------------------------------ 引数
function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    let key = a.slice(2, eq > 0 ? eq : undefined);
    let val;
    if (eq > 0) val = a.slice(eq + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) val = argv[++i];
    else val = true;
    key = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[key] = val;
  }
  return out;
}

const list = (v) =>
  v === undefined || v === true ? undefined : String(v).split(',').map((s) => s.trim()).filter(Boolean);
const num = (v) => (v === undefined || v === true ? undefined : Number(v));

/** "0.8" → 0.8 / "sad=0.85,fever=0.9" → {sad: 0.85, fever: 0.9} */
function numOrMap(v) {
  if (v === undefined || v === true) return undefined;
  const s = String(v);
  if (!s.includes('=')) return Number(s);
  const m = {};
  for (const part of s.split(',')) {
    const [k, x] = part.split('=');
    if (k && x !== undefined) m[k.trim()] = Number(x);
  }
  return m;
}

/** "sad=tears, crying;fever=star eyes" → {sad: "tears, crying", fever: "star eyes"}（区切りは ; ） */
function strMap(v) {
  if (v === undefined || v === true) return undefined;
  const m = {};
  for (const part of String(v).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) m[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return m;
}

function clean(o) {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

function exprList(v, fallback) {
  const l = list(v);
  if (!l) return fallback;
  if (l.length === 1 && l[0] === 'all') return EXPRESSIONS.slice();
  for (const e of l) if (!EXPRESSIONS.includes(e)) die(`未知の表情: ${e}（${EXPRESSIONS.join(', ')}）`);
  return l;
}

function die(msg) {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

function buildParams(type, a) {
  const p = {};
  if (type === 'chara') {
    Object.assign(p, {
      expressions: exprList(a.expr, undefined),
      outfit: a.outfit === true ? undefined : a.outfit,
      new_base: a.newBase ? true : undefined,
      n_base: num(a.nBase),
      n_cand: num(a.cand),
      seed: num(a.seed),
      method: a.method === true ? undefined : a.method,
      strength: numOrMap(a.strength),
      mask_scale: num(a.maskScale),
      prompt_extra: a.extra === true ? undefined : a.extra,
      negative_extra: a.neg === true ? undefined : a.neg,
      expr_tags: strMap(a.tags),
      expr_tags_extra: strMap(a.tagsExtra),
      clip_text: strMap(a.clip),
      reference: a.reference === true ? undefined : a.reference,
      name_suffix: a.suffix === true ? undefined : a.suffix,
    });
  } else if (type === 'outfit') {
    if (!a.outfit || a.outfit === true) die('--outfit <id> が必要です（pajama / magical / gothic / yukata または新しい id）');
    Object.assign(p, {
      outfit: a.outfit,
      expressions: exprList(a.expr, undefined),
      outfit_tags: a.outfitTags === true ? undefined : a.outfitTags,
      outfit_neg: a.outfitNeg === true ? undefined : a.outfitNeg,
      clip_text: a.clip === true ? undefined : a.clip,
      mode: a.mode === true ? undefined : a.mode,
      strength: num(a.strength),
      expr_strength: numOrMap(a.exprStrength),
      n_cand: num(a.cand),
      seed: num(a.seed),
      method: a.method === true ? undefined : a.method,
      mask_scale: num(a.maskScale),
      prompt_extra: a.extra === true ? undefined : a.extra,
      negative_extra: a.neg === true ? undefined : a.neg,
      reference: a.reference === true ? undefined : a.reference,
      name_suffix: a.suffix === true ? undefined : a.suffix,
    });
  } else if (type === 'bg') {
    Object.assign(p, {
      name: a.name === true ? undefined : a.name,
      prompt: a.prompt === true ? undefined : a.prompt,
      negative: a.neg === true ? undefined : a.neg,
      size: a.size === true ? undefined : a.size,
      seed: num(a.seed),
      n_cand: num(a.cand),
      hires_strength: num(a.hires),
      clip_text: a.clip === true ? undefined : a.clip,
      max_kb: num(a.maxKb),
    });
  } else if (type === 'bgm') {
    let songs = list(a.songs);
    if (a.song && a.song !== true) {
      songs = {
        [a.song]: clean({
          prompt: a.prompt === true ? undefined : a.prompt,
          prompt_extra: a.extra === true ? undefined : a.extra,
          bpm: num(a.bpm),
          duration: num(a.duration),
        }),
      };
    }
    Object.assign(p, { songs, candidates: num(a.cand), seed: num(a.seed), no_demucs: a.noDemucs ? true : undefined });
  }
  if (a.params && a.params !== true) {
    try {
      Object.assign(p, JSON.parse(a.params));
    } catch (e) {
      die(`--params の JSON が読めません: ${e.message}`);
    }
  }
  return clean(p);
}

function jstStamp() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

function makeJob(type, a) {
  if (!TYPES.includes(type)) die(`ジョブ種別は ${TYPES.join(' / ')} のどれかです`);
  const id = `${jstStamp()}-${type}-${Math.random().toString(36).slice(2, 6)}`;
  return clean({
    id,
    type,
    branch: a.branch && a.branch !== true ? a.branch : DEFAULT_BRANCH,
    base: a.base && a.base !== true ? a.base : DEFAULT_BASE,
    priority: num(a.priority) ?? 0,
    note: a.note && a.note !== true ? a.note : undefined,
    created_at: new Date().toISOString(),
    created_by: gitOut(['config', 'user.name'], ROOT, true) || undefined,
    params: buildParams(type, a),
  });
}

// ------------------------------------------------------------------ git
function git(args, cwd, quiet = false) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (quiet) return null;
    throw new Error(`git ${args.join(' ')} failed: ${(e.stderr || e.message || '').toString().trim()}`);
  }
}
const gitOut = (args, cwd, quiet) => (git(args, cwd, quiet) ?? '').trim();

function remoteUrl(a) {
  if (a.remote && a.remote !== true) return a.remote;
  const u = gitOut(['remote', 'get-url', 'origin'], ROOT, true);
  if (!u) die('origin の URL が取れません。--remote <url> を指定してください');
  return u;
}

/** colab-jobs を一時ディレクトリに取得（無ければ空の orphan ブランチを用意） */
function checkoutQueue(url) {
  const dir = mkdtempSync(join(tmpdir(), 'colab-jobs-'));
  git(['init', '-q'], dir);
  git(['remote', 'add', 'origin', url], dir);
  git(['config', 'user.name', gitOut(['config', 'user.name'], ROOT, true) || 'colab-job-cli'], dir);
  git(['config', 'user.email', gitOut(['config', 'user.email'], ROOT, true) || 'colab-job-cli@users.noreply.github.com'], dir);
  const ok = git(['fetch', '-q', '--depth', '20', 'origin', `+refs/heads/${JOBS_BRANCH}:refs/remotes/origin/${JOBS_BRANCH}`], dir, true);
  if (ok !== null) {
    git(['checkout', '-q', '-B', JOBS_BRANCH, `origin/${JOBS_BRANCH}`], dir);
    return { dir, exists: true };
  }
  git(['checkout', '-q', '--orphan', JOBS_BRANCH], dir);
  for (const d of ['pending', 'running', 'done', 'logs']) {
    mkdirSync(join(dir, 'jobs', d), { recursive: true });
    writeFileSync(join(dir, 'jobs', d, '.gitkeep'), '');
  }
  writeFileSync(
    join(dir, 'README.md'),
    '# colab-jobs\n\nColab の常駐ワーカー（colab/asset_worker.ipynb）用のジョブキューです。\n' +
      'ジョブは `node tools/colab_job.mjs` で投入します。詳しくは docs/ASSET_PIPELINE.md。\n',
  );
  return { dir, exists: false };
}

/** mutate(dir) で変更 → commit → push。競合したら取り直して最大 5 回 */
function transact(url, message, mutate) {
  for (let i = 0; i < 5; i++) {
    const { dir } = checkoutQueue(url);
    try {
      const r = mutate(dir);
      if (r === false) return false;
      git(['add', '-A'], dir);
      if (git(['diff', '--cached', '--quiet'], dir, true) !== null) return r; // 変更なし
      git(['commit', '-q', '-m', message], dir);
      if (git(['push', '-q', 'origin', `HEAD:refs/heads/${JOBS_BRANCH}`], dir, true) !== null) return r;
      console.error(`push が競合しました（${i + 1}/5）。取り直して再試行します …`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  die(`${JOBS_BRANCH} に push できませんでした（権限やネットワークを確認してください）`);
}

function readJobs(dir, state) {
  const d = join(dir, 'jobs', state);
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      try {
        return JSON.parse(readFileSync(join(d, f), 'utf8'));
      } catch {
        return { id: f, broken: true };
      }
    });
}

function status(url, a) {
  const { dir, exists } = checkoutQueue(url);
  try {
    if (!exists) {
      console.log(`${JOBS_BRANCH} ブランチはまだありません（最初のジョブ投入かワーカー起動で作られます）`);
      return;
    }
    if (a.logs && a.logs !== true) {
      const p = join(dir, 'jobs', 'logs', `${a.logs}.json`);
      if (!existsSync(p)) die(`ログがありません: ${a.logs}`);
      const l = JSON.parse(readFileSync(p, 'utf8'));
      console.log(JSON.stringify(l.result, null, 2));
      console.log('\n--- log tail ---\n' + (l.log_tail || []).slice(-120).join('\n'));
      return;
    }
    const wp = join(dir, 'jobs', 'worker.json');
    if (existsSync(wp)) {
      const w = JSON.parse(readFileSync(wp, 'utf8'));
      const age = Math.round((Date.now() - Date.parse(w.heartbeat_at)) / 60000);
      console.log(`worker: ${w.worker_id} ${w.state}${w.job ? ` (${w.job})` : ''}  heartbeat ${age} 分前  GPU ${w.gpu || '?'}  処理 ${w.processed ?? 0} 件`);
      if (w.state !== 'running' && age > (w.state === 'starting' ? 40 : 20)) console.log('  ⚠️ heartbeat が 20 分以上前です。Colab が切断されている可能性があります（Run all で再開できます）');
    } else console.log('worker: まだ一度も起動していません');
    if (existsSync(join(dir, 'jobs', 'PAUSE'))) console.log('⏸  PAUSE 中（node tools/colab_job.mjs resume で再開）');
    for (const state of ['pending', 'running']) {
      const js = readJobs(dir, state);
      console.log(`\n[${state}] ${js.length} 件`);
      for (const j of js) console.log(`  ${j.id}  ${j.type}  attempts=${j.attempts ?? 0}  ${j.note ?? ''}`);
    }
    const done = readJobs(dir, 'done').sort((x, y) => String(x.finished_at).localeCompare(String(y.finished_at)));
    console.log(`\n[done] ${done.length} 件（新しい 10 件）`);
    for (const j of done.slice(-10)) {
      const r = j.result || {};
      const mark = r.status === 'ok' ? '✅' : '❌';
      console.log(`  ${mark} ${j.id}  ${r.summary || r.error || ''}  ${r.branch ? `→ ${r.branch} ${String(r.commit || '').slice(0, 8)}` : ''}  ${r.minutes ?? '?'} 分`);
      if (r.preview) console.log(`       preview: ${r.preview}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ main
const a = parseArgs(process.argv.slice(2));
const cmd = a._[0];

if (a.help || a.h || (!cmd && !a.file)) {
  const src = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  console.log(src.slice(src.indexOf('/**') + 3, src.indexOf('*/')).replace(/^ \* ?/gm, ''));
  process.exit(cmd || a.file ? 0 : 1);
}

if (cmd === 'status') {
  status(remoteUrl(a), a);
  process.exit(0);
}

if (cmd === 'restart') {
  transact(remoteUrl(a), 'queue: restart', (dir) => {
    writeFileSync(join(dir, 'jobs', 'RESTART'), `restart requested at ${new Date().toISOString()}\n`);
  });
  console.log('🔄 ワーカーは今のジョブを終えたら、最新のスクリプトを取り込んで再起動します');
  process.exit(0);
}
if (cmd === 'pause' || cmd === 'resume') {
  transact(remoteUrl(a), `queue: ${cmd}`, (dir) => {
    const p = join(dir, 'jobs', 'PAUSE');
    if (cmd === 'pause') writeFileSync(p, `paused at ${new Date().toISOString()}\n`);
    else if (existsSync(p)) rmSync(p);
    else return false;
  });
  console.log(cmd === 'pause' ? '⏸  ワーカーは今のジョブを終えたら新しいジョブを取らなくなります' : '▶ 再開しました');
  process.exit(0);
}

let job;
if (a.file) {
  try {
    job = JSON.parse(readFileSync(resolve(String(a.file)), 'utf8'));
  } catch (e) {
    die(`--file を読めません: ${e.message}`);
  }
  if (!TYPES.includes(job.type)) die(`type は ${TYPES.join(' / ')} のどれかです`);
  const fresh = makeJob(job.type, a);
  job = { ...fresh, ...job, id: job.id || fresh.id, params: { ...(job.params || {}), ...fresh.params } };
} else {
  job = makeJob(cmd, a);
}
if (!/^[A-Za-z0-9._-]+$/.test(job.id)) die(`id に使えない文字があります: ${job.id}`);

const text = JSON.stringify(job, null, 2) + '\n';
if (a.dryRun) {
  process.stdout.write(text);
  process.exit(0);
}

const url = remoteUrl(a);
transact(url, `job: add ${job.id} (${job.type})`, (dir) => {
  mkdirSync(join(dir, 'jobs', 'pending'), { recursive: true });
  writeFileSync(join(dir, 'jobs', 'pending', `${job.id}.json`), text);
});
process.stdout.write(text);
console.log(`\n✅ ジョブを投入しました: ${job.id}`);
console.log(`   結果は ${job.branch} に push されます。状況: node tools/colab_job.mjs status`);
