"""
Checks a dataset before training.

    python check_data.py data/                     # structure, tool schemas, personal-data scan
    python check_data.py data/ --render MODEL_ID   # also render with the model's chat template
                                                   # and report token lengths (needs mlx-lm)

Fails (exit 1) on anything that looks like real personal data: emails, phone numbers,
12-digit IIN, URLs to private documents. Synthetic data only.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

CONTRACT = json.loads((Path(__file__).resolve().parent.parent / "src/server/ai/agent-contract.json").read_text("utf-8"))
SCHEMAS = {t["name"]: t["parameters"] for t in CONTRACT["tools"]}

PII = {
    "email": re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"),
    "phone": re.compile(r"(?:\+7|8)[\s(-]*7\d{2}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}"),
    "iin": re.compile(r"(?<!\d)\d{12}(?!\d)"),
    "url": re.compile(r"https?://", re.I),
}


def check_args(name: str, args: dict) -> list[str]:
    schema = SCHEMAS[name]
    props = schema.get("properties", {})
    errs = [f"missing '{r}'" for r in schema.get("required", []) if r not in args]
    for k, v in args.items():
        if k not in props:
            errs.append(f"unknown arg '{k}'")
            continue
        p = props[k]
        t = p.get("type")
        if t == "string" and not isinstance(v, str):
            errs.append(f"'{k}' must be a string")
        if t == "integer" and not (isinstance(v, int) and not isinstance(v, bool)):
            errs.append(f"'{k}' must be an integer")
        if t == "number" and not isinstance(v, (int, float)):
            errs.append(f"'{k}' must be a number")
        if "enum" in p and v not in p["enum"]:
            errs.append(f"'{k}'={v!r} not in enum")
        if "minimum" in p and isinstance(v, (int, float)) and v < p["minimum"]:
            errs.append(f"'{k}' below minimum")
        if "maximum" in p and isinstance(v, (int, float)) and v > p["maximum"]:
            errs.append(f"'{k}' above maximum")
    if name == "add_grade" and not errs and args["score"] > args["max_score"]:
        errs.append("score above max_score")
    return errs


def check_row(row: dict) -> list[str]:
    errs: list[str] = []
    msgs = row.get("messages")
    if not isinstance(msgs, list) or len(msgs) < 3:
        return ["needs system, user and assistant messages"]
    if msgs[0].get("role") != "system":
        errs.append("first message must be system")
    if msgs[-1].get("role") != "assistant":
        errs.append("last message must be the assistant (the training target)")
    for m in msgs:
        for call in m.get("tool_calls") or []:
            fn = call.get("function", {})
            name = fn.get("name")
            if name not in SCHEMAS:
                errs.append(f"unknown tool '{name}'")
                continue
            args = fn.get("arguments")
            if isinstance(args, str):
                args = json.loads(args)
            errs += [f"{name}: {e}" for e in check_args(name, args)]
        text = m.get("content") or ""
        if m.get("role") == "system":
            continue
        for kind, rx in PII.items():
            if rx.search(text):
                errs.append(f"possible personal data ({kind}) in {m['role']} message")
    return errs


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("data", type=Path)
    ap.add_argument("--render", metavar="MODEL", help="Hugging Face / MLX model id to load the tokenizer from")
    a = ap.parse_args()

    tokenizer = None
    if a.render:
        from mlx_lm.utils import load_tokenizer  # type: ignore
        from huggingface_hub import snapshot_download  # type: ignore

        path = Path(snapshot_download(a.render, allow_patterns=["*.json", "*.jinja", "*.txt", "*.model"]))
        tokenizer = load_tokenizer(path)

    failed = False
    for f in sorted(a.data.glob("*.jsonl")):
        lengths = []
        for i, line in enumerate(f.read_text("utf-8").splitlines(), 1):
            row = json.loads(line)
            for e in check_row(row):
                failed = True
                print(f"{f.name}:{i}: {e}")
            if tokenizer is not None:
                ids = tokenizer.apply_chat_template(row["messages"], tools=row.get("tools"), tokenize=True)
                lengths.append(len(ids))
        msg = f"{f.name}: {i} rows checked"
        if lengths:
            lengths.sort()
            msg += f", tokens median {lengths[len(lengths) // 2]}, max {lengths[-1]}"
        print(msg)
    if tokenizer is not None:
        sample = json.loads(next(iter((a.data / "train.jsonl").open("r", encoding="utf-8"))))
        print("\n--- rendered example (tail) ---")
        print(tokenizer.apply_chat_template(sample["messages"], tools=sample["tools"], tokenize=False)[-1200:])
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
