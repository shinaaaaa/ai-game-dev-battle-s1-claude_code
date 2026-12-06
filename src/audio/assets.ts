/**
 * public/assets 以下の音声ファイル（ボイス・差し替えBGM）のローダー。
 * - パスは import.meta.env.BASE_URL 起点（GitHub Pages のサブパス配信対応）
 * - manifest.json があればそれに載っている ID のみ取得（無駄な 404 を出さない）
 * - manifest が無ければ拡張子を順に試す（存在しなければ静かに null）
 * - Safari 等で Ogg/Opus がデコードできない場合は次の形式（mp3/wav）にフォールバック
 */

export interface AudioManifest {
  version?: number;
  /** id -> 利用可能な拡張子（優先順） */
  files: Record<string, string[]>;
  [k: string]: unknown;
}

const base = (): string => {
  const b = (import.meta.env?.BASE_URL as string | undefined) ?? './';
  return b.endsWith('/') ? b : b + '/';
};

export function assetUrl(rel: string): string {
  return base() + rel.replace(/^\//, '');
}

let oggOpusOk: boolean | null = null;
function canOggOpus(): boolean {
  if (oggOpusOk === null) {
    try {
      const a = document.createElement('audio');
      oggOpusOk = !!(a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg; codecs=opus'));
    } catch {
      oggOpusOk = false;
    }
  }
  return oggOpusOk;
}

/** ブラウザに合わせて拡張子の優先順を並べ替え（ogg 非対応なら mp3 を先に） */
export function orderExts(exts: string[]): string[] {
  if (canOggOpus()) return exts;
  return [...exts.filter((e) => e !== 'ogg'), ...exts.filter((e) => e === 'ogg')];
}

async function fetchAudioBytes(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return null;
    // 開発サーバーは存在しないパスに index.html を返すことがあるので弾く
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('text/html')) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer | null> {
  return new Promise((resolve) => {
    try {
      // Safari 旧版はコールバック形式のみ
      const p = ctx.decodeAudioData(
        data,
        (b) => resolve(b),
        () => resolve(null),
      );
      if (p && typeof (p as Promise<AudioBuffer>).catch === 'function') (p as Promise<AudioBuffer>).catch(() => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

export class AudioAssetLoader {
  private manifest: AudioManifest | null | undefined = undefined;
  private manifestPromise: Promise<AudioManifest | null> | null = null;
  private cache = new Map<string, Promise<AudioBuffer | null>>();

  constructor(
    /** 'assets/voice' など（public からの相対） */
    private dir: string,
    private defaultExts: string[],
  ) {}

  loadManifest(): Promise<AudioManifest | null> {
    if (!this.manifestPromise) {
      this.manifestPromise = (async () => {
        try {
          const res = await fetch(assetUrl(`${this.dir}/manifest.json`), { cache: 'no-cache' });
          const ct = res.headers.get('content-type') ?? '';
          if (!res.ok || ct.includes('text/html')) return null;
          const json = (await res.json()) as AudioManifest;
          if (!json || typeof json.files !== 'object') return null;
          return json;
        } catch {
          return null;
        }
      })().then((m) => (this.manifest = m));
    }
    return this.manifestPromise;
  }

  /** 読み込み済みの manifest（未取得・存在しない場合は null） */
  getManifest(): AudioManifest | null {
    return this.manifest ?? null;
  }

  /** manifest が読めていて、その中に id が無い＝確実に存在しない */
  knownMissing(id: string): boolean {
    return !!this.manifest && !this.manifest.files[id];
  }

  load(ctx: BaseAudioContext, id: string): Promise<AudioBuffer | null> {
    let p = this.cache.get(id);
    if (!p) {
      p = (async () => {
        const m = await this.loadManifest();
        let exts = this.defaultExts;
        if (m) {
          const listed = m.files[id];
          if (!listed || !listed.length) return null;
          exts = listed;
        }
        for (const ext of orderExts(exts)) {
          const bytes = await fetchAudioBytes(assetUrl(`${this.dir}/${encodeURIComponent(id)}.${ext}`));
          if (!bytes) continue;
          const buf = await decode(ctx, bytes);
          if (buf) return buf;
        }
        return null;
      })();
      this.cache.set(id, p);
    }
    return p;
  }
}
