"""
Measures how well a served model follows the agent contract on the held-out test set.

    python eval_agent.py --base-url http://127.0.0.1:8080/v1 --label base
    python eval_agent.py --base-url http://127.0.0.1:8080/v1 --label tuned

Works with any OpenAI-compatible server (mlx_lm.server, vLLM, llama.cpp, soup serve).
Per example it checks: right tool (or correctly no tool), arguments match, and for
examples that end with a text answer after a tool result, that every number in the
expected answer appears in the model's answer (no invented or changed numbers).
Writes results/<label>.json. Standard library only.
"""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def post(base_url: str, model: str, messages: list, tools: list, timeout: float) -> dict:
    body = {
        "model": model,
        "messages": messages,
        "tools": tools,
        "temperature": 0,
        "max_tokens": 300,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=json.dumps(body, ensure_ascii=False).encode(),
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def to_wire(messages: list) -> list:
    """Dataset rows keep tool-call arguments as objects; the API wants JSON strings."""
    out = []
    for m in messages:
        m = dict(m)
        if m.get("tool_calls"):
            m["tool_calls"] = [
                {**c, "function": {**c["function"], "arguments": json.dumps(c["function"]["arguments"], ensure_ascii=False)}}
                for c in m["tool_calls"]
            ]
        out.append(m)
    return out


def norm(v):
    if isinstance(v, str):
        return re.sub(r"\s+", " ", v.strip().lower().replace("ё", "е"))
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def numbers(text: str) -> set[str]:
    return {n.replace(",", ".") for n in re.findall(r"\d+(?:[.,]\d+)?", text)}


def score(expected: dict, got: dict) -> dict:
    exp_calls = expected.get("tool_calls") or []
    got_calls = got.get("tool_calls") or []
    if exp_calls:
        e = exp_calls[0]["function"]
        if not got_calls:
            return {"tool": False, "args": False}
        g = got_calls[0]["function"]
        try:
            gargs = json.loads(g.get("arguments") or "{}")
        except json.JSONDecodeError:
            return {"tool": g.get("name") == e["name"], "args": False}
        same = {k: norm(v) for k, v in e["arguments"].items()} == {k: norm(v) for k, v in gargs.items()}
        return {"tool": g.get("name") == e["name"], "args": g.get("name") == e["name"] and same}
    # Expected a text answer: no tool call, and keep every number from the reference.
    text = got.get("content") or ""
    ok_no_tool = not got_calls
    nums_ok = numbers(expected["content"]) <= numbers(text)
    return {"tool": ok_no_tool, "args": ok_no_tool and nums_ok}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8080/v1")
    ap.add_argument("--model", default="default_model")
    ap.add_argument("--data", type=Path, default=ROOT / "data" / "test.jsonl")
    ap.add_argument("--label", default="run")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--timeout", type=float, default=120)
    a = ap.parse_args()

    rows = [json.loads(l) for l in a.data.read_text("utf-8").splitlines()]
    if a.limit:
        rows = rows[: a.limit]
    by_intent: dict[str, list[dict]] = defaultdict(list)
    failures, started = [], time.time()
    for i, row in enumerate(rows, 1):
        *prompt, expected = row["messages"]
        try:
            msg = post(a.base_url, a.model, to_wire(prompt), row["tools"], a.timeout)["choices"][0]["message"]
        except Exception as err:  # noqa: BLE001 - report and keep going
            msg = {"content": f"<error: {err}>"}
        s = score(expected, msg)
        meta = row.get("meta", {})
        s["lang"] = meta.get("lang", "?")
        by_intent[meta.get("intent", "?")].append(s)
        if not s["args"]:
            failures.append({"user": prompt[-1].get("content") if prompt[-1]["role"] == "user" else prompt[1]["content"], "expected": expected, "got": msg})
        print(f"\r{i}/{len(rows)}", end="", flush=True)
    print()

    def pct(items, key):
        return round(100 * sum(x[key] for x in items) / max(1, len(items)), 1)

    all_items = [x for v in by_intent.values() for x in v]
    summary = {
        "label": a.label,
        "examples": len(all_items),
        "tool_accuracy": pct(all_items, "tool"),
        "exact_accuracy": pct(all_items, "args"),
        "by_lang": {l: pct([x for x in all_items if x["lang"] == l], "args") for l in ("ru", "kk", "en")},
        "by_intent": {k: {"n": len(v), "exact": pct(v, "args")} for k, v in sorted(by_intent.items())},
        "seconds": round(time.time() - started),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    out = ROOT / "results"
    out.mkdir(exist_ok=True)
    (out / f"{a.label}.json").write_text(json.dumps({**summary, "failures": failures[:50]}, ensure_ascii=False, indent=2), "utf-8")
    print(f"Saved results/{a.label}.json")


if __name__ == "__main__":
    main()
