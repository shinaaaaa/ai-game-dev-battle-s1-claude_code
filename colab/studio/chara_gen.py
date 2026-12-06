#!/usr/bin/env python3
"""
ミルティ立ち絵（表情差分 9 種 + 衣装差分 4 種×3 表情）とタイトル背景を
Animagine XL 4.0（cagliostrolab/animagine-xl-4.0, CreativeML Open RAIL++-M）で生成する。

colab/asset_studio.ipynb から実行される（L4 24GB 想定・fp16）:
    python chara_gen.py --repo /content/repo [--no-bg] [--quick]

一貫性の作り方
  1. 同じプロンプト骨格・連番 seed で基準立ち絵（normal）を N_BASE 枚 → 自動スコアで 1 枚選ぶ
     スコア = CLIP(画像, キャラ説明文) + 前景面積が適正か + 端で切れていないか + 人物が 1 人か
  2. 基準画像から img2img（strength 0.38〜0.5）で表情差分。候補ごとに
     「表情テキストとの類似度 − normal テキストとの類似度」＋「基準画像との CLIP 画像類似度」で選ぶ
  3. 衣装は基準画像からの img2img（強め）と、同じ seed の txt2img を候補にして
     「衣装テキスト類似度」＋「基準画像との類似度（顔・髪の同一性）」で選び、そこから表情 3 種
  4. rembg（isnet-anime）で透過 → 768x1152 WebP（品質 85、200KB 超なら品質を下げる）

既存キャラクター名・作品名・作家名はプロンプトに一切含めない（docs/CHARACTER_WORLD.md 2-2 の外見のみ）。
"""
from __future__ import annotations

import argparse
import gc
import json
import math
import os
import sys
import time
import traceback
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

MODEL_ID = "cagliostrolab/animagine-xl-4.0"
VAE_FIX_ID = "madebyollin/sdxl-vae-fp16-fix"  # fp16 で NaN（真っ黒画像）を出さない SDXL VAE（MIT）
CLIP_ID = "openai/clip-vit-large-patch14"
SEED = 20261206
GEN_W, GEN_H = 832, 1216  # SDXL の縦長ネイティブ解像度
OUT_W, OUT_H = 768, 1152
STEPS = 28
GUIDANCE = 5.0  # Animagine XL 4.0 推奨 4〜7
MAX_KB = 200

EXPRESSIONS = ["normal", "smile", "joy", "surprise", "wink", "sleepy", "sad", "shy", "fever"]
OUTFIT_EXPRS = ["normal", "smile", "joy"]

