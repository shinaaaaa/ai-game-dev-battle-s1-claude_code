#!/usr/bin/env python3
"""
常駐アセットワーカー（colab/asset_worker.ipynb から起動）。

GitHub のジョブ用ブランチ `colab-jobs` を 30〜60 秒ごとに見て、`jobs/pending/*.json` を 1 件ずつ処理する。

  jobs/pending/<id>.json   投入されたジョブ（tools/colab_job.mjs が作る）
  jobs/running/<id>.json   処理中（claim 時に pending から移動して push。attempts を +1）
  jobs/done/<id>.json      終了（result: status / branch / commit / files / minutes / error）
  jobs/logs/<id>.json      ログ末尾と結果の詳細
  jobs/worker.json         ワーカーの状態（heartbeat）
  jobs/PAUSE               このファイルがある間は新しいジョブを取らない

切断に強くする仕組み
  - 生成物はジョブの最後にまとめて結果ブランチへ push し、その後でジョブを done に移す。
    途中で Colab が切れたら running/ に残る → 次に起動したワーカーが拾い直す（attempts が MAX_ATTEMPTS を超えたら failed）。
  - ワーカーは 1 台だけ動かす前提（起動時に running/ のジョブはすべて「前回の自分」のものとして拾い直す）。
  - git の push が競合したら fetch → 取り直してやり直す。

モデル
  - 画像（Animagine XL 4.0 + CLIP + rembg）は同じプロセスに 1 回だけ読み込む（chara_gen.Studio）。
  - BGM（ACE-Step）は venv の python で `bgm_gen.py --serve` を常駐させ、JSON 行でやりとりする。
  - L4（24GB）で両方を同時に載せると不安定なので、種類が切り替わるときだけもう片方を解放する。

    GH_TOKEN=... python worker.py --repo-slug owner/name [--ace-python /content/ace_venv/bin/python]
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import os
import shlex
import shutil
import socket
import subprocess
import threading
import sys
import time
import traceback
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

JOBS_BRANCH = "colab-jobs"
DEFAULT_RESULT_BRANCH = "assets/colab-jobs"
DEFAULT_BASE = "claude/stoic-brahmagupta-o6ivvn"
MAX_ATTEMPTS = 3
HEARTBEAT_SEC = 15 * 60
JST = dt.timezone(dt.timedelta(hours=9))
CHARA_DIR = "public/assets/chara"
TYPES = ("chara", "outfit", "bg", "bgm")

TOKEN = os.environ.get("GH_TOKEN", "")
# GPU メモリの断片化を減らす（torch を読み込む前に設定）
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
LOG_TAIL: collections.deque[str] = collections.deque(maxlen=800)


def now() -> str:
    return dt.datetime.now(JST).isoformat(timespec="seconds")


def mask(s: str) -> str:
    return s.replace(TOKEN, "***") if TOKEN else s


def log(*a) -> None:
    line = mask(" ".join(str(x) for x in a))
    LOG_TAIL.append(line)
    print(line, flush=True)


class GitError(RuntimeError):
    pass


def git(args: list[str], cwd: Path, check: bool = True, quiet: bool = True) -> subprocess.CompletedProcess:
    r = subprocess.run(["git", *args], cwd=str(cwd), text=True, capture_output=True)
    if not quiet or (check and r.returncode != 0):
        out = mask((r.stdout or "") + (r.stderr or "")).strip()
        log("$ git " + mask(" ".join(shlex.quote(a) for a in args)) + (f"\n{out[-2000:]}" if out else ""))
    if check and r.returncode != 0:
        raise GitError(f"git {args[0]} failed ({r.returncode})")
    return r


# ====================================================================== ジョブキュー（colab-jobs ブランチ）
class Queue:
    def __init__(self, path: Path, url: str, worker_id: str):
        self.path, self.url, self.worker_id = path, url, worker_id
        self.lock = threading.RLock()  # ジョブ中の heartbeat スレッドと本体が同じ作業ツリーを触らないように

    def setup(self):
        if (self.path / ".git").exists():
            shutil.rmtree(self.path)
        self.path.mkdir(parents=True, exist_ok=True)
        git(["init", "-q"], self.path)
        git(["remote", "add", "origin", self.url], self.path)
        self._ident(self.path)
        if not self._fetch():
            log(f"ジョブ用ブランチ {JOBS_BRANCH} が無いので作成します")
            git(["checkout", "-q", "--orphan", JOBS_BRANCH], self.path)
            for d in ("pending", "running", "done", "logs"):
                (self.path / "jobs" / d).mkdir(parents=True, exist_ok=True)
                (self.path / "jobs" / d / ".gitkeep").write_text("")
            (self.path / "README.md").write_text(
                "# colab-jobs\n\nColab の常駐ワーカー（colab/asset_worker.ipynb）用のジョブキューです。\n"
                "ジョブは `node tools/colab_job.mjs` で投入します。詳しくは docs/ASSET_PIPELINE.md。\n", encoding="utf-8")
            git(["add", "-A"], self.path)
            git(["commit", "-q", "-m", "colab-jobs: init"], self.path)
            git(["push", "-q", "origin", f"HEAD:refs/heads/{JOBS_BRANCH}"], self.path)
            self._fetch()
        git(["checkout", "-q", "-B", JOBS_BRANCH, f"origin/{JOBS_BRANCH}"], self.path)

    @staticmethod
    def _ident(p: Path):
        git(["config", "user.name", "colab-asset-worker"], p)
        git(["config", "user.email", "colab-asset-worker@users.noreply.github.com"], p)

    def _fetch(self) -> bool:
        r = git(["fetch", "-q", "--depth", "20", "origin", f"+refs/heads/{JOBS_BRANCH}:refs/remotes/origin/{JOBS_BRANCH}"],
                self.path, check=False)
        return r.returncode == 0

    def sync(self):
        if not self._fetch():
            raise GitError("colab-jobs を取得できません")
        git(["reset", "-q", "--hard", f"origin/{JOBS_BRANCH}"], self.path)
        git(["clean", "-qfd"], self.path)

    def d(self, name: str) -> Path:
        p = self.path / "jobs" / name
        p.mkdir(parents=True, exist_ok=True)
        return p

    def list(self, state: str) -> list[Path]:
        return sorted(self.d(state).glob("*.json"))

    def transact(self, message: str, mutate, tries: int = 6):
        """sync → mutate(queue) → commit → push。push が競合したら最初からやり直す。
        mutate が False を返したら何もしない（例: 他で取られた）。戻り値は mutate の戻り値。"""
        with self.lock:
            return self._transact(message, mutate, tries)

    def _transact(self, message: str, mutate, tries: int):
        for i in range(tries):
            self.sync()
            res = mutate(self)
            if res is False:
                return False
            git(["add", "-A"], self.path)
            if git(["diff", "--cached", "--quiet"], self.path, check=False).returncode == 0:
                return res
            git(["commit", "-q", "-m", message], self.path)
            r = git(["push", "-q", "origin", f"HEAD:refs/heads/{JOBS_BRANCH}"], self.path, check=False)
            if r.returncode == 0:
                return res
            err = mask((r.stderr or "").strip())[-600:]
            if any(k in err for k in ("403", "Permission", "denied", "Authentication", "401", "not found", "Write access")):
                raise GitError("colab-jobs に push できません（トークンに書き込み権限がありません）: " + err)
            log(f"  colab-jobs への push が失敗（{i + 1}/{tries}）。取り直して再試行 … {err}")
            time.sleep(3 + 2 * i)
        raise GitError("colab-jobs に push できませんでした")

    # -- 状態ファイル
    def heartbeat(self, state: str, job: str | None = None, extra: dict | None = None):
        def m(q):
            p = q.path / "jobs" / "worker.json"
            w = {}
            if p.exists():
                try:
                    w = json.loads(p.read_text(encoding="utf-8"))
                except Exception:  # noqa: BLE001
                    w = {}
            w.update({"worker_id": self.worker_id, "state": state, "job": job, "heartbeat_at": now(), **(extra or {})})
            p.write_text(json.dumps(w, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            return True
        try:
            self.transact(f"worker: {state}" + (f" {job}" if job else ""), m)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] heartbeat の push に失敗: {e!r}")


def read_json(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def write_json(p: Path, o: dict):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(o, ensure_ascii=False, indent=2, default=_default) + "\n", encoding="utf-8")


def _default(o):
    try:
        import numpy as np

        if isinstance(o, np.integer):
            return int(o)
        if isinstance(o, np.floating):
            return float(o)
    except Exception:  # noqa: BLE001
        pass
    if isinstance(o, (tuple, set)):
        return list(o)
    if isinstance(o, Path):
        return str(o)
    return str(o)


# ====================================================================== 結果ブランチ（作業用 clone）
class Repo:
    def __init__(self, path: Path, url: str):
        self.path, self.url = path, url

    def setup(self, base: str):
        if not (self.path / ".git").exists():
            if self.path.exists():
                shutil.rmtree(self.path)
            self.path.mkdir(parents=True)
            git(["init", "-q"], self.path)
            git(["remote", "add", "origin", self.url], self.path)
            Queue._ident(self.path)
        git(["remote", "set-url", "origin", self.url], self.path)

    def _fetch(self, branch: str) -> bool:
        r = git(["fetch", "-q", "--depth", "50", "origin", f"+refs/heads/{branch}:refs/remotes/origin/{branch}"], self.path, check=False)
        return r.returncode == 0

    def checkout(self, branch: str, base: str) -> str:
        """結果ブランチがあればその先端、無ければ base から作る。戻り値は使った起点。"""
        git(["reset", "-q", "--hard"], self.path, check=False)
        git(["clean", "-qfd"], self.path, check=False)
        if self._fetch(branch):
            git(["checkout", "-q", "-B", branch, f"origin/{branch}"], self.path)
            return branch
        if not self._fetch(base):
            raise GitError(f"base ブランチ {base} が見つかりません")
        git(["checkout", "-q", "-B", branch, f"origin/{base}"], self.path)
        return base

    def commit_push(self, branch: str, paths: list[str], title: str, body: str) -> str | None:
        paths = [p for p in dict.fromkeys(paths) if (self.path / p).exists()]
        if not paths:
            return None
        git(["add", "-A", "--", *paths], self.path)
        if git(["diff", "--cached", "--quiet"], self.path, check=False).returncode == 0:
            log("  （コミットする変更なし）")
            return git(["rev-parse", "HEAD"], self.path).stdout.strip()
        git(["commit", "-q", "-m", title, "-m", body], self.path)
        for i in range(5):
            r = git(["push", "-q", "origin", f"HEAD:refs/heads/{branch}"], self.path, check=False)
            if r.returncode == 0:
                return git(["rev-parse", "HEAD"], self.path).stdout.strip()
            log(f"  {branch} への push が失敗（{i + 1}/5）。rebase して再試行 …")
            time.sleep(5 + 5 * i)
            if self._fetch(branch):
                if git(["rebase", "-q", f"origin/{branch}"], self.path, check=False).returncode != 0:
                    git(["rebase", "--abort"], self.path, check=False)
                    # 同じファイルを別ジョブが更新した → こちらの版で上書き（後勝ち）
                    git(["reset", "-q", "--soft", f"origin/{branch}"], self.path, check=False)
                    git(["commit", "-q", "-m", title, "-m", body], self.path, check=False)
        raise GitError(f"{branch} に push できませんでした")


# ====================================================================== モデル
class Models:
    def __init__(self, repo: Path, ace_python: str | None):
        self.repo = repo
        self.ace_python = ace_python
        self.studio = None
        self.bgm: subprocess.Popen | None = None

    def image(self):
        if self.bgm is not None:
            self.stop_bgm()
        if self.studio is None:
            import chara_gen

            self.studio = chara_gen.Studio(self.repo)
        return self.studio.load()

    def free_image(self):
        if self.studio is not None and self.studio.gen is not None:
            log("（画像モデルを解放）")
            self.studio.unload()

    def bgm_server(self) -> subprocess.Popen:
        if self.bgm is not None and self.bgm.poll() is None:
            return self.bgm
        self.free_image()
        py = self.ace_python or sys.executable
        if not Path(py).exists():
            raise RuntimeError(f"ACE-Step 用の python が見つかりません: {py}")
        log("ACE-Step サーバーを起動 …")
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "TOKENIZERS_PARALLELISM": "false"}
        env.pop("GH_TOKEN", None)
        self.bgm = subprocess.Popen([py, "-u", str(HERE / "bgm_gen.py"), "--serve"], cwd=str(HERE), env=env,
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        return self.bgm

    def stop_bgm(self):
        if self.bgm is None:
            return
        log("（ACE-Step サーバーを停止）")
        try:
            self.bgm.stdin.close()
            self.bgm.wait(timeout=30)
        except Exception:  # noqa: BLE001
            self.bgm.kill()
        self.bgm = None

    def bgm_request(self, req: dict) -> dict:
        p = self.bgm_server()
        p.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
        p.stdin.flush()
        for line in p.stdout:
            line = line.rstrip("\n").split("\r")[-1]
            if line.startswith("@@RESULT "):
                return json.loads(line[len("@@RESULT "):])
            if "%|" in line and "100%" not in line:
                continue
            if line and line != "@@READY":
                log("  │ " + line)
        code = p.wait()
        self.bgm = None
        return {"status": "failed", "error": f"ACE-Step サーバーが終了しました（終了コード {code}）"}


# ====================================================================== ジョブの実行
def _split(v, default):
    if v is None or v == "" or v == []:
        return list(default)
    if isinstance(v, str):
        return [x.strip() for x in v.split(",") if x.strip()]
    return list(v)


def _per(v, key, default=None):
    """数値 or {表情: 数値} のどちらでも受ける"""
    if isinstance(v, dict):
        return v.get(key, v.get("*", default))
    return default if v is None else v


def _meta_seed(repo: Path) -> int:
    import chara_gen as cg

    p = repo / CHARA_DIR / "milty_generation.json"
    try:
        return int(json.loads(p.read_text(encoding="utf-8")).get("base_seed") or cg.SEED)
    except Exception:  # noqa: BLE001
        return cg.SEED


def _ref_path(repo: Path, name: str) -> str | None:
    for ext in ("webp", "png"):
        rel = f"{CHARA_DIR}/{name}.{ext}"
        if (repo / rel).exists():
            return rel
    return None


def run_chara(models: Models, repo: Path, job: dict) -> dict:
    """表情差分。params:
    expressions [..]、outfit("default")、new_base(false)、n_base(6)、n_cand(4)、seed、method("inpaint_face"|"img2img")、
    strength（数値 or {表情: 数値}）、mask_scale（顔マスクの大きさ 1.2）、prompt_extra / negative_extra（数値 or {表情: 文字列} 可）、
    expr_tags {表情: タグ（置き換え）}、expr_tags_extra {表情: タグ（追加）}、clip_text {表情: 英文}、reference、name_suffix"""
    import chara_gen as cg

    p = job.get("params") or {}
    st = models.image()
    outfit = p.get("outfit") or "default"
    prefix = "milty" if outfit == "default" else f"milty_{outfit}"
    suffix = p.get("name_suffix") or ""
    exprs = _split(p.get("expressions"), cg.EXPRESSIONS[1:] if outfit == "default" else cg.OUTFIT_EXPRS[1:])
    bad = [e for e in exprs if e not in cg.EXPRESSIONS]
    if bad:
        raise ValueError(f"未知の表情: {bad}（使えるもの: {cg.EXPRESSIONS}）")
    base_seed = int(p.get("seed") or _meta_seed(repo))
    n_cand = int(p.get("n_cand") or 4)
    method = p.get("method") or cg.EXPR_METHOD
    out: dict = {"files": [], "expr": {}}

    extra_all = p.get("prompt_extra") if isinstance(p.get("prompt_extra"), str) else ""
    neg_all = p.get("negative_extra") if isinstance(p.get("negative_extra"), str) else ""
    if p.get("new_base"):
        if outfit != "default":
            raise ValueError("new_base は outfit=default のときだけ使えます（衣装の基準は outfit ジョブで作り直してください）")
        log(f"基準立ち絵を {p.get('n_base') or 6} 枚から選び直します（seed {base_seed}〜）")
        b = st.base(int(p.get("n_base") or 6), base_seed, extra=extra_all, neg_extra=neg_all)
        base_im = b["best"]["im"]
        base_seed = b["best"]["seed"]
        out["base"] = {"seed": base_seed, "candidates": b["report"]}
        out["files"].append(st.finalize(f"milty_normal{suffix}", base_im, b["best"]["rgba"])["file"])
        exprs = [e for e in exprs if e != "normal"]
    else:
        ref = p.get("reference") or _ref_path(repo, f"{prefix}_normal")
        base_im = st.reference(ref) if ref else None
        if base_im is None:
            raise ValueError(f"基準画像が見つかりません: {ref or prefix + '_normal'}（new_base=true で作り直すか reference を指定）")
        log(f"基準: {ref}")
        out["reference"] = ref

    tags = p.get("expr_tags") or {}
    tags_extra = p.get("expr_tags_extra") or {}
    clip = p.get("clip_text") or {}
    for expr in exprs:
        et = tags.get(expr)
        if tags_extra.get(expr):
            et = (et or cg.EXPR_TAGS[expr]) + ", " + tags_extra[expr]
        extra = _per(p.get("prompt_extra"), expr, "") or ""
        neg = _per(p.get("negative_extra"), expr, "") or ""
        default_strength = (cg.OUTFIT_EXPR_STRENGTH if outfit != "default" else {}).get(expr)
        try:
            r = st.expression(base_im, expr, outfit=outfit, seed=base_seed, n_cand=n_cand, method=method,
                              strength=_per(p.get("strength"), expr, default_strength), extra=extra, neg_extra=neg,
                              expr_tags=et, clip_text=clip.get(expr), mask_scale=float(p.get("mask_scale") or 1.2))
            out["expr"][expr] = {k: v for k, v in r.items() if k != "best"}
            out["files"].append(st.finalize(f"{prefix}_{expr}{suffix}", r["best"]["im"], r["best"]["rgba"])["file"])
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            out["expr"][expr] = {"error": repr(e)}
            log(f"  [warn] 表情 {expr} は失敗")
    cg.write_meta(st, base_seed, {"job": job["id"], "type": "chara", "params": p, "at": now()})
    out["files"].append(f"{CHARA_DIR}/milty_generation.json")
    return out


def run_outfit(models: Models, repo: Path, job: dict) -> dict:
    """衣装差分。params:
    outfit（必須。既存 id か新しい id）、outfit_tags / outfit_neg / clip_text（新しい衣装や強化用。既存 id でも上書きできる）、
    expressions ["normal","smile","joy"]（normal を含まない場合は既存の milty_<outfit>_normal を基準に表情だけ作る）、
    mode("mixed"|"img2img"|"txt2img")、strength(0.8)、expr_strength {表情: 数値}、n_cand、seed、prompt_extra、negative_extra、
    reference（衣装の元にする立ち絵。既定 milty_normal）、mask_scale、name_suffix"""
    import chara_gen as cg

    p = job.get("params") or {}
    outfit = p.get("outfit")
    if not outfit:
        raise ValueError("params.outfit が必要です")
    if outfit not in cg.OUTFITS and not p.get("outfit_tags"):
        raise ValueError(f"新しい衣装 {outfit} には outfit_tags（英語タグ）が必要です。既存: {list(cg.OUTFITS)}")
    st = models.image()
    suffix = p.get("name_suffix") or ""
    exprs = _split(p.get("expressions"), cg.OUTFIT_EXPRS)
    bad = [e for e in exprs if e not in cg.EXPRESSIONS]
    if bad:
        raise ValueError(f"未知の表情: {bad}")
    base_seed = int(p.get("seed") or _meta_seed(repo))
    n_cand = int(p.get("n_cand") or 4)
    ot, on = p.get("outfit_tags"), p.get("outfit_neg")
    if ot and not ot.rstrip().endswith(","):
        ot = ot.rstrip() + ", "
    if on and not on.rstrip().endswith(","):
        on = on.rstrip() + ", "
    extra, neg = p.get("prompt_extra") or "", p.get("negative_extra") or ""
    out: dict = {"files": [], "expr": {}}

    if "normal" in exprs:
        ref = p.get("reference") or _ref_path(repo, "milty_normal")
        base_im = st.reference(ref) if ref else None
        if base_im is None:
            raise ValueError("基準立ち絵 milty_normal が見つかりません")
        r = st.outfit(base_im, base_seed, outfit, seed=p.get("seed"), n_cand=n_cand, strength=float(p.get("strength") or cg.OUTFIT_STRENGTH),
                      mode=p.get("mode") or "mixed", extra=extra, neg_extra=neg, outfit_tags=ot, outfit_neg=on,
                      clip_text=p.get("clip_text"))
        out["normal"] = {k: v for k, v in r.items() if k != "best"}
        out["files"].append(st.finalize(f"milty_{outfit}_normal{suffix}", r["best"]["im"], r["best"]["rgba"])["file"])
        o_base = r["best"]["im"]
    else:
        ref = _ref_path(repo, f"milty_{outfit}_normal{suffix}") or _ref_path(repo, f"milty_{outfit}_normal")
        o_base = st.reference(ref) if ref else None
        if o_base is None:
            raise ValueError(f"milty_{outfit}_normal が無いので、expressions に normal を含めてください")
        out["reference"] = ref

    es = p.get("expr_strength") or {}
    clip = p.get("clip_text_expr") or {}
    for expr in [e for e in exprs if e != "normal"]:
        try:
            e = st.expression(o_base, expr, outfit=outfit, seed=base_seed + 7000, n_cand=max(2, n_cand // 2),
                              method=p.get("method") or cg.EXPR_METHOD,
                              strength=_per(es, expr, cg.OUTFIT_EXPR_STRENGTH.get(expr)), extra=extra, neg_extra=neg,
                              outfit_tags=ot, outfit_neg=on, clip_text=clip.get(expr), mask_scale=float(p.get("mask_scale") or 1.2))
            out["expr"][expr] = {k: v for k, v in e.items() if k != "best"}
            out["files"].append(st.finalize(f"milty_{outfit}_{expr}{suffix}", e["best"]["im"], e["best"]["rgba"])["file"])
        except Exception as ex:  # noqa: BLE001
            traceback.print_exc()
            out["expr"][expr] = {"error": repr(ex)}
    cg.write_meta(st, _meta_seed(repo), {"job": job["id"], "type": "outfit", "params": p, "at": now()})
    out["files"].append(f"{CHARA_DIR}/milty_generation.json")
    return out


def run_bg(models: Models, repo: Path, job: dict) -> dict:
    """背景。params: name("title")、prompt、negative、size [w,h] or "1080x1920"、seed、n_cand(3)、hires_strength(0.35)、clip_text、max_kb(450)"""
    import chara_gen as cg

    p = job.get("params") or {}
    st = models.image()
    size = p.get("size") or [1080, 1920]
    if isinstance(size, str):
        size = [int(x) for x in size.lower().split("x")]
    name = p.get("name") or "title"
    r = st.background(name, prompt_text=p.get("prompt") or cg.BG_PROMPT, neg=p.get("negative") or cg.BG_NEG, size=tuple(size),
                      seed=int(p.get("seed") or cg.SEED + 300), n_cand=int(p.get("n_cand") or 3),
                      hires_strength=float(p.get("hires_strength", 0.35)), clip_text=p.get("clip_text") or cg.CLIP_BG,
                      max_kb=int(p.get("max_kb") or 450))
    r["files"] = [r["file"], f"colab_out/preview_bg_{name}.jpg"]
    return r


def run_bgm(models: Models, repo: Path, job: dict, work_root: Path) -> dict:
    """BGM。params: songs（["main","fever"] または {id: {prompt, prompt_extra, bpm, duration}}）、candidates(2)、seed、no_demucs"""
    p = job.get("params") or {}
    songs = p.get("songs") or ["title", "main", "fever"]
    if isinstance(songs, str):
        songs = _split(songs, [])
    if isinstance(songs, list):
        songs = {s: {} for s in songs}
    report_name = f"report_bgm_{job['id']}.json"
    req = {"repo": str(repo), "work": str(work_root / job["id"]), "songs": songs, "candidates": int(p.get("candidates") or 2),
           "seed": p.get("seed"), "no_demucs": bool(p.get("no_demucs")), "report_name": report_name}
    res = models.bgm_request(req)
    if res.get("status") != "ok":
        raise RuntimeError(res.get("error") or f"BGM 生成に失敗: {res.get('songs')}")
    res["files"] = list(res.get("files") or []) + ["public/assets/bgm/manifest.json", f"colab_out/{report_name}"]
    return res


def summarize(job: dict, res: dict) -> str:
    t = job["type"]
    files = [f for f in res.get("files", []) if f.endswith((".webp", ".ogg", ".mp3"))]
    stems = list(dict.fromkeys(Path(f).stem for f in files))
    return f"{t}: " + ", ".join(stems[:12]) + (" …" if len(stems) > 12 else "")


def execute(models: Models, repo: Repo, job: dict, work_root: Path) -> dict:
    t0 = time.time()
    branch = job.get("branch") or DEFAULT_RESULT_BRANCH
    base = job.get("base") or DEFAULT_BASE
    origin = repo.checkout(branch, base)
    log(f"結果ブランチ: {branch}（起点 {origin}）")
    rp = repo.path
    if models.studio is not None:
        models.studio.saved.clear()
    t = job["type"]
    if t == "chara":
        res = run_chara(models, rp, job)
    elif t == "outfit":
        res = run_outfit(models, rp, job)
    elif t == "bg":
        res = run_bg(models, rp, job)
    elif t == "bgm":
        res = run_bgm(models, rp, job, work_root)
    else:
        raise ValueError(f"未知のジョブ種別: {t}（{TYPES}）")

    files = list(res.get("files") or [])
    if t in ("chara", "outfit") and models.studio is not None and models.studio.saved:
        name = f"preview_{job['id']}.jpg"
        models.studio.preview([(t, [(k.replace("milty_", ""), v) for k, v in models.studio.saved.items()])], name)
        files.append(f"colab_out/{name}")
        res["preview"] = f"colab_out/{name}"
    minutes = round((time.time() - t0) / 60, 1)
    rep = {"job": job, "result": res, "minutes": minutes, "finished_at": now()}
    write_json(rp / "colab_out" / "jobs" / f"{job['id']}.json", rep)
    files.append(f"colab_out/jobs/{job['id']}.json")
    if not any(f.endswith((".webp", ".ogg", ".mp3")) for f in files):
        raise RuntimeError("生成物がありません（すべて失敗）")
    note = job.get("note") or ""
    commit = repo.commit_push(branch, files, f"assets(colab-job): {summarize(job, res)}",
                              f"colab/asset_worker.ipynb のジョブ {job['id']} により自動生成。\n"
                              + (f"メモ: {note}\n" if note else "")
                              + f"params: {json.dumps(job.get('params') or {}, ensure_ascii=False)[:1500]}")
    return {"status": "ok", "branch": branch, "commit": commit, "files": files, "minutes": minutes,
            "preview": res.get("preview"), "summary": summarize(job, res), "detail": res}


STUDIO_FILES = ["audio_post.py", "chara_gen.py", "bgm_gen.py", "worker.py"]
SCRIPT_SHA = ""


def sync_scripts(repo_slug: str) -> bool:
    """main の最新コミットを SHA で指定して colab/studio/*.py を取り込む（raw の CDN キャッシュで古い版を掴まないため）。
    worker.py 自身が変わったら True（呼び出し側で再起動）。他のファイルは import 前なので書き換えるだけでよい。"""
    import urllib.request

    here = Path(__file__).resolve().parent
    hdr = {"Accept": "application/vnd.github+json", "User-Agent": "asset-worker"}
    if TOKEN:
        hdr["Authorization"] = f"Bearer {TOKEN}"
    try:
        with urllib.request.urlopen(urllib.request.Request(f"https://api.github.com/repos/{repo_slug}/commits/main", headers=hdr), timeout=30) as r:
            sha = json.load(r)["sha"]
    except Exception as e:  # noqa: BLE001
        log(f"[warn] 最新コミットを確認できません（手元のスクリプトで続行）: {mask(repr(e))}")
        return False
    changed = []
    for f in STUDIO_FILES:
        try:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{repo_slug}/{sha}/colab/studio/{f}", timeout=30) as r:
                body = r.read()
            compile(body, f, "exec")
            dst = here / f
            if not dst.exists() or dst.read_bytes() != body:
                dst.write_bytes(body)
                changed.append(f)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] {f} を取り込めません: {mask(repr(e))}")
    global SCRIPT_SHA
    SCRIPT_SHA = sha[:7]
    log(f"📌 スクリプト: main@{sha[:7]}" + (f"（更新: {', '.join(changed)}）" if changed else "（最新）"))
    return "worker.py" in changed


# ====================================================================== メインループ
EXIT_RESTART = 75  # 起動セルが最新スクリプトを取り込んで、すぐ起動し直す
EXIT_AUTH = 77     # トークンの問題。起動セルは再起動せず、入れ直し方を案内する


def _restart_marker(q: Queue) -> str:
    p = q.path / "jobs" / "RESTART"
    try:
        return p.read_text(encoding="utf-8").strip() if p.exists() else ""
    except Exception:  # noqa: BLE001
        return ""


def claim(q: Queue, path_name: str, worker_id: str):
    def m(qq: Queue):
        src = qq.d("pending") / path_name
        if not src.exists():
            return False
        job = read_json(src)
        job.setdefault("id", Path(path_name).stem)
        job["status"] = "running"
        job["attempts"] = int(job.get("attempts") or 0) + 1
        job["claimed_by"] = worker_id
        job["started_at"] = now()
        write_json(qq.d("running") / path_name, job)
        src.unlink()
        return job
    return q.transact(f"job: start {Path(path_name).stem}", m)


def finish(q: Queue, path_name: str, job: dict, result: dict):
    def m(qq: Queue):
        src = qq.d("running") / path_name
        if src.exists():
            src.unlink()
        pend = qq.d("pending") / path_name
        if pend.exists():
            pend.unlink()
        detail = result.pop("detail", None)
        done = {**job, "status": result.get("status"), "finished_at": now(), "result": result}
        write_json(qq.d("done") / path_name, done)
        write_json(qq.d("logs") / path_name, {"id": job["id"], "status": result.get("status"), "result": result,
                                              "detail": detail, "log_tail": list(LOG_TAIL)})
        return True
    q.transact(f"job: {result.get('status')} {job['id']}", m)


def recover(q: Queue, worker_id: str):
    """前回切断で running/ に残ったジョブを pending に戻す（試行回数超過なら failed で done へ）"""
    def m(qq: Queue):
        moved = []
        for p in qq.list("running"):
            job = read_json(p)
            if int(job.get("attempts") or 0) >= MAX_ATTEMPTS:
                job.update(status="failed", finished_at=now(),
                           result={"status": "failed", "error": f"{MAX_ATTEMPTS} 回試しても完了しませんでした（切断・クラッシュ）"})
                write_json(qq.d("done") / p.name, job)
            else:
                job["status"] = "pending"
                job["requeued_at"] = now()
                job["requeued_from"] = job.get("claimed_by")
                # 再開時は優先（先頭に来るように）
                job["priority"] = min(int(job.get("priority") or 0), -1)
                write_json(qq.d("pending") / p.name, job)
            p.unlink()
            moved.append(p.name)
        return moved or False
    r = q.transact(f"worker {worker_id}: requeue interrupted jobs", m)
    if r:
        log(f"🔁 前回途中だったジョブを拾い直します: {r}")


def order(q: Queue) -> list[str]:
    items = []
    for p in q.list("pending"):
        try:
            j = read_json(p)
        except Exception:  # noqa: BLE001
            j = {}
        items.append((int(j.get("priority") or 0), str(j.get("created_at") or ""), p.name))
    return [n for _, _, n in sorted(items)]


def main() -> int:
    a = argparse.ArgumentParser()
    a.add_argument("--repo-slug", required=True, help="owner/name")
    a.add_argument("--root", default="/content/worker")
    a.add_argument("--ace-python", default=None)
    a.add_argument("--poll", type=int, default=45, help="ポーリング間隔（秒、30〜60 推奨）")
    a.add_argument("--once", action="store_true", help="pending を処理し切ったら終了（テスト用）")
    a.add_argument("--remote-url", default=None, help="テスト用: GitHub 以外の remote")
    a.add_argument("--preload", choices=["none", "image", "bgm"], default="image", help="起動時に読み込んでおくモデル")
    args = a.parse_args()

    if not args.remote_url and sync_scripts(args.repo_slug):
        log("🔄 worker.py が新しくなったので起動し直します")
        return EXIT_RESTART
    url = args.remote_url or f"https://x-access-token:{TOKEN}@github.com/{args.repo_slug}.git"
    root = Path(args.root)
    worker_id = f"{socket.gethostname()[:12]}-{uuid.uuid4().hex[:6]}"
    log(f"🤖 asset worker {worker_id} 起動（{now()}）")
    q = Queue(root / "jobs", url, worker_id)
    q.setup()
    repo = Repo(root / "repo", url)
    repo.setup(DEFAULT_BASE)
    models = Models(repo.path, args.ace_python)
    recover(q, worker_id)
    # モデル読み込み（初回は数GBのダウンロードで10分以上かかる）より前に、起動したことを知らせる
    q.heartbeat("starting", extra={"started_at": now(), "processed": 0, "poll_sec": args.poll, "gpu": "", "gpu_diag": {}})
    if args.preload != "none":
        try:
            models.image() if args.preload == "image" else models.bgm_server()
        except Exception as e:  # noqa: BLE001
            log(f"[warn] モデルの事前読み込みに失敗（ジョブ実行時に再試行します）: {mask(repr(e))}")
    gpu = ""
    try:
        gpu = subprocess.run(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"], capture_output=True, text=True,
                             timeout=20).stdout.strip()
    except Exception:  # noqa: BLE001
        pass
    processed = 0
    diag = {}
    try:
        import chara_gen as _cg

        diag = _cg.gpu_report(models.studio)
        log(f"GPU 診断: {json.dumps(diag, ensure_ascii=False)}")
    except Exception as e:  # noqa: BLE001
        log(f"[warn] GPU 診断に失敗: {e!r}")
    q.heartbeat("idle", extra={"started_at": now(), "gpu": gpu, "processed": processed, "poll_sec": args.poll, "gpu_diag": diag, "script_sha": SCRIPT_SHA})
    last_hb = time.time()
    poll = max(30, min(60, args.poll))
    restart_seen = _restart_marker(q)
    log(f"👀 {JOBS_BRANCH} の jobs/pending/ を {poll} 秒ごとに確認します。このタブは開いたままにしてください。")

    while True:
        try:
            with q.lock:
                q.sync()
            paused = (q.path / "jobs" / "PAUSE").exists()
            names = [] if paused else order(q)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] ジョブ一覧の取得に失敗: {e!r}（{poll} 秒後に再試行）")
            names, paused = [], False
        if _restart_marker(q) != restart_seen:
            log("🔄 再起動の依頼を受けました。最新のスクリプトを取り込んで起動し直します。")
            q.heartbeat("restarting", extra={"processed": processed})
            models.stop_bgm()
            return EXIT_RESTART
        if not names:
            if args.once:
                break
            if time.time() - last_hb > HEARTBEAT_SEC:
                q.heartbeat("paused" if paused else "idle", extra={"processed": processed})
                last_hb = time.time()
            time.sleep(poll)
            continue

        name = names[0]
        try:
            job = claim(q, name, worker_id)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] ジョブ {name} を取得できません: {e!r}")
            if "書き込み権限" in str(e):
                log("❌ GitHub トークンに書き込み権限がありません。ワーカーを止めます。")
                models.stop_bgm()
                return EXIT_AUTH
            time.sleep(10)
            continue
        if not job:
            continue
        LOG_TAIL.clear()
        log("\n" + "=" * 70)
        log(f"▶ ジョブ {job['id']}  type={job.get('type')}  試行 {job['attempts']}/{MAX_ATTEMPTS}  {job.get('note') or ''}")
        log("  params: " + json.dumps(job.get("params") or {}, ensure_ascii=False)[:800])
        q.heartbeat("running", job["id"], {"processed": processed})
        t0 = time.time()
        # ジョブ中も 10 分ごとに heartbeat（長いジョブと切断を見分けるため）
        hb_stop = threading.Event()

        def _hb_loop(jid=job["id"], stop=hb_stop):
            while not stop.wait(600):
                q.heartbeat("running", jid, {"processed": processed, "job_minutes": round((time.time() - t0) / 60)})

        threading.Thread(target=_hb_loop, daemon=True).start()
        try:
            if job.get("type") not in TYPES:
                raise ValueError(f"未知のジョブ種別: {job.get('type')}（{TYPES}）")
            result = execute(models, repo, job, root / "bgm_work")
            log(f"✅ ジョブ {job['id']} 完了: {result['summary']}（{result['minutes']} 分）→ {result['branch']} {str(result['commit'])[:8]}")
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            msg = mask(repr(e))
            diag = {}
            if "out of memory" in msg.lower():
                try:
                    import chara_gen as _cg

                    diag = _cg.gpu_report(models.studio)
                    log(f"GPU 診断: {json.dumps(diag, ensure_ascii=False)}")
                except Exception:  # noqa: BLE001
                    pass
                models.free_image()
                models.stop_bgm()
            result = {"status": "failed", "error": msg, "minutes": round((time.time() - t0) / 60, 1),
                      "traceback": mask(traceback.format_exc())[-3000:], "gpu_diag": diag}
            log(f"❌ ジョブ {job['id']} 失敗: {msg}")
        hb_stop.set()
        processed += 1
        try:
            finish(q, name, job, result)
        except Exception as e:  # noqa: BLE001
            log(f"[warn] ジョブ {job['id']} の完了報告に失敗（次回起動時に拾い直されます）: {e!r}")
        q.heartbeat("idle", extra={"processed": processed, "last_job": job["id"], "last_status": result.get("status")})
        last_hb = time.time()
    models.stop_bgm()
    return 0


TOKEN_HELP = (
    "❌ GitHub トークンに、このリポジトリへの書き込み（push）権限がありません。\n"
    "   Fine-grained token: Repository access に対象リポジトリを含め、Repository permissions → Contents を「Read and write」に。\n"
    "   Classic token: スコープ「repo」（公開リポジトリなら「public_repo」）にチェック。\n"
    "   作り直したら、ページは再読み込みせずに「🔑」セル → 「🤖」セルの順に再実行してください。"
)


def check_push_access(repo_slug: str) -> bool | None:
    """トークンで git の受信口（git-receive-pack）に入れるか確かめる。True=書ける / False=拒否 / None=判定不能。
    API の permissions.push は「ユーザーの権限」なので、トークンの権限不足を見抜けない。"""
    import base64
    import urllib.error
    import urllib.request

    auth = base64.b64encode(f"x-access-token:{TOKEN}".encode()).decode()
    req = urllib.request.Request(f"https://github.com/{repo_slug}.git/info/refs?service=git-receive-pack",
                                 headers={"Authorization": f"Basic {auth}", "User-Agent": "git/2.40"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        return False if e.code in (401, 403, 404) else None
    except Exception:  # noqa: BLE001
        return None


if __name__ == "__main__":
    _slug = next((sys.argv[i + 1] for i, a in enumerate(sys.argv[:-1]) if a == "--repo-slug"), "")
    if _slug and "--remote-url" not in sys.argv and check_push_access(_slug) is False:
        log(TOKEN_HELP)
        sys.exit(EXIT_AUTH)
    try:
        sys.exit(main())
    except GitError as e:
        if "書き込み権限" in str(e) or "403" in str(e):
            log(TOKEN_HELP)
            sys.exit(EXIT_AUTH)
        raise
