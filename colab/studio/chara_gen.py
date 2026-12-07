#!/usr/bin/env python3
"""
ミルティ立ち絵（表情差分 9 種 + 衣装差分 4 種×3 表情）とタイトル背景を
Animagine XL 4.0（cagliostrolab/animagine-xl-4.0, CreativeML Open RAIL++-M）で生成する。

- colab/asset_studio.ipynb（一括生成）: python chara_gen.py --repo /content/repo [--no-bg] [--quick]
- colab/asset_worker.ipynb（常駐ワーカー）: `Studio` クラスをライブラリとして使い、ジョブ単位で呼ぶ

一貫性の作り方
  1. 同じプロンプト骨格・連番 seed で基準立ち絵（normal）を N 枚 → 自動スコアで 1 枚選ぶ
     スコア = CLIP(画像, キャラ説明文) − 構図ペナルティ（前景面積・端切れ・人物数・重心）
     ワーカーでは、リポジトリの既存 milty_normal.webp を基準（reference）にできる
  2. 表情差分: 既定は「顔まわりだけインペイント」（アニメ顔検出 → 楕円マスク → SDXL inpaint, strength 0.6〜0.8）。
     体・衣装・髪型は基準のまま、表情だけを大きく変えられる。img2img 方式（全体を弱く描き直す）も選べる。
     候補は「顔の切り抜きと表情テキストの CLIP 類似度 − normal テキストとの類似度」＋「基準との同一性」で選ぶ
  3. 衣装: 基準画像からの強い img2img と同 seed の txt2img を候補にし、衣装テキスト類似度＋同一性で選ぶ → 表情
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
from PIL import Image, ImageDraw, ImageFilter, ImageFont

MODEL_ID = "cagliostrolab/animagine-xl-4.0"
VAE_FIX_ID = "madebyollin/sdxl-vae-fp16-fix"  # fp16 で NaN（真っ黒画像）を出さない SDXL VAE（MIT）
CLIP_ID = "openai/clip-vit-large-patch14"
ANIMEFACE_URL = "https://raw.githubusercontent.com/nagadomi/lbpcascade_animeface/master/lbpcascade_animeface.xml"  # MIT
SEED = 20261206
GEN_W, GEN_H = 832, 1216  # SDXL の縦長ネイティブ解像度
OUT_W, OUT_H = 768, 1152
STEPS = 28
GUIDANCE = 5.0  # Animagine XL 4.0 推奨 4〜7
MAX_KB = 200

EXPRESSIONS = ["normal", "smile", "joy", "surprise", "wink", "sleepy", "sad", "shy", "fever"]
OUTFIT_EXPRS = ["normal", "smile", "joy"]

# ---------------------------------------------------------------- プロンプト骨格（Animagine 4.0 推奨の並び）
# 1girl → original → rating(safe) → 表情 → 衣装 → 外見 → 構図 → 品質タグ
# （SDXL は 75 トークンごとのチャンクで前方ほど効くので、差分の主役＝表情・衣装を前に置く）
HEAD = "1girl, solo, original, safe, "
# 第1回の生成で採用された配色（ミント主体・毛先ラベンダー）に合わせる。角は 1 本、リボンは左手首だけ。
CHARA = (
    "petite girl, young, long wavy twintails, mint green hair, gradient hair, lavender hair tips, see-through bangs, "
    "yellow star hair clips, headband with a single small white unicorn horn in the center, tiny pink bow on headband, "
    "big droopy eyes, pink eyes, light blue gradient eyes, sparkling eyes, light blush, "
    "single white ribbon tied on left wrist only, bare right wrist, "
)
OUTFITS = {
    "default": (
        "baby pink dress, puffy short sleeves, star embroidery, scalloped hem, white apron with mint green frills, "
        "macaron-shaped pocket, big waist bow, lavender round collar, crescent moon brooch, white thighhighs, "
    ),
    "pajama": (
        "pajamas, pastel lavender pajamas with yellow star print, long sleeves, button-up pajama shirt, "
        "pajama pants, fluffy collar, holding a star-shaped pillow, "
    ),
    "magical": (
        "magical girl, magical girl costume, pastel pink and mint frilly dress, layered tulle skirt, big ribbon on chest, "
        "star brooch, white gloves, puffy sleeves, holding a magic wand with a star, sparkles, "
    ),
    "gothic": (
        "gothic lolita, gothic fashion, black and deep purple gothic lolita dress, black lace, black frills, "
        "black corset, layered black skirt, lace-up bodice, black ribbon choker with crescent moon charm, "
        "lavender accents, black lace gloves, black thighhighs, moon and star motifs, "
    ),
    "yukata": (
        "yukata, japanese clothes, kimono, long yukata, wrapped front collar, long wide sleeves, "
        "indigo and lavender yukata with white stars and crescent moon pattern, pink obi, big bow obi at back, "
        "obi sash, holding a paper fan, "
    ),
}
# 衣装ごとのネガティブ追加（gothic は黒を許可、浴衣はワンピース・エプロンに寄らないように）
OUTFIT_NEG = {
    "default": "black clothes, ",
    "pajama": "black clothes, dress, apron, skirt, ",
    "magical": "black clothes, apron, ",
    "gothic": "pastel colors, pink dress, apron, white dress, ",
    "yukata": "black clothes, dress, apron, frills, western clothes, skirt, puffy sleeves, ",
}
EXPR_TAGS = {
    "normal": "gentle smile, closed mouth",
    "smile": "smile, open mouth, happy, :d",
    "joy": "laughing, open mouth, closed eyes, ^_^, very happy, blush",
    "surprise": "surprised, shocked, wide-eyed, small pupils, open mouth, :o, raised eyebrows, sweatdrop",
    "wink": "one eye closed, wink, ;), smile, open mouth",
    "sleepy": "sleepy, half-closed eyes, drowsy, yawning, open mouth, tears in eye corners, droopy eyebrows",
    "sad": "sad, crying, tears, teary eyes, frown, downturned eyebrows, worried, trembling mouth, looking down",
    "shy": "embarrassed, shy, heavy blush, full-face blush, looking away, wavy mouth, nervous",
    "fever": "excited, wide grin, open mouth, star-shaped pupils, +_+, glowing eyes, sparkling eyes, sparkles, "
             "rainbow gradient hair tips",
}
FRAMING = "cowboy shot, standing, facing viewer, looking at viewer, front view, centered, simple background, white background, "
QUALITY = "masterpiece, high score, great score, absurdres"
STYLE = "pastel colors, soft lighting, "
NEG = (
    "lowres, bad anatomy, bad hands, extra fingers, missing fingers, fewer digits, extra digits, extra arms, deformed, "
    "cropped, out of frame, head out of frame, text, error, signature, watermark, username, logo, artist name, "
    "blurry, jpeg artifacts, worst quality, low quality, low score, bad score, average score, "
    "nsfw, suggestive, cleavage, mature female, large breasts, multiple girls, multiple views, reference sheet, "
    "sketch, monochrome, greyscale, black hair, animal ears, cat ears, wings, "
    "two horns, multiple horns, horns on both sides, demon horns, oni horns, curled horns, "
    "scrunchie, wrist scrunchie, scrunchies on both wrists, bracelets, wristbands, ribbons on both wrists, "
    "from side, from behind, complex background, scenery"
)
# 表情差分の方式と強さ
EXPR_METHOD = "inpaint_face"  # "inpaint_face"（顔だけ描き直す）/ "img2img"（全体を弱く描き直す）
EXPR_INPAINT_STRENGTH = {"smile": 0.62, "joy": 0.72, "surprise": 0.75, "wink": 0.72, "sleepy": 0.75,
                         "sad": 0.78, "shy": 0.70, "fever": 0.80}
EXPR_STRENGTH = {"smile": 0.42, "joy": 0.50, "surprise": 0.55, "wink": 0.50, "sleepy": 0.55,
                 "sad": 0.58, "shy": 0.50, "fever": 0.58}  # img2img 方式のとき
OUTFIT_STRENGTH = 0.80  # 衣装は形が変わるので強め（顔・髪・構図は残る）
OUTFIT_EXPR_STRENGTH = {"smile": 0.62, "joy": 0.72}  # 衣装の表情（inpaint_face）

# CLIP スコア用の短い英文（77 トークン以内）
CLIP_CHARA = ("an anime illustration of one cute girl with mint green to lavender gradient twin tails, "
              "a headband with one small unicorn horn and star hair clips, on a white background")
CLIP_EXPR = {
    "normal": "an anime girl with a gentle closed-mouth smile",
    "smile": "an anime girl smiling happily with her mouth open",
    "joy": "an anime girl laughing joyfully with her eyes closed",
    "surprise": "an anime girl looking shocked and surprised with wide eyes and an open mouth",
    "wink": "an anime girl winking with one eye closed",
    "sleepy": "a sleepy anime girl with half-closed eyes, yawning",
    "sad": "a sad crying anime girl with tears and a frown",
    "shy": "a shy anime girl blushing deeply and looking away",
    "fever": "an excited anime girl with star-shaped sparkling eyes and a big grin",
}
CLIP_OUTFIT = {
    "default": "an anime girl in a pink dress with a white frilled apron",
    "pajama": "an anime girl wearing lavender pajamas with a star pattern",
    "magical": "an anime magical girl in a frilly pastel pink dress holding a star wand",
    "gothic": "an anime girl in a black and purple gothic lolita dress with black lace",
    "yukata": "an anime girl wearing a japanese yukata kimono with an obi sash",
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


def prompt(outfit: str, expr: str, extra: str = "", outfit_tags: str | None = None, expr_tags: str | None = None) -> str:
    ot = outfit_tags if outfit_tags is not None else OUTFITS.get(outfit, OUTFITS["default"])
    et = expr_tags if expr_tags is not None else EXPR_TAGS[expr]
    ex = (extra.strip().rstrip(",") + ", ") if extra and extra.strip() else ""
    style = "" if outfit == "gothic" else STYLE
    return HEAD + et + ", " + ex + ot + CHARA + FRAMING + style + QUALITY


def negative(outfit: str = "default", extra: str = "", outfit_neg: str | None = None) -> str:
    on = outfit_neg if outfit_neg is not None else OUTFIT_NEG.get(outfit, OUTFIT_NEG["default"])
    ex = (", " + extra.strip().strip(",")) if extra and extra.strip() else ""
    return on + NEG + ex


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
            self.clip = CLIPModel.from_pretrained(CLIP_ID, torch_dtype=torch.float16).to(device=device, dtype=torch.float16).eval()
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


CODE_VERSION = "fp16-after-from-pipe-4"
LOAD_INFO: dict = {}


def load_pipes(device: str):
    import torch
    from diffusers import AutoencoderKL, EulerAncestralDiscreteScheduler, StableDiffusionXLImg2ImgPipeline, StableDiffusionXLPipeline
    try:
        from diffusers import StableDiffusionXLInpaintPipeline
    except Exception:  # noqa: BLE001
        StableDiffusionXLInpaintPipeline = None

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
    # diffusers 0.43 / transformers 5 では torch_dtype も .to(dtype=...) も効かず fp32（約 14GB）のままになる。
    # 重みのテンソルを 1 つずつ fp16 にして GPU へ移す（RAM・VRAM とも fp32 全体を二重に持たない）
    def _half_move(m, dt):
        import torch.nn as nn

        if m is None:
            return
        with torch.no_grad():
            for sub in m.modules():
                for name, prm in list(sub._parameters.items()):
                    if prm is not None:
                        sub._parameters[name] = nn.Parameter(prm.data.to(device=device, dtype=dt if prm.is_floating_point() else prm.dtype),
                                                             requires_grad=False)
                for name, buf in list(sub._buffers.items()):
                    if buf is not None:
                        sub._buffers[name] = buf.to(device=device, dtype=dt if buf.is_floating_point() else buf.dtype)
        gc.collect()

    # from_pipe は共有部品の精度を書き換えることがある（diffusers 0.43 で fp32 に戻った）。先に作ってから最後に fp16 化する
    pipe.set_progress_bar_config(disable=True)
    i2i = StableDiffusionXLImg2ImgPipeline.from_pipe(pipe, torch_dtype=torch.float16)
    i2i.set_progress_bar_config(disable=True)
    inp = None
    if StableDiffusionXLInpaintPipeline is not None:
        try:
            inp = StableDiffusionXLInpaintPipeline.from_pipe(pipe, torch_dtype=torch.float16)
            inp.set_progress_bar_config(disable=True)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] inpaint パイプラインを作れませんでした（表情は img2img 方式になります）: {e!r}")
    LOAD_INFO.clear()
    LOAD_INFO["code"] = CODE_VERSION
    LOAD_INFO["device"] = str(device)
    try:
        LOAD_INFO["dtype_before"] = {n: str(next(getattr(pipe, n).parameters()).dtype) for n in ("text_encoder", "text_encoder_2", "unet", "vae")
                                     if getattr(pipe, n, None) is not None}
    except Exception as e:  # noqa: BLE001
        LOAD_INFO["dtype_before"] = repr(e)
    if device == "cuda":
        for name in ("text_encoder", "text_encoder_2", "unet"):
            _half_move(getattr(pipe, name, None), torch.float16)
        _half_move(pipe.vae, torch.float16 if "vae" in kw else torch.float32)
        # img2img / inpaint が別の部品を持っていたら、それも fp16 化（通常は共有）
        shared = {}
        for pl_name, pl in (("i2i", i2i), ("inp", inp)):
            if pl is None:
                continue
            for name in ("text_encoder", "text_encoder_2", "unet", "vae"):
                m = getattr(pl, name, None)
                same = m is getattr(pipe, name, None)
                shared[f"{pl_name}.{name}"] = same
                if m is not None and not same:
                    _half_move(m, torch.float16 if (name != "vae" or "vae" in kw) else torch.float32)
        LOAD_INFO["shared"] = all(shared.values()) if shared else None
        torch.cuda.empty_cache()
    else:
        pipe = pipe.to(device)
    try:
        pipe.vae.enable_tiling()
        pipe.vae.enable_slicing()
    except Exception:  # noqa: BLE001
        pass
    if device == "cuda":
        dts = {n: str(next(getattr(pipe, n).parameters()).dtype).replace("torch.", "")
               for n in ("text_encoder", "text_encoder_2", "unet", "vae") if getattr(pipe, n, None) is not None}
        LOAD_INFO["dtype_after"] = dts
        LOAD_INFO["allocated_after_gb"] = round(torch.cuda.memory_allocated() / 1024**3, 2)
        log(f"  部品の精度 {dts} / GPU 使用量 {torch.cuda.memory_allocated() / 1024**3:.1f}GB"
            f"（全体 {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f}GB）")
    return pipe, i2i, inp


def gpu_report(studio=None) -> dict:
    """GPU メモリと各部品の精度・大きさ（原因調査用。ジョブ結果と heartbeat に載せる）"""
    out: dict = {}
    try:
        import torch

        if not torch.cuda.is_available():
            return out
        out["allocated_gb"] = round(torch.cuda.memory_allocated() / 1024**3, 2)
        out["reserved_gb"] = round(torch.cuda.memory_reserved() / 1024**3, 2)
        out["max_allocated_gb"] = round(torch.cuda.max_memory_allocated() / 1024**3, 2)
        out["total_gb"] = round(torch.cuda.get_device_properties(0).total_memory / 1024**3, 2)
        comps = {}
        pipe = getattr(studio, "pipe", None) if studio is not None else None
        mods = {}
        if pipe is not None:
            for n in ("text_encoder", "text_encoder_2", "unet", "vae"):
                m = getattr(pipe, n, None)
                if m is not None:
                    mods[n] = m
        sc = getattr(studio, "sc", None) if studio is not None else None
        if sc is not None and getattr(sc, "clip", None) is not None:
            mods["clip_scorer"] = sc.clip
        for n, m in mods.items():
            ps = list(m.parameters())
            gb = sum(p.numel() * p.element_size() for p in ps) / 1024**3
            dts = sorted({str(p.dtype).replace("torch.", "") for p in ps})
            devs = sorted({str(p.device) for p in ps})
            comps[n] = {"gb": round(gb, 2), "dtype": ",".join(dts), "device": ",".join(devs)}
        out["components"] = comps
        out["load_info"] = dict(LOAD_INFO)
        try:
            import diffusers
            import transformers

            out["versions"] = {"torch": torch.__version__, "diffusers": diffusers.__version__, "transformers": transformers.__version__}
        except Exception:  # noqa: BLE001
            pass
    except Exception as e:  # noqa: BLE001
        out["error"] = repr(e)
    return out


class Gen:
    """txt2img / img2img のラッパー。

    SDXL の CLIP は 77 トークンで切り捨てるため、本作の長いプロンプト（約 150 トークン）は
    後半（表情・構図・品質タグ）が無視されてしまう。ここでは 75 トークンずつのチャンクに分けて
    両テキストエンコーダでエンコードし、系列方向に連結した prompt_embeds を渡す（長文プロンプト対応）。
    """

    def __init__(self, pipe, i2i, device, inp=None):
        import torch

        self.torch, self.pipe, self.i2i, self.device, self.inp = torch, pipe, i2i, device, inp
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

    def inpaint(self, p: str, image: Image.Image, mask: Image.Image, strength: float, seed: int, neg=NEG) -> Image.Image:
        """mask（白=描き直す）の範囲だけ描き直し、最後にマスクで元画像と合成する（範囲外は 1px も変えない）。"""
        kw = dict(image=image, mask_image=mask, strength=strength, num_inference_steps=STEPS, guidance_scale=GUIDANCE,
                  width=image.width, height=image.height)
        for retry in range(2):
            g = self._g(seed + retry * 7919)
            try:
                # 顔の周辺だけを切り出して高解像度で描く（diffusers >= 0.27）
                out = self.inp(**self._kw(p, neg), padding_mask_crop=48, generator=g, **kw).images[0]
            except TypeError:
                out = self.inp(**self._kw(p, neg), generator=g, **kw).images[0]
            self.count += 1
            if not is_broken(out):
                break
        out = out.resize(image.size, Image.LANCZOS)
        return Image.composite(out.convert("RGB"), image.convert("RGB"), mask)


def pick(cands: list[dict], key="score") -> dict:
    return max(cands, key=lambda c: c[key])


# ---------------------------------------------------------------- 顔検出（表情インペイント用）


class FaceFinder:
    """アニメ顔検出（lbpcascade_animeface, MIT）。失敗時は前景マスクから頭の位置を推定する。"""

    def __init__(self):
        self.cascade = None
        self.last_method = ""
        try:
            import urllib.request

            import cv2

            path = Path(os.environ.get("ANIMEFACE_XML", "/tmp/lbpcascade_animeface.xml"))
            if not path.exists():
                urllib.request.urlretrieve(ANIMEFACE_URL, path)
            c = cv2.CascadeClassifier(str(path))
            if not c.empty():
                self.cascade = c
        except Exception as e:  # noqa: BLE001
            log(f"[warn] アニメ顔検出器を用意できませんでした（前景マスクから推定します）: {e!r}")

    def find(self, im: Image.Image, rgba: Image.Image | None = None) -> tuple[int, int, int, int]:
        """(x0, y0, x1, y1) の顔矩形（画像座標）"""
        W, H = im.size
        if self.cascade is not None:
            try:
                import cv2

                g = np.asarray(im.convert("L"))
                for gg, nb in ((g, 3), (cv2.equalizeHist(g), 1)):
                    faces = self.cascade.detectMultiScale(gg, scaleFactor=1.05, minNeighbors=nb, minSize=(W // 12, W // 12))
                    faces = [f for f in faces if f[1] + f[3] / 2 < H * 0.6]
                    if len(faces):
                        x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
                        self.last_method = "animeface"
                        return int(x), int(y), int(x + w), int(y + h)
            except Exception as e:  # noqa: BLE001
                log(f"  [warn] 顔検出に失敗: {e!r}")
        # 推定: 前景の幅が十分ある最初の行＝頭頂（角の先は無視）から下へ。横は頭部の前景の中央
        self.last_method = "heuristic"
        if rgba is not None:
            al = np.asarray(rgba.split()[-1].resize((W, H))) > 128
        else:
            a = np.asarray(im.convert("RGB"), dtype=np.int16)
            al = np.abs(a - 255).sum(axis=2) > 30
        widths = al.sum(axis=1)
        rows = np.nonzero(widths > W * 0.12)[0]
        top = int(rows[0]) if len(rows) else int(H * 0.06)
        band = al[top + int(H * 0.06) : top + int(H * 0.2)]
        cx = int(np.median(np.nonzero(band)[1])) if band.any() else W // 2
        fw = int(W * 0.30)
        cy = top + int(H * 0.19)
        return cx - fw // 2, cy - fw // 2, cx + fw // 2, cy + fw // 2


def face_mask(size: tuple[int, int], box: tuple[int, int, int, int], scale: float = 1.2, feather: int = 16) -> Image.Image:
    """顔矩形を少し広げた楕円マスク（白=描き直す）。輪郭はぼかす。"""
    W, H = size
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2 + (y1 - y0) * 0.05
    rw, rh = (x1 - x0) * scale / 2, (y1 - y0) * scale / 2
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).ellipse([cx - rw, cy - rh, cx + rw, cy + rh], fill=255)
    return m.filter(ImageFilter.GaussianBlur(feather))


def expand_box(box, size, k=1.6):
    W, H = size
    x0, y0, x1, y1 = box
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * k, (y1 - y0) * k
    return (int(max(0, cx - w / 2)), int(max(0, cy - h / 2)), int(min(W, cx + w / 2)), int(min(H, cy + h / 2)))


# ---------------------------------------------------------------- スタジオ（ライブラリ API）


class Studio:
    """モデルを 1 回だけ読み込み、立ち絵・衣装・背景を生成する。asset_studio / asset_worker 共通。"""

    def __init__(self, repo: str | Path, device: str = "cuda"):
        self.repo = Path(repo)
        self.device = device
        self.pipe = self.i2i = self.inp = None
        self.gen: Gen | None = None
        self.sc: Scorer | None = None
        self.faces: FaceFinder | None = None
        self.saved: dict[str, Image.Image] = {}

    # -- 読み込み・解放
    def load(self):
        if self.gen is not None:
            return self
        log("モデル読み込み中 …（初回は約 7GB をダウンロード）")
        self.pipe, self.i2i, self.inp = load_pipes(self.device)
        self.gen = Gen(self.pipe, self.i2i, self.device, self.inp)
        self.sc = Scorer(self.device)
        self.faces = FaceFinder()
        return self

    def unload(self):
        self.pipe = self.i2i = self.inp = self.gen = self.sc = None
        gc.collect()
        try:
            import torch

            torch.cuda.empty_cache()
        except Exception:  # noqa: BLE001
            pass

    @property
    def chara_dir(self) -> Path:
        d = self.repo / "public" / "assets" / "chara"
        d.mkdir(parents=True, exist_ok=True)
        return d

    @property
    def out_dir(self) -> Path:
        d = self.repo / "colab_out"
        d.mkdir(parents=True, exist_ok=True)
        return d

    # -- 保存
    def finalize(self, name: str, im: Image.Image, rgba: Image.Image | None = None) -> dict:
        if rgba is None:
            rgba = self.sc.cutout(im)
        rgba = cover_resize(rgba, OUT_W, OUT_H)
        path = self.chara_dir / f"{name}.webp"
        kb, q = save_webp(rgba, path)
        self.saved[name] = rgba
        log(f"  💾 {name}.webp  {kb}KB (q={q})")
        return {"file": str(path.relative_to(self.repo)), "kb": kb, "quality": q}

    def reference(self, rel: str = "public/assets/chara/milty_normal.webp") -> Image.Image | None:
        """リポジトリの既存立ち絵（透過 WebP/PNG）を白背景に合成し、生成解像度に戻したもの"""
        p = self.repo / rel
        if not p.exists():
            return None
        rgba = Image.open(p).convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        return cover_resize(Image.alpha_composite(bg, rgba).convert("RGB"), GEN_W, GEN_H)

    # -- 基準立ち絵
    def base(self, n: int = 8, seed: int = SEED, outfit: str = "default", extra: str = "", neg_extra: str = "") -> dict:
        self.load()
        gen, sc = self.gen, self.sc
        cands = []
        for i in range(n):
            s = seed + i
            im = gen.txt2img(prompt(outfit, "normal", extra), s, neg=negative(outfit, neg_extra))
            rgba = sc.cutout(im)
            pen, fg = sc.fg_penalty(rgba)
            cands.append(dict(seed=s, im=im, rgba=rgba, pen=pen, fg=fg))
        sims = sc.sim([c["im"] for c in cands], [CLIP_CHARA, CLIP_OUTFIT.get(outfit, CLIP_OUTFIT["default"])])
        for c, s in zip(cands, sims):
            c["clip"] = float(s[0] + 0.5 * s[1])
            c["score"] = c["clip"] - c["pen"]
            log(f"  seed={c['seed']}: clip={c['clip']:.2f} pen={c['pen']:.2f} {c['fg']} → {c['score']:.2f}")
        best = pick(cands)
        make_grid([("base", [(f"{c['seed']} {c['score']:.1f}" + (" ★" if c is best else ""), c["rgba"]) for c in cands])]) \
            .save(self.out_dir / "preview_chara_base_candidates.jpg", quality=82)
        return {"best": best, "report": [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in cands]}

    # -- 表情
    def expression(self, base_im: Image.Image, expr: str, *, outfit: str = "default", seed: int = SEED, n_cand: int = 4,
                   method: str = EXPR_METHOD, strength: float | None = None, extra: str = "", neg_extra: str = "",
                   expr_tags: str | None = None, outfit_tags: str | None = None, outfit_neg: str | None = None,
                   clip_text: str | None = None, mask_scale: float = 1.2) -> dict:
        self.load()
        gen, sc = self.gen, self.sc
        p = prompt(outfit, expr, extra, outfit_tags, expr_tags)
        n = negative(outfit, neg_extra, outfit_neg)
        base_rgba = sc.cutout(base_im)
        box = self.faces.find(base_im, base_rgba)
        crop_box = expand_box(box, base_im.size, 1.7)
        use_inpaint = method == "inpaint_face" and self.inp is not None
        if strength is None:
            strength = (EXPR_INPAINT_STRENGTH if use_inpaint else EXPR_STRENGTH).get(expr, 0.6 if use_inpaint else 0.45)
        mask = face_mask(base_im.size, box, scale=mask_scale) if use_inpaint else None
        cands = []
        for k in range(n_cand):
            s = seed * 10 + EXPRESSIONS.index(expr) * 100 + k if expr in EXPRESSIONS else seed + k
            if use_inpaint:
                im = gen.inpaint(p, base_im, mask, strength, s, neg=n)
            else:
                im = gen.img2img(p, base_im, strength, s, neg=n)
            cands.append(dict(seed=s, im=im))
        crops = [c["im"].crop(crop_box) for c in cands]
        texts = [clip_text or CLIP_EXPR.get(expr, expr), CLIP_EXPR["normal"]]
        s_face = sc.sim(crops, texts)
        ids = sc.img_sim([c["im"] for c in cands], base_im)
        for c, si, ii in zip(cands, s_face, ids):
            c["rgba"] = sc.cutout(c["im"])
            c["pen"], c["fg"] = sc.fg_penalty(c["rgba"])
            c["expr_gain"] = float(si[0] - si[1]) if expr != "normal" else float(si[0])
            c["identity"] = float(ii)
            c["score"] = 2.5 * c["expr_gain"] + 0.3 * c["identity"] - c["pen"]
        b = pick(cands)
        log(f"  {expr} ({'inpaint' if use_inpaint else 'img2img'} {strength:.2f}): "
            + ", ".join(f"[{c['seed']}] gain={c['expr_gain']:.2f} id={c['identity']:.1f} → {c['score']:.2f}" for c in cands))
        return {"best": b, "method": "inpaint_face" if use_inpaint else "img2img", "strength": strength, "face_box": box,
                "face_detect": self.faces.last_method,
                "prompt": p, "report": [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in cands]}

    # -- 衣装
    def outfit(self, base_im: Image.Image, base_seed: int, outfit: str, *, seed: int | None = None, n_cand: int = 4,
               strength: float = OUTFIT_STRENGTH, mode: str = "mixed", extra: str = "", neg_extra: str = "",
               outfit_tags: str | None = None, outfit_neg: str | None = None, clip_text: str | None = None) -> dict:
        self.load()
        gen, sc = self.gen, self.sc
        seed = base_seed if seed is None else seed
        p = prompt(outfit, "normal", extra, outfit_tags)
        n = negative(outfit, neg_extra, outfit_neg)
        cands = []
        for k in range(n_cand):
            how = mode if mode in ("img2img", "txt2img") else ("img2img" if k % 2 == 0 else "txt2img")
            if how == "img2img":
                im = gen.img2img(p, base_im, strength, seed + 500 + k, neg=n)
            else:  # 同じ seed の txt2img（衣装の形が崩れにくい）
                im = gen.txt2img(p, seed + k // 2, neg=n)
            cands.append(dict(seed=seed + k, how=how, im=im))
        ctext = clip_text or CLIP_OUTFIT.get(outfit, outfit)
        s = sc.sim([c["im"] for c in cands], [ctext, CLIP_OUTFIT["default"], CLIP_CHARA])
        ids = sc.img_sim([c["im"] for c in cands], base_im)
        for c, si, ii in zip(cands, s, ids):
            c["rgba"] = sc.cutout(c["im"])
            c["pen"], c["fg"] = sc.fg_penalty(c["rgba"])
            c["outfit_gain"] = float(si[0] - si[1]) if outfit != "default" else float(si[0])
            c["chara"] = float(si[2])
            c["identity"] = float(ii)
            c["score"] = 2.0 * c["outfit_gain"] + 0.25 * c["identity"] + 0.3 * c["chara"] - c["pen"]
        b = pick(cands)
        log(f"  {outfit}: " + ", ".join(f"[{c['how']}] gain={c['outfit_gain']:.2f} id={c['identity']:.1f} → {c['score']:.2f}" for c in cands))
        return {"best": b, "prompt": p, "report": [{k: v for k, v in c.items() if k not in ("im", "rgba")} for c in cands]}

    # -- 背景
    def background(self, name: str = "title", *, prompt_text: str = BG_PROMPT, neg: str = BG_NEG, size=(1080, 1920),
                   seed: int = SEED + 300, n_cand: int = 3, hires_strength: float = 0.35, clip_text: str = CLIP_BG,
                   max_kb: int = 450) -> dict:
        self.load()
        gen, sc = self.gen, self.sc
        W, H = size
        # SDXL の生成解像度（約 1MP、8 の倍数）に縦横比を合わせる
        r = W / H
        gw = int(round(math.sqrt(1024 * 1024 * r) / 64) * 64)
        gh = int(round(math.sqrt(1024 * 1024 / r) / 64) * 64)
        cands = [dict(seed=seed + k, im=gen.txt2img(prompt_text, seed + k, gw, gh, neg)) for k in range(n_cand)]
        s = sc.sim([c["im"] for c in cands], [clip_text])
        for c, si in zip(cands, s):
            c["score"] = float(si[0])
        b = pick(cands)
        hw, hh = (W + 7) // 8 * 8, (H + 7) // 8 * 8
        up = cover_resize(b["im"], hw, hh)
        if hires_strength > 0:
            try:
                try:
                    self.i2i.vae.enable_tiling()
                except Exception:  # noqa: BLE001
                    self.i2i.enable_vae_tiling()
                up = gen.img2img(prompt_text, up, hires_strength, b["seed"], neg)
            except Exception as e:  # noqa: BLE001
                log(f"  [warn] hires 化に失敗（拡大のみ）: {e!r}")
        final = cover_resize(up, W, H).convert("RGB")
        bg_dir = self.repo / "public" / "assets" / "bg"
        bg_dir.mkdir(parents=True, exist_ok=True)
        kb, q = save_webp(final, bg_dir / f"{name}.webp", quality=85, max_kb=max_kb)
        final.resize((max(1, W // 3), max(1, H // 3)), Image.LANCZOS).save(self.out_dir / f"preview_bg_{name}.jpg", quality=82)
        log(f"  💾 bg/{name}.webp {kb}KB (q={q})")
        return {"file": f"public/assets/bg/{name}.webp", "kb": kb, "quality": q, "chosen_seed": b["seed"],
                "candidates": [{"seed": c["seed"], "score": c["score"]} for c in cands]}

    def preview(self, rows, name: str = "preview_chara.jpg") -> str:
        make_grid(rows).save(self.out_dir / name, quality=85)
        return f"colab_out/{name}"


def run(args) -> int:
    import torch

    if not torch.cuda.is_available():
        log("❌ GPU がありません。ランタイム → ランタイムのタイプを変更 → L4 GPU を選んでください")
        return 2
    n_base = 3 if args.quick else args.n_base
    n_cand = 2 if args.quick else args.n_cand
    t0 = time.time()
    st = Studio(args.repo).load()
    report: dict = {"model": MODEL_ID, "seed": SEED, "steps": STEPS, "guidance": GUIDANCE, "expr": {}, "outfits": {}}

    log(f"\n[1/4] 基準立ち絵（normal）を {n_base} 枚生成して自動選択")
    b = st.base(n_base, SEED)
    base_im, base_seed = b["best"]["im"], b["best"]["seed"]
    report["base"], report["base_seed"] = b["report"], base_seed
    st.finalize("milty_normal", base_im, b["best"]["rgba"])

    log("\n[2/4] 表情差分（顔まわりのインペイント）")
    for expr in EXPRESSIONS[1:]:
        try:
            r = st.expression(base_im, expr, seed=base_seed, n_cand=n_cand)
            report["expr"][expr] = {k: v for k, v in r.items() if k != "best"}
            st.finalize(f"milty_{expr}", r["best"]["im"], r["best"]["rgba"])
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log(f"  [warn] 表情 {expr} は失敗（スキップ）")

    log("\n[3/4] 衣装差分（pajama / magical / gothic / yukata × normal, smile, joy）")
    for outfit in [o for o in OUTFITS if o != "default"]:
        try:
            r = st.outfit(base_im, base_seed, outfit, n_cand=n_cand)
            report["outfits"][outfit] = {"normal": r["report"]}
            st.finalize(f"milty_{outfit}_normal", r["best"]["im"], r["best"]["rgba"])
            o_base = r["best"]["im"]
            for expr in OUTFIT_EXPRS[1:]:
                e = st.expression(o_base, expr, outfit=outfit, seed=base_seed + 7000 + list(OUTFITS).index(outfit) * 100,
                                  n_cand=max(2, n_cand // 2), strength=OUTFIT_EXPR_STRENGTH.get(expr))
                report["outfits"][outfit][expr] = e["report"]
                st.finalize(f"milty_{outfit}_{expr}", e["best"]["im"], e["best"]["rgba"])
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log(f"  [warn] 衣装 {outfit} は失敗（スキップ）")

    rows = [("default", [(e, st.saved.get(f"milty_{e}")) for e in EXPRESSIONS])]
    for o in [o for o in OUTFITS if o != "default"]:
        rows.append((o, [(e, st.saved.get(f"milty_{o}_{e}")) for e in OUTFIT_EXPRS]))
    log(f"\n🖼  preview: {st.preview(rows)}")
    write_meta(st, base_seed)

    if not args.no_bg:
        log("\n[4/4] タイトル背景 1080x1920")
        try:
            report["bg"] = st.background("title", n_cand=max(2, n_cand // 2 + 1))
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log("  [warn] 背景は失敗（スキップ）")

    report["images_generated"] = st.gen.count
    report["minutes"] = round((time.time() - t0) / 60, 1)
    report["files"] = sorted(st.saved)
    (st.out_dir / "report_chara.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=_json_default) + "\n", encoding="utf-8")
    log(f"\n✅ 立ち絵 {len(st.saved)} 枚（期待値 {len(EXPRESSIONS) + 4 * len(OUTFIT_EXPRS)} 枚）, 生成 {st.gen.count} 回, {report['minutes']} 分")
    ok = bool(st.saved)
    st.unload()
    return 0 if ok else 2


def _json_default(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, tuple):
        return list(o)
    return str(o)


def write_meta(st: Studio, base_seed: int, extra: dict | None = None) -> None:
    meta_path = st.chara_dir / "milty_generation.json"
    meta = {}
    if meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            meta = {}
    files = sorted(set(meta.get("files", [])) | {f"{k}.webp" for k in st.saved})
    meta.update({
        "model": MODEL_ID, "license": "CreativeML Open RAIL++-M", "vae": VAE_FIX_ID, "seed": SEED, "base_seed": base_seed,
        "steps": STEPS, "guidance": GUIDANCE, "scheduler": "EulerAncestralDiscreteScheduler",
        "size": [GEN_W, GEN_H], "output": [OUT_W, OUT_H], "background_removal": "rembg isnet-anime",
        "prompt_skeleton": HEAD + "<expression>, <extra>, <outfit>" + CHARA + FRAMING + STYLE + QUALITY, "negative": NEG,
        "outfits": OUTFITS, "outfit_negative": OUTFIT_NEG, "expressions": EXPR_TAGS, "expr_method": EXPR_METHOD,
        "expr_inpaint_strength": EXPR_INPAINT_STRENGTH, "outfit_strength": OUTFIT_STRENGTH, "files": files,
        "note": "完全新規のオリジナルキャラクター。既存キャラクター名・作品名・作家名はプロンプトに含めていない。",
    })
    if extra:
        meta.setdefault("jobs", []).append(extra)
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2, default=_json_default) + "\n", encoding="utf-8")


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