# ---------------------------------------------------------------- プロンプト骨格（Animagine 4.0 推奨の並び）
# 1girl → original → rating(safe) → 表情 → 外見 → 衣装 → 構図 → 品質タグ
HEAD = "1girl, solo, original, safe, "
CHARA = (
    "petite girl, young, long wavy twintails, lavender hair, gradient hair, mint green hair tips, see-through bangs, "
    "yellow star hair clips, small white unicorn horn headband, tiny pink bow on headband, "
    "big droopy eyes, pink eyes, light blue gradient eyes, sparkling eyes, light blush, "
    "white ribbon tied on left wrist, "
)
OUTFITS = {
    "default": (
        "baby pink dress, puffy short sleeves, star embroidery, scalloped hem, white apron with mint green frills, "
        "macaron-shaped pocket, big waist bow, lavender round collar, crescent moon brooch, white thighhighs, "
    ),
    "pajama": (
        "pastel lavender pajamas, star print pajamas, yellow star pattern, long sleeves, button-up pajama shirt, "
        "pajama pants, fluffy collar, holding a star-shaped pillow, "
    ),
    "magical": (
        "magical girl, pastel pink and mint frilly dress, layered tulle skirt, big ribbon on chest, star brooch, "
        "white gloves, puffy sleeves, holding a magic wand with a star, sparkles, "
    ),
    "gothic": (
        "pastel goth, lavender gothic lolita dress, lace trim, many frills, pink ribbon choker, "
        "moon and star motifs, layered skirt, pastel purple corset, white lace thighhighs, "
    ),
    "yukata": (
        "yukata, japanese clothes, pastel lavender yukata with star and crescent moon pattern, pink obi, big bow obi, "
        "wide sleeves, holding a paper fan, "
    ),
}
EXPR_TAGS = {
    "normal": "gentle smile, closed mouth",
    "smile": "smile, open mouth, happy",
    "joy": "laughing, open mouth, closed eyes, ^_^, happy, blush",
    "surprise": "surprised, wide-eyed, open mouth, :o, raised eyebrows",
    "wink": "one eye closed, wink, smile, open mouth",
    "sleepy": "sleepy, half-closed eyes, drowsy, yawning",
    "sad": "sad, frown, teary eyes, worried eyebrows",
    "shy": "embarrassed, shy, heavy blush, looking away, wavy mouth",
    "fever": "excited, grin, star-shaped pupils, glowing eyes, rainbow hair tips, sparkle",
}
FRAMING = "cowboy shot, standing, facing viewer, looking at viewer, front view, centered, simple background, white background, "
QUALITY = "pastel colors, soft lighting, masterpiece, high score, great score, absurdres"
NEG = (
    "lowres, bad anatomy, bad hands, extra fingers, missing fingers, fewer digits, extra digits, extra arms, deformed, "
    "cropped, out of frame, head out of frame, text, error, signature, watermark, username, logo, artist name, "
    "blurry, jpeg artifacts, worst quality, low quality, low score, bad score, average score, "
    "nsfw, suggestive, cleavage, mature female, large breasts, multiple girls, multiple views, reference sheet, "
    "sketch, monochrome, greyscale, dark, black clothes, black hair, animal ears, cat ears, wings, "
    "from side, from behind, complex background, scenery"
)
# 表情ごとの img2img 強さ（指定 0.35〜0.5 の範囲。口や目の形が大きく変わるものほど強め）
EXPR_STRENGTH = {"smile": 0.40, "joy": 0.48, "surprise": 0.46, "wink": 0.48, "sleepy": 0.45,
                 "sad": 0.45, "shy": 0.45, "fever": 0.50}
OUTFIT_STRENGTH = 0.72  # 衣装は形が変わるので強め（顔・髪・構図は残る）
OUTFIT_EXPR_STRENGTH = {"smile": 0.40, "joy": 0.46}

# CLIP スコア用の短い英文（77 トークン以内）
CLIP_CHARA = ("an anime illustration of one cute girl with lavender to mint gradient twin tails, "
              "a small unicorn horn headband and star hair clips, on a white background")
CLIP_EXPR = {
    "normal": "an anime girl with a gentle closed-mouth smile",
    "smile": "an anime girl smiling happily with her mouth open",
    "joy": "an anime girl laughing joyfully with her eyes closed",
    "surprise": "an anime girl looking surprised with wide eyes and an open mouth",
    "wink": "an anime girl winking with one eye closed",
    "sleepy": "a sleepy anime girl with half-closed eyes, yawning",
    "sad": "a sad anime girl with teary eyes and a frown",
    "shy": "a shy blushing anime girl looking away",
    "fever": "an excited anime girl with star-shaped sparkling eyes and a big grin",
}
CLIP_OUTFIT = {
    "default": "an anime girl in a pink dress with a white frilled apron",
    "pajama": "an anime girl wearing lavender pajamas with a star pattern",
    "magical": "an anime magical girl in a frilly pastel pink dress holding a star wand",
    "gothic": "an anime girl in a pastel lavender gothic lolita dress with lace and frills",
    "yukata": "an anime girl wearing a lavender japanese yukata with a moon and star pattern",
}

BG_PROMPT = (
    "no humans, scenery, night, dreamy amusement park, carousel with unicorns, ferris wheel, little candy shop, "
    "sweets, macarons, cotton candy clouds, starry sky, big crescent moon, shooting star, string lights, "
    "neon pastel lights, pastel pink, mint green, lavender, lemon yellow, deep indigo night sky, glitter, "
    "sparkles, bokeh, fantasy, vertical composition, masterpiece, high score, great score, absurdres"
)
BG_NEG = ("1girl, 1boy, person, people, character, text, logo, watermark, signature, lowres, blurry, "
          "worst quality, low quality, low score, horror, gloomy, monochrome")
CLIP_BG = "a dreamy pastel amusement park and candy shop at night under a starry sky with a crescent moon"


def log(*a):
    print(*a, flush=True)


def prompt(outfit: str, expr: str) -> str:
    # 表情は前方（1 チャンク目）に置いて効きを強くする
    return HEAD + EXPR_TAGS[expr] + ", " + CHARA + OUTFITS[outfit] + FRAMING + QUALITY


