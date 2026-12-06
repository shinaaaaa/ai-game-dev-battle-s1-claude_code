#!/usr/bin/env node
/**
 * src/data の VOICE_LINES（TypeScript）を JSON に書き出す。
 * Vite の SSR ローダーで TS をそのまま import するので、データ側の import 構成に依存しない。
 *
 *   node tools/export_voice_lines.mjs [出力パス=tools/voice_lines.json]
 */
import { createServer } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'tools/voice_lines.json');

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const mod = await server.ssrLoadModule('/src/data/index.ts');
  const lines = mod.VOICE_LINES ?? [];
  const ids = new Set();
  for (const l of lines) {
    if (!/^[A-Za-z0-9_]+$/.test(l.id)) throw new Error(`invalid voice id: ${l.id}`);
    if (ids.has(l.id)) throw new Error(`duplicate voice id: ${l.id}`);
    ids.add(l.id);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(lines, null, 2) + '\n');
  console.log(`exported ${lines.length} voice lines -> ${out}`);
} finally {
  await server.close();
}
