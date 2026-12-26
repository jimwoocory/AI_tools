"""Ephemeral isolated workspace and an OpenAI-compatible loopback fixture for Playwright."""

import json
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import uvicorn

from app.config import Config
from app.main import create_app


class Provider(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def respond(self, data):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        if self.path != "/v1/models":
            return self.send_error(404)
        self.respond({"data": [{"id": "fixture-v1"}]})

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            return self.send_error(404)
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if body["model"] not in ("fixture-v1", "fixture-v2"):
            return self.send_error(404)
        if not body["stream"]:
            return self.respond({"choices": [{"message": {"content": "OK"}}]})
        text = body["messages"][-1]["content"]
        if "HTTP429" in text:
            return self.send_error(429)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        try:
            self.frame({"choices": [{"delta": {"content": "**已收到**\n\n"}}]})
            if "slow" in text and body["model"] == "fixture-v1":
                time.sleep(2)
            self.frame(
                {
                    "choices": [
                        {
                            "delta": {
                                "content": f"消息数 {len(body['messages'])}：{text} · {body['model']}"
                            }
                        }
                    ]
                }
            )
            self.frame({"choices": [], "usage": {"prompt_tokens": 51, "completion_tokens": 17}})
            self.wfile.write(b"data: [DONE]\n\n")
        except (BrokenPipeError, ConnectionResetError):
            return

    def frame(self, obj):
        self.wfile.write(("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode())
        self.wfile.flush()


if __name__ == "__main__":
    with (
        tempfile.TemporaryDirectory() as folder,
        ThreadingHTTPServer(("127.0.0.1", 0), Provider) as server,
    ):
        threading.Thread(target=server.serve_forever, daemon=True).start()
        config = Config(
            data=Path(folder),
            secret="",
            password="private-fixture" if "--auth" in sys.argv else "",
            allowed_hosts=("localhost", "127.0.0.1"),
            providers=(f"http://127.0.0.1:{server.server_port}/v1",),
        )
        try:
            uvicorn.run(create_app(config), host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
        finally:
            server.shutdown()
