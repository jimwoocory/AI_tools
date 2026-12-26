import json

import httpx
import pytest
import respx
from test_gateway import BASE, MODEL, add, sse

from app.models import uid


@pytest.fixture
def pair(client):
    left = add(client)
    right = client.post("/api/models", json={**MODEL, "model": "other", "name": "二号模型"}).json()["id"]
    return {"id": uid(), "model_ids": [left, right], "text": "同一个问题"}


@respx.mock
def test_pairing_saved_independently_and_streamed_by_id(client, pair):
    def answer(request):
        payload = json.loads(request.content)
        assert payload["messages"][-1]["content"] == pair["text"]
        return sse("答复" + payload["model"])

    route = respx.post(BASE + "/chat/completions").mock(side_effect=answer)
    result = client.post("/api/comparisons", json=pair)
    assert result.status_code == 200 and route.call_count == 2
    events = [json.loads(line[5:]) for line in result.text.splitlines() if line.startswith("data:")]
    left, right = [e["run"] for e in events if e["type"] == "start"]
    assert left["id"] == pair["id"] == right["peer_id"]
    assert right["id"] == left["peer_id"]
    assert left["conversation_id"] != right["conversation_id"]
    assert len([e for e in events if e["type"] == "done"]) == 2
    for row, expected in [(left, "答复unit"), (right, "答复other")]:
        stream = [
            e for e in events if e.get("id") == row["id"] or e.get("run", {}).get("id") == row["id"]
        ]
        assert stream[0]["type"] == "start" and stream[-1]["type"] == "done"
        assert "".join(e["text"] for e in stream[1:-1]) == expected == stream[-1]["run"]["output"]
        assert client.get("/api/runs/" + row["id"]).json()["usage"]["tool_name"] == "模型对比"
    assert client.post("/api/comparisons", json=pair).status_code == 409
    assert client.delete("/api/conversations/" + left["conversation_id"]).is_success
    assert client.get("/api/runs/" + right["id"]).json()["peer_id"] is None
    assert client.get("/api/usage").json()["total"]["external"] == 2


@respx.mock
def test_pair_limit_is_atomic_and_duplicates_rejected(client, pair):
    route = respx.post(BASE + "/chat/completions").respond(200)
    same = pair["model_ids"][0]
    for second in (same, "demo", "local", "unknown"):
        invalid = {**pair, "model_ids": [same, second]}
        assert client.post("/api/comparisons", json=invalid).status_code in (404, 422)
    client.patch("/api/settings", json={"daily_limit": 1})
    assert client.post("/api/comparisons", json=pair).status_code == 429
    assert not route.called
    assert client.get("/api/usage").json()["total"]["count"] == 0
    assert not client.get("/api/workspace").json()["conversations"]


@respx.mock
def test_failure_on_one_side_does_not_discard_other_answer(client, pair):
    respx.post(BASE + "/chat/completions").mock(side_effect=[sse("正常"), httpx.Response(429)])
    assert client.post("/api/comparisons", json=pair).is_success
    results = client.get("/api/runs").json()["items"]
    assert {r["status"] for r in results} == {"success", "error"}
