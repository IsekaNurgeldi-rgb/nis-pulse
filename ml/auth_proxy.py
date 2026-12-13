"""
Tiny auth gate in front of mlx_lm.server, so the public tunnel URL is useless
without the secret. Standard library only.

    python auth_proxy.py --listen 8787 --upstream 8080 --key-file .ai-key

Forwards only GET /v1/models and POST /v1/chat/completions, streams the answer back,
and never logs request bodies (they can contain a student's messages).
"""

from __future__ import annotations

import argparse
import hmac
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ALLOWED = {("GET", "/v1/models"), ("POST", "/v1/chat/completions")}
MAX_BODY = 2_000_000


def make_handler(key: str, upstream: int):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _deny(self, code: int, msg: str) -> None:
            body = msg.encode()
            self.send_response(code)
            self.send_header("content-type", "text/plain")
            self.send_header("content-length", str(len(body)))
            # The request body may be unread: close instead of parsing it as the next request.
            self.send_header("connection", "close")
            self.close_connection = True
            self.end_headers()
            self.wfile.write(body)

        def _forward(self, method: str) -> None:
            if (method, self.path) not in ALLOWED:
                return self._deny(404, "not found")
            given = self.headers.get("authorization", "")
            if not hmac.compare_digest(given.encode(), f"Bearer {key}".encode()):
                return self._deny(401, "unauthorized")
            length = int(self.headers.get("content-length") or 0)
            if length > MAX_BODY:
                return self._deny(413, "too large")
            body = self.rfile.read(length) if length else None
            conn = http.client.HTTPConnection("127.0.0.1", upstream, timeout=300)
            try:
                conn.request(method, self.path, body=body, headers={"content-type": "application/json"})
                res = conn.getresponse()
            except OSError:
                return self._deny(502, "model server is not running")
            self.send_response(res.status)
            self.send_header("content-type", res.getheader("content-type", "application/json"))
            self.send_header("transfer-encoding", "chunked")
            self.end_headers()
            while chunk := res.read1(8192):
                self.wfile.write(f"{len(chunk):x}\r\n".encode() + chunk + b"\r\n")
                self.wfile.flush()
            self.wfile.write(b"0\r\n\r\n")
            conn.close()

        def do_GET(self):  # noqa: N802
            self._forward("GET")

        def do_POST(self):  # noqa: N802
            self._forward("POST")

        def log_message(self, fmt, *args):  # only method, path and status
            print(f"{self.command} {self.path} -> {args[1] if len(args) > 1 else ''}", flush=True)

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--listen", type=int, default=8787)
    ap.add_argument("--upstream", type=int, default=8080)
    ap.add_argument("--key-file", type=Path, default=Path(__file__).resolve().parent / ".ai-key")
    a = ap.parse_args()
    key = a.key_file.read_text().strip()
    if len(key) < 24:
        raise SystemExit("key file must hold a secret of 24+ characters")
    ThreadingHTTPServer(("127.0.0.1", a.listen), make_handler(key, a.upstream)).serve_forever()


if __name__ == "__main__":
    main()
