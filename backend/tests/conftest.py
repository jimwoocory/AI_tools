import json

import pytest
from fastapi.testclient import TestClient

from app.config import Config
from app.main import create_app
from app.models import uid


@pytest.fixture
def config(tmp_path):
    return Config(
        data=tmp_path / "private",
        web=tmp_path / "dist",
        password="",
        secret="",
        allowed_hosts=("127.0.0.1", "localhost"),
        providers=("https://test.invalid/v1", "https://other.invalid/v1", "http://127.0.0.1:11434/v1"),
    )


def connect(config):
    return TestClient(create_app(config), base_url="http://127.0.0.1", headers={"X-Yunyu": "1"})


@pytest.fixture
def client(config):
    with connect(config) as c:
        yield c


def run(client, **payload):
    response = client.post("/api/runs", json={"id": uid(), **payload})
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    frames = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
    assert frames[0]["type"] == "start"
    assert frames[-1]["type"] == "done"
    result = frames[-1]["run"]
    assert result["id"] == frames[0]["run"]["id"]
    assert result["output"] == "".join(f["text"] for f in frames[1:-1])
    return result