# ---------------------------------------------------------------- 画像ユーティリティ


def cover_resize(im: Image.Image, w: int, h: int) -> Image.Image:
    """アスペクト比を保って (w,h) を覆うように拡縮し、中央で切り抜く。"""
    s = max(w / im.width, h / im.height)
    nw, nh = max(w, round(im.width * s)), max(h, round(im.height * s))
    im = im.resize((nw, nh), Image.LANCZOS)
    l, t = (nw - w) // 2, (nh - h) // 2
    return im.crop((l, t, l + w, t + h))


def is_broken(im: Image.Image) -> bool:
    a = np.asarray(im.convert("L"), dtype=np.float32)
    return bool(a.std() < 3.0)  # 真っ黒/真っ白（VAE の NaN 等）


def save_webp(im: Image.Image, path: Path, quality: int = 85, max_kb: int = MAX_KB) -> tuple[int, int]:
    q = quality
    while True:
        im.save(path, "WEBP", quality=q, method=6, alpha_quality=90)
        kb = path.stat().st_size // 1024
        if kb <= max_kb or q <= 60:
            return kb, q
        q -= 5


def font(size: int):
    for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def make_grid(rows: list[tuple[str, list[tuple[str, Image.Image]]]], cell_w: int = 192) -> Image.Image:
    """rows = [(行ラベル, [(セルラベル, RGBA 画像), ...]), ...] → チェッカー背景のプレビュー"""
    cell_h = int(cell_w * OUT_H / OUT_W)
    cols = max(len(r[1]) for r in rows)
    lab_w = 110
    W, H = lab_w + cols * cell_w, len(rows) * (cell_h + 22)
    g = Image.new("RGB", (W, H), (36, 30, 60))
    d = ImageDraw.Draw(g)
    f1, f2 = font(16), font(13)
    # チェッカー（透過確認用）
    chk = Image.new("RGB", (cell_w, cell_h), (250, 240, 252))
    cd = ImageDraw.Draw(chk)
    for y in range(0, cell_h, 16):
        for x in range(0, cell_w, 16):
            if (x // 16 + y // 16) % 2:
                cd.rectangle([x, y, x + 15, y + 15], fill=(226, 214, 240))
    for ri, (rlab, cells) in enumerate(rows):
        y0 = ri * (cell_h + 22)
        d.text((8, y0 + cell_h // 2), rlab, fill=(255, 230, 250), font=f1)
        for ci, (clab, im) in enumerate(cells):
            x0 = lab_w + ci * cell_w
            tile = chk.copy()
            if im is not None:
                t = im.convert("RGBA").resize((cell_w, cell_h), Image.LANCZOS)
                tile.paste(t, (0, 0), t)
            g.paste(tile, (x0, y0))
            d.text((x0 + 4, y0 + cell_h + 3), clab, fill=(220, 220, 255), font=f2)
    return g


# ---------------------------------------------------------------- スコアラー


class Scorer:
    """CLIP（画像-テキスト／画像-画像の類似度）と rembg（前景マスク）"""

    def __init__(self, device: str):
        import torch
        from transformers import CLIPModel, CLIPProcessor

        self.torch = torch
        self.device = device
        self.clip = None
        try:
            self.clip = CLIPModel.from_pretrained(CLIP_ID, torch_dtype=torch.float16).to(device).eval()
            self.proc = CLIPProcessor.from_pretrained(CLIP_ID)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] CLIP を読み込めませんでした（前景スコアのみで選びます）: {e!r}")
        self.session = None
        try:
            from rembg import new_session

            self.session = new_session("isnet-anime")
        except Exception as e:  # noqa: BLE001
            log(f"[warn] rembg(isnet-anime) を初期化できませんでした: {e!r}")

    @staticmethod
    def _feat(out):
        return out if hasattr(out, "norm") else out.pooler_output  # transformers v4: Tensor / v5: ModelOutput

    def img_emb(self, ims: list[Image.Image]):
        if self.clip is None:
            return None
        t = self.torch
        with t.no_grad():
            px = self.proc(images=[i.convert("RGB") for i in ims], return_tensors="pt")["pixel_values"].to(self.device, t.float16)
            f = self._feat(self.clip.get_image_features(pixel_values=px)).float()
        return f / f.norm(dim=-1, keepdim=True)

    def txt_emb(self, texts: list[str]):
        if self.clip is None:
            return None
        t = self.torch
        with t.no_grad():
            tok = self.proc(text=texts, return_tensors="pt", padding=True, truncation=True, max_length=77)
            f = self._feat(self.clip.get_text_features(input_ids=tok["input_ids"].to(self.device),
                                                       attention_mask=tok["attention_mask"].to(self.device))).float()
        return f / f.norm(dim=-1, keepdim=True)

    def sim(self, ims: list[Image.Image], texts: list[str]) -> np.ndarray:
        """(len(ims), len(texts)) の cos×100。CLIP 無しなら 0。"""
        a, b = self.img_emb(ims), self.txt_emb(texts)
        if a is None:
            return np.zeros((len(ims), len(texts)))
        return (a @ b.T).cpu().numpy() * 100

    def img_sim(self, ims: list[Image.Image], ref: Image.Image) -> np.ndarray:
        a, b = self.img_emb(ims), self.img_emb([ref])
        if a is None:
            return np.zeros(len(ims))
        return (a @ b.T).cpu().numpy()[:, 0] * 100

    def cutout(self, im: Image.Image) -> Image.Image:
        """背景除去 → RGBA（失敗時は白背景を簡易キー抜き）"""
        if self.session is not None:
            from rembg import remove

            for kw in (dict(post_process_mask=True, decontaminate=True), dict(post_process_mask=True), {}):
                try:
                    out = remove(im.convert("RGB"), session=self.session, **kw)
                except TypeError:
                    continue  # 古い rembg は decontaminate 引数が無い
                except Exception as e:  # noqa: BLE001
                    log(f"[warn] rembg 失敗: {e!r}")
                    break
                if (np.asarray(out.split()[-1]) > 128).mean() > 0.03:
                    return out
                log("  [warn] rembg の前景がほぼ空。白背景のキー抜きで代用")
                break
        a = np.asarray(im.convert("RGB"), dtype=np.int16)
        alpha = (np.abs(a - 255).sum(axis=2) > 24).astype(np.uint8) * 255
        rgba = im.convert("RGBA")
        rgba.putalpha(Image.fromarray(alpha))
        return rgba

    @staticmethod
    def fg_penalty(rgba: Image.Image) -> tuple[float, dict]:
        """最終サイズに切り抜いた後の前景マスクで構図を評価（小さいほど良い）"""
        al = np.asarray(cover_resize(rgba, OUT_W, OUT_H).split()[-1], dtype=np.float32) / 255
        m = al > 0.5
        area = float(m.mean())
        h, w = m.shape
        side = float(max(m[:, : int(w * 0.015)].mean(), m[:, -int(w * 0.015):].mean()))
        top = float(m[: int(h * 0.012), :].mean())
        pen = 0.0
        pen += max(0.0, 0.20 - area) * 40 + max(0.0, area - 0.58) * 40  # 小さすぎ/大きすぎ
        pen += side * 25 + top * 40  # 左右・上で切れている
        comps = 1
        try:
            from scipy import ndimage

            lab, n = ndimage.label(m)
            if n:
                sizes = np.bincount(lab.ravel())[1:]
                comps = int(np.sum(sizes > 0.01 * m.size))
                pen += max(0, comps - 1) * 3  # 人物が複数/浮遊物
        except Exception:  # noqa: BLE001
            pass
        # 重心が中央から外れている
        ys, xs = np.nonzero(m)
        if len(xs):
            pen += abs(xs.mean() / w - 0.5) * 10
        return pen, {"area": round(area, 3), "edge_side": round(side, 3), "edge_top": round(top, 3), "components": comps}


# ---------------------------------------------------------------- 生成


def load_pipes(device: str):
    import torch
    from diffusers import AutoencoderKL, EulerAncestralDiscreteScheduler, StableDiffusionXLImg2ImgPipeline, StableDiffusionXLPipeline

    kw = dict(torch_dtype=torch.float16, use_safetensors=True, add_watermarker=False)
    try:
        kw["vae"] = AutoencoderKL.from_pretrained(VAE_FIX_ID, torch_dtype=torch.float16)
        log(f"VAE: {VAE_FIX_ID}")
    except Exception as e:  # noqa: BLE001
        log(f"[warn] fp16 修正版 VAE を取得できませんでした（モデル同梱 VAE を fp32 で使います）: {e!r}")
    try:
        pipe = StableDiffusionXLPipeline.from_pretrained(MODEL_ID, **kw)
    except Exception as e:  # noqa: BLE001
        log(f"[warn] diffusers 形式での読み込みに失敗。単一 safetensors から読み込みます: {e!r}")
        from huggingface_hub import hf_hub_download, list_repo_files

        files = [f for f in list_repo_files(MODEL_ID) if f.endswith(".safetensors") and "/" not in f]
        if not files:
            raise
        path = hf_hub_download(MODEL_ID, files[0])
        kw.pop("use_safetensors", None)
        pipe = StableDiffusionXLPipeline.from_single_file(path, **kw)
    pipe.scheduler = EulerAncestralDiscreteScheduler.from_config(pipe.scheduler.config)
    # 修正版 VAE が無い場合も、SDXL の VAE は config.force_upcast により decode 時に自動で fp32 になる
    pipe = pipe.to(device)
    pipe.set_progress_bar_config(disable=True)
    i2i = StableDiffusionXLImg2ImgPipeline.from_pipe(pipe)
    i2i.set_progress_bar_config(disable=True)
    return pipe, i2i


class Gen:
    """txt2img / img2img のラッパー。

    SDXL の CLIP は 77 トークンで切り捨てるため、本作の長いプロンプト（約 150 トークン）は
    後半（表情・構図・品質タグ）が無視されてしまう。ここでは 75 トークンずつのチャンクに分けて
    両テキストエンコーダでエンコードし、系列方向に連結した prompt_embeds を渡す（長文プロンプト対応）。
    """

    def __init__(self, pipe, i2i, device):
        import torch

        self.torch, self.pipe, self.i2i, self.device = torch, pipe, i2i, device
        self.count = 0
        self._cache: dict = {}

    def _g(self, seed):
        return self.torch.Generator(self.device).manual_seed(int(seed))

    def _ids(self, tok, text: str) -> list[int]:
        return tok(text, add_special_tokens=False, truncation=False)["input_ids"]

    def _encode_chunks(self, tok, te, ids: list[int], n: int, pooled: bool):
        torch = self.torch
        bos, eos = tok.bos_token_id, tok.eos_token_id
        pad = tok.pad_token_id if tok.pad_token_id is not None else eos
        hs, pool = [], None
        for i in range(n):
            part = ids[i * 75 : (i + 1) * 75]
            row = [bos] + part + [eos]
            row += [pad] * (77 - len(row))
            x = torch.tensor([row], device=self.device)
            out = te(x, output_hidden_states=True)
            hs.append(out.hidden_states[-2])
            if pooled and pool is None:
                pool = out.text_embeds if hasattr(out, "text_embeds") else out[0]
        return torch.cat(hs, dim=1), pool

    def embeds(self, prompt: str, neg: str):
        key = (prompt, neg)
        if key in self._cache:
            return self._cache[key]
        p = self.pipe
        torch = self.torch
        with torch.no_grad():
            ids = {(k, which): self._ids(tok, txt)
                   for k, txt in (("p", prompt), ("n", neg))
                   for which, tok in (("1", p.tokenizer), ("2", p.tokenizer_2))}
            n = max(1, max(math.ceil(len(v) / 75) for v in ids.values()))
            res = []
            for k in ("p", "n"):
                h1, _ = self._encode_chunks(p.tokenizer, p.text_encoder, ids[(k, "1")], n, False)
                h2, pool = self._encode_chunks(p.tokenizer_2, p.text_encoder_2, ids[(k, "2")], n, True)
                res.append((torch.cat([h1, h2], dim=-1).to(p.unet.dtype), pool.to(p.unet.dtype)))
        e = dict(prompt_embeds=res[0][0], pooled_prompt_embeds=res[0][1],
                 negative_prompt_embeds=res[1][0], negative_pooled_prompt_embeds=res[1][1])
        self._cache[key] = e
        return e

    def _kw(self, p: str, neg: str) -> dict:
        try:
            return self.embeds(p, neg)
        except Exception as e:  # noqa: BLE001
            if not getattr(self, "_warned", False):
                log(f"[warn] 長文プロンプトのエンコードに失敗。通常のエンコード（77 トークンで切り捨て）を使います: {e!r}")
                self._warned = True
            return dict(prompt=p, negative_prompt=neg)

    def txt2img(self, p: str, seed: int, w=GEN_W, h=GEN_H, neg=NEG) -> Image.Image:
        for retry in range(2):
            im = self.pipe(**self._kw(p, neg), width=w, height=h, num_inference_steps=STEPS,
                           guidance_scale=GUIDANCE, generator=self._g(seed + retry * 7919)).images[0]
            self.count += 1
            if not is_broken(im):
                return im
            log(f"  [warn] 壊れた画像（seed={seed}）。seed を変えて再試行")
        return im

    def img2img(self, p: str, image: Image.Image, strength: float, seed: int, neg=NEG) -> Image.Image:
        for retry in range(2):
            im = self.i2i(**self._kw(p, neg), image=image, strength=strength, num_inference_steps=STEPS,
                          guidance_scale=GUIDANCE, generator=self._g(seed + retry * 7919)).images[0]
            self.count += 1
            if not is_broken(im):
                return im
        return im


def pick(cands: list[dict], key="score") -> dict:
    return max(cands, key=lambda c: c[key])


def run(args) -> int:
    import torch

    repo = Path(args.repo)
    chara_dir = repo / "public" / "assets" / "chara"
    bg_dir = repo / "public" / "assets" / "bg"
    out_dir = repo / "colab_out"
    for d in (chara_dir, out_dir):
        d.mkdir(parents=True, exist_ok=True)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device != "cuda":
        log("❌ GPU がありません。ランタイム → ランタイムのタイプを変更 → L4 GPU を選んでください")
        return 2

    n_base = 3 if args.quick else args.n_base
    n_cand = 2 if args.quick else args.n_cand
    t0 = time.time()
    log("モデル読み込み中 …（初回は約 7GB をダウンロード）")
    pipe, i2i = load_pipes(device)
    gen = Gen(pipe, i2i, device)
    sc = Scorer(device)
    report: dict = {"model": MODEL_ID, "seed": SEED, "steps": STEPS, "guidance": GUIDANCE, "base": [], "expr": {}, "outfits": {}}
    saved: dict[str, Image.Image] = {}

    def finalize(name: str, im: Image.Image, rgba: Image.Image | None = None) -> None:
        if rgba is None:
            rgba = sc.cutout(im)
        rgba = cover_resize(rgba, OUT_W, OUT_H)
        kb, q = save_webp(rgba, chara_dir / f"{name}.webp")
        saved[name] = rgba
        log(f"  💾 {name}.webp  {kb}KB (q={q})")

    # ---- 1) 基準立ち絵 --------------------------------------------------------
    log(f"\n[1/4] 基準立ち絵（normal）を {n_base} 枚生成して自動選択")
    base_cands = []
    for i in range(n_base):
        seed = SEED + i
        im = gen.txt2img(prompt("default", "normal"), seed)
        rgba = sc.cutout(im)
        pen, fg = sc.fg_penalty(rgba)
        base_cands.append(dict(seed=seed, im=im, rgba=rgba, pen=pen, fg=fg))
    sims = sc.sim([c["im"] for c in base_cands], [CLIP_CHARA, CLIP_OUTFIT["default"]])
    for c, s in zip(base_cands, sims):
        c["clip"] = float(s[0] + 0.5 * s[1])
        c["score"] = c["clip"] - c["pen"]
        log(f"  seed={c['seed']}: clip={c['clip']:.2f} pen={c['pen']:.2f} {c['fg']} → {c['score']:.2f}")
    best = pick(base_cands)
    base_im, base_seed = best["im"], best["seed"]
    report["base"] = [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in base_cands]
    report["base_seed"] = base_seed
    make_grid([("base", [(f"{c['seed']} {c['score']:.1f}" + (" ★" if c is best else ""), c["rgba"]) for c in base_cands])]) \
        .save(out_dir / "preview_chara_base_candidates.jpg", quality=82)
    finalize("milty_normal", base_im, best["rgba"])

    # ---- 2) 表情差分 ----------------------------------------------------------
    log("\n[2/4] 表情差分（img2img）")
    for expr in EXPRESSIONS[1:]:
        try:
            cands = []
            for k in range(n_cand):
                seed = base_seed * 10 + EXPRESSIONS.index(expr) * 100 + k
                im = gen.img2img(prompt("default", expr), base_im, EXPR_STRENGTH[expr], seed)
                cands.append(dict(seed=seed, im=im))
            s = sc.sim([c["im"] for c in cands], [CLIP_EXPR[expr], CLIP_EXPR["normal"]])
            ids = sc.img_sim([c["im"] for c in cands], base_im)
            for c, si, ii in zip(cands, s, ids):
                c["rgba"] = sc.cutout(c["im"])
                c["pen"], c["fg"] = sc.fg_penalty(c["rgba"])
                c["expr_gain"] = float(si[0] - si[1])
                c["identity"] = float(ii)
                c["score"] = 2.0 * c["expr_gain"] + 0.4 * c["identity"] - c["pen"]
            b = pick(cands)
            log(f"  {expr}: " + ", ".join(f"[{c['seed']}] gain={c['expr_gain']:.2f} id={c['identity']:.1f} → {c['score']:.2f}" for c in cands))
            report["expr"][expr] = [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in cands]
            finalize(f"milty_{expr}", b["im"], b["rgba"])
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log(f"  [warn] 表情 {expr} は失敗（スキップ）")

    # ---- 3) 衣装差分 ----------------------------------------------------------
    log("\n[3/4] 衣装差分（pajama / magical / gothic / yukata × normal, smile, joy）")
    for outfit in [o for o in OUTFITS if o != "default"]:
        try:
            cands = []
            for k in range(n_cand):
                seed = base_seed + 500 + k
                if k % 2 == 0:  # 基準画像から強めの img2img（顔・髪・構図を引き継ぐ）
                    im = gen.img2img(prompt(outfit, "normal"), base_im, OUTFIT_STRENGTH, seed)
                    how = "img2img"
                else:  # 同じ seed の txt2img（衣装の形が崩れにくい）
                    im = gen.txt2img(prompt(outfit, "normal"), base_seed + k // 2)
                    how = "txt2img"
                cands.append(dict(seed=seed, how=how, im=im))
            s = sc.sim([c["im"] for c in cands], [CLIP_OUTFIT[outfit], CLIP_OUTFIT["default"], CLIP_CHARA])
            ids = sc.img_sim([c["im"] for c in cands], base_im)
            for c, si, ii in zip(cands, s, ids):
                c["rgba"] = sc.cutout(c["im"])
                c["pen"], c["fg"] = sc.fg_penalty(c["rgba"])
                c["outfit_gain"] = float(si[0] - si[1])
                c["chara"] = float(si[2])
                c["identity"] = float(ii)
                c["score"] = 1.5 * c["outfit_gain"] + 0.3 * c["identity"] + 0.3 * c["chara"] - c["pen"]
            b = pick(cands)
            log(f"  {outfit}: " + ", ".join(f"[{c['how']}] gain={c['outfit_gain']:.2f} id={c['identity']:.1f} → {c['score']:.2f}" for c in cands))
            report["outfits"][outfit] = {"normal": [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in cands]}
            finalize(f"milty_{outfit}_normal", b["im"], b["rgba"])
            o_base = b["im"]
            for expr in OUTFIT_EXPRS[1:]:
                ec = []
                for k in range(max(2, n_cand // 2)):
                    seed = base_seed * 10 + 7000 + list(OUTFITS).index(outfit) * 100 + EXPRESSIONS.index(expr) * 10 + k
                    ec.append(dict(seed=seed, im=gen.img2img(prompt(outfit, expr), o_base, OUTFIT_EXPR_STRENGTH[expr], seed)))
                s = sc.sim([c["im"] for c in ec], [CLIP_EXPR[expr], CLIP_EXPR["normal"]])
                ids = sc.img_sim([c["im"] for c in ec], o_base)
                for c, si, ii in zip(ec, s, ids):
                    c["rgba"] = sc.cutout(c["im"])
                    c["pen"], c["fg"] = sc.fg_penalty(c["rgba"])
                    c["score"] = 2.0 * float(si[0] - si[1]) + 0.4 * float(ii) - c["pen"]
                eb = pick(ec)
                report["outfits"][outfit][expr] = [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in ec]
                finalize(f"milty_{outfit}_{expr}", eb["im"], eb["rgba"])
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log(f"  [warn] 衣装 {outfit} は失敗（スキップ）")

    # ---- プレビュー・メタデータ ----------------------------------------------
    rows = [("default", [(e, saved.get(f"milty_{e}")) for e in EXPRESSIONS])]
    for o in [o for o in OUTFITS if o != "default"]:
        rows.append((o, [(e, saved.get(f"milty_{o}_{e}")) for e in OUTFIT_EXPRS]))
    make_grid(rows).save(out_dir / "preview_chara.jpg", quality=85)
    log(f"\n🖼  preview: {out_dir / 'preview_chara.jpg'}")

    meta = {
        "model": MODEL_ID, "license": "CreativeML Open RAIL++-M", "vae": VAE_FIX_ID, "seed": SEED, "base_seed": base_seed,
        "steps": STEPS, "guidance": GUIDANCE, "scheduler": "EulerAncestralDiscreteScheduler",
        "size": [GEN_W, GEN_H], "output": [OUT_W, OUT_H], "background_removal": "rembg isnet-anime",
        "prompt_skeleton": HEAD + "<expression>, " + CHARA + "<outfit>" + FRAMING + QUALITY, "negative": NEG,
        "outfits": OUTFITS, "expressions": EXPR_TAGS, "expr_strength": EXPR_STRENGTH,
        "outfit_strength": OUTFIT_STRENGTH, "outfit_expr_strength": OUTFIT_EXPR_STRENGTH,
        "files": sorted(f"{k}.webp" for k in saved),
        "note": "完全新規のオリジナルキャラクター。既存キャラクター名・作品名・作家名はプロンプトに含めていない。",
    }
    (chara_dir / "milty_generation.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # ---- 4) タイトル背景（任意） ----------------------------------------------
    if not args.no_bg:
        log("\n[4/4] タイトル背景 1080x1920")
        try:
            bg_dir.mkdir(parents=True, exist_ok=True)
            cands = [dict(seed=SEED + 300 + k, im=gen.txt2img(BG_PROMPT, SEED + 300 + k, 768, 1344, BG_NEG)) for k in range(max(2, n_cand // 2 + 1))]
            s = sc.sim([c["im"] for c in cands], [CLIP_BG])
            for c, si in zip(cands, s):
                c["score"] = float(si[0])
            b = pick(cands)
            up = cover_resize(b["im"], 1088, 1920)  # 8 の倍数で hires 化
            try:
                try:
                    i2i.vae.enable_tiling()
                except Exception:  # noqa: BLE001
                    i2i.enable_vae_tiling()
                up = gen.img2img(BG_PROMPT, up, 0.35, b["seed"], BG_NEG)
            except Exception as e:  # noqa: BLE001
                log(f"  [warn] hires 化に失敗（拡大のみ）: {e!r}")
            final = cover_resize(up, 1080, 1920).convert("RGB")
            kb, q = save_webp(final, bg_dir / "title.webp", quality=85, max_kb=450)
            report["bg"] = {"candidates": [{"seed": c["seed"], "score": c["score"]} for c in cands], "chosen": b["seed"], "kb": kb, "q": q}
            final.resize((360, 640), Image.LANCZOS).save(out_dir / "preview_bg_title.jpg", quality=82)
            log(f"  💾 bg/title.webp {kb}KB (q={q})")
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log("  [warn] 背景は失敗（スキップ）")

    report["images_generated"] = gen.count
    report["minutes"] = round((time.time() - t0) / 60, 1)
    report["files"] = sorted(saved)
    (out_dir / "report_chara.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=float) + "\n", encoding="utf-8")
    log(f"\n✅ 立ち絵 {len(saved)} 枚（期待値 {len(EXPRESSIONS) + 4 * len(OUTFIT_EXPRS)} 枚）, 生成 {gen.count} 回, {report['minutes']} 分")
    del pipe, i2i, gen, sc
    gc.collect()
    return 0 if saved else 2


def main() -> int:
    a = argparse.ArgumentParser()
    a.add_argument("--repo", required=True)
    a.add_argument("--n-base", type=int, default=8, help="基準立ち絵の候補数")
    a.add_argument("--n-cand", type=int, default=4, help="表情・衣装ごとの候補数")
    a.add_argument("--no-bg", action="store_true")
    a.add_argument("--quick", action="store_true", help="動作確認用（候補数を減らす）")
    try:
        return run(a.parse_args())
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        return 2


if __name__ == "__main__":
    sys.exit(main())
