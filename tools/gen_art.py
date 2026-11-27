"""Wisp & Wrench art pipeline.

Generates game art from tools/art_manifest.json using the OpenAI Images API.
Reads OPENAI_API_KEY from the repo-root .env (never shipped in builds).

Usage:
    python tools/gen_art.py                 # generate every missing asset
    python tools/gen_art.py wrench_body     # (re)generate specific ids
    python tools/gen_art.py --force         # regenerate everything
"""
import base64
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "tools", "art_manifest.json")
OUT_DIR = os.path.join(ROOT, "game", "assets", "art")


def load_key():
    with open(os.path.join(ROOT, ".env"), encoding="utf-8") as f:
        for line in f:
            if line.startswith("OPENAI_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("OPENAI_API_KEY missing from .env")


def generate(key, manifest, asset):
    style = manifest["styles"][asset.get("style", "world")]
    prompt = f"{asset['prompt']}\n\nStyle: {style}"
    body = {
        "model": asset.get("model") or (manifest.get("sprite_model") if asset.get("transparent") else None) or manifest.get("model", "gpt-image-2"),
        "prompt": prompt,
        "size": asset.get("size", "1024x1024"),
        "quality": asset.get("quality", "high"),
        "n": 1,
    }
    if asset.get("transparent"):
        body["background"] = "transparent"
    req = urllib.request.Request(
        "https://api.openai.com/v1/images/generations",
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=600) as r:
        data = json.load(r)
    png = base64.b64decode(data["data"][0]["b64_json"])
    path = os.path.join(OUT_DIR, asset["id"] + ".png")
    with open(path, "wb") as f:
        f.write(png)
    raw = os.path.join(ROOT, "tools", "raw_art", asset["id"] + ".png")
    if os.path.exists(raw):
        os.remove(raw)  # fresh art: let process_art take a new raw copy
    return path


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    with open(MANIFEST, encoding="utf-8") as f:
        manifest = json.load(f)
    os.makedirs(OUT_DIR, exist_ok=True)
    key = load_key()
    todo = []
    for a in manifest["assets"]:
        if args and a["id"] not in args:
            continue
        exists = os.path.exists(os.path.join(OUT_DIR, a["id"] + ".png"))
        if exists and not force and not args:
            continue
        todo.append(a)
    print(f"generating {len(todo)} asset(s)")

    def job(a):
        try:
            print("ok  ", a["id"], generate(key, manifest, a), flush=True)
        except urllib.error.HTTPError as e:
            print("FAIL", a["id"], e.code, e.read().decode()[:400], flush=True)
        except Exception as e:  # noqa: BLE001
            print("FAIL", a["id"], repr(e), flush=True)

    with ThreadPoolExecutor(max_workers=6) as ex:
        list(ex.map(job, todo))


if __name__ == "__main__":
    main()
