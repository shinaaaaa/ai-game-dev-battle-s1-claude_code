#!/usr/bin/env node
/**
 * レビュー時点の版を dist/<id>/ にビルドして並べる（比較プレイ用）。
 *
 *   node tools/build_archive.mjs          … archive/versions.json の全版をビルド
 *
 * - 各版は git worktree で該当コミットを取り出し、npm ci → vite build する
 *   （vite の base は './' なのでサブパスでもそのまま動く）。
 * - 同じオリジンで最新版とセーブが混ざらないよう、各版の index.html の先頭に
 *   localStorage のキーへ "<id>:" を付ける小さなスクリプトを差し込む。
 * - dist/versions/index.html に一覧ページを書き出す。
 * 前提: 先に `npm run build` で dist/ ができていること。
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const work = path.join(root, '.archive-work');
const versions = JSON.parse(fs.readFileSync(path.join(root, 'archive/versions.json'), 'utf8'));
const sh = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html がありません。先に npm run build を実行してください');
  process.exit(1);
}

const storageShim = (id) => `<script>
/* 比較用の過去版：セーブを最新版と分けるため localStorage のキーに接頭辞を付ける */
(function(){var P=${JSON.stringify(id + ':')},S=Storage.prototype,g=S.getItem,s=S.setItem,r=S.removeItem,k=S.key;
S.getItem=function(n){return g.call(this,P+n)};S.setItem=function(n,v){return s.call(this,P+n,v)};
S.removeItem=function(n){return r.call(this,P+n)};
S.clear=function(){for(var i=this.length-1;i>=0;i--){var n=k.call(this,i);if(n&&n.indexOf(P)===0)r.call(this,n)}};})();
</script>`;

const banner = (v) => `<a href="../" style="position:fixed;left:50%;top:0;transform:translateX(-50%);z-index:99999;
font:600 11px/1.6 sans-serif;color:#fff;background:rgba(60,30,90,.85);padding:2px 10px;border-radius:0 0 8px 8px;
text-decoration:none;white-space:nowrap;opacity:.85">${v.short || v.id}｜最新版へ ›</a>`;

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
for (const v of versions) {
  if (!/^[a-z0-9-]+$/.test(v.id)) throw new Error(`bad id: ${v.id}`);
  const dir = path.join(work, v.id);
  console.log(`\n=== ${v.id} (${v.commit}) ===`);
  sh(`git worktree add --detach "${dir}" ${v.commit}`);
  try {
    sh('npm ci --no-audit --no-fund', dir);
    sh('npx vite build', dir);
    const out = path.join(dist, v.id);
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(path.join(dir, 'dist'), out, { recursive: true });
    const idx = path.join(out, 'index.html');
    let html = fs.readFileSync(idx, 'utf8');
    html = html.replace(/<head>/i, `<head>\n${storageShim(v.id)}`);
    html = html.replace(/<\/body>/i, `${banner(v)}\n</body>`);
    fs.writeFileSync(idx, html);
  } finally {
    sh(`git worktree remove --force "${dir}"`);
  }
}
fs.rmSync(work, { recursive: true, force: true });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const items = versions.map((v) => `<li><a href="../${v.id}/">${esc(v.title)}</a><small>${esc(v.date)}・${esc(v.commit)}<br>${esc(v.note || '')}</small></li>`).join('\n');
fs.mkdirSync(path.join(dist, 'versions'), { recursive: true });
fs.writeFileSync(path.join(dist, 'versions', 'index.html'), `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ほしくずパレード 比較用の過去版</title>
<style>body{font-family:sans-serif;background:#2a1a45;color:#fbefff;max-width:520px;margin:0 auto;padding:24px}
a{color:#ffd1f3}li{margin:12px 0}small{display:block;opacity:.75;margin-top:2px}</style></head>
<body><h1>比較用の過去版</h1>
<p><a href="../">▶ 最新版をあそぶ</a></p>
<ul>
${items}
</ul>
<p><small>各版のセーブデータは最新版とは別に保存されます。本作のコンテンツはAIによって生成されたものです。</small></p>
</body></html>
`);
console.log('\narchive done:', versions.map((v) => v.id).join(', '));
