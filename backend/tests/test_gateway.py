import io
import json
import zipfile
from dataclasses import replace

import httpx
import pytest
import respx
from conftest import connect, run

from app.models import Model, uid

BASE = "https://test.invalid/v1"
TOKEN = "fixture-not-a-secret"
MODEL = {
    "api_base": BASE,
    "model": "unit",
    "name": "测试模型",
    "api_key": TOKEN,
    "price_input": 1.5,
    "price_output": 2,
}


def sse(text):
    frames = [
        {"choices": [{"delta": {"role": "assistant"}}]},
        {"choices": [{"delta": {"content": text[:2]}}]},
        {"choices": [{"delta": {"content": text[2:]}, "finish_reason": "stop"}]},
        {"choices": [], "usage": {"prompt_tokens": 100, "completion_tokens": 200}},
    ]
    return httpx.Response(
        200,
        headers={"content-type": "text/event-stream"},
        text=": event\n\n"
        + "".join("data: " + json.dumps(f, ensure_ascii=False) + "\n\n" for f in frames)
        + "data: [DONE]\n\n",
    )


def add(client):
    response = client.post("/api/models", json=MODEL)
    assert response.status_code == 200, response.text
    assert TOKEN not in response.text and response.json()["has_key"]
    return response.json()["id"]


def test_key_is_private(client):
    mid = add(client)
    with client.app.state.factory() as db:
        assert TOKEN.encode() not in db.get(Model, mid).key_ciphertext
    assert TOKEN not in client.get("/api/workspace").text
    with zipfile.ZipFile(io.BytesIO(client.get("/api/export").content)) as z:
        assert TOKEN.encode() not in z.read("models.jsonl")
        assert b"key_ciphertext" not in z.read("models.jsonl")
    assert client.patch("/api/settings", json={"default_model": mid}).is_success
    no_token = {**MODEL, "api_key": ""}
    assert client.put("/api/models/" + mid, json=no_token).is_success
    assert (
        client.put(
            "/api/models/" + mid, json={**no_token, "api_base": "https://other.invalid/v1"}
        ).status_code
        == 422
    )
    assert client.delete("/api/models/" + mid).is_success
    assert client.get("/api/workspace").json()["profile"]["default_model"] == "demo"


@respx.mock
def test_add_second_model_keeps_credentials_private_and_independent(client):
    first = add(client)
    data = {"copy_from": first, "name": "第二个", "model": "second", "api_base": BASE}
    created = client.post("/api/models", json={**data, "make_default": True})
    assert created.is_success and TOKEN not in created.text
    second = created.json()["id"]
    assert second != first and created.json()["has_key"]
    assert created.json()["price_input"] is None
    assert client.get("/api/workspace").json()["profile"]["default_model"] == second
    with client.app.state.factory() as db:
        assert db.get(Model, first).key_ciphertext != db.get(Model, second).key_ciphertext
    assert client.put("/api/models/" + first, json={**MODEL, "api_key": "new-fixture"}).is_success
    assert client.delete("/api/models/" + first).is_success
    route = respx.post(BASE + "/chat/completions").mock(return_value=sse("独立可用"))
    assert run(client, text="测试", model_id=second)["output"] == "独立可用"
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer " + TOKEN
    assert json.loads(request.content)["model"] == "second"
    assert client.post("/api/models", json={**data, "name": "已失效"}).status_code == 404


def test_copy_never_moves_key_to_another_provider_or_overwrites_existing_model(client):
    first = add(client)
    data = {"copy_from": first, "name": "第二个", "model": "s", "api_base": BASE, "make_default": True}
    for override in [{"api_base": "https://other.invalid/v1"}, {"api_key": "override"}]:
        response = client.post("/api/models", json={**data, **override})
        assert response.status_code == 422 and TOKEN not in response.text
    assert client.put("/api/models/" + first, json=data).status_code == 422
    workspace = client.get("/api/workspace").json()
    assert len(workspace["models"]) == 2 and workspace["profile"]["default_model"] == "demo"


@pytest.mark.parametrize(
    "base",
    ["https://unknown.invalid/v1", "https://test.invalid/v1?different=1", "http://test.invalid/v1"],
)
def test_provider_policy(client, base):
    r = client.post("/api/models", json={**MODEL, "api_base": base})
    assert r.status_code == 422 and TOKEN not in r.text
    assert client.post("/api/models/probe", json={**MODEL, "api_base": base}).status_code == 422


@respx.mock
def test_discovery_and_probe(client):
    get = respx.get(BASE + "/models").respond(json={"data": [{"id": "z"}, {"id": "a"}, {"id": "z"}]})
    probe = respx.post(BASE + "/chat/completions").respond(
        json={"choices": [{"message": {"content": "OK"}}]}
    )
    assert client.post(
        "/api/models/probe", json={**MODEL, "action": "discover", "model": ""}
    ).json() == {"models": ["a", "z"]}
    mid = add(client)
    assert client.post("/api/models/probe", json={**MODEL, "api_key": "", "existing_id": mid}).is_success
    assert get.called and probe.called
    request = probe.calls.last.request
    assert request.headers.get("Authorization") == "Bearer " + TOKEN
    assert json.loads(request.content)["stream"] is False


@respx.mock
def test_stream_context_replacements_and_usage(client):
    route = respx.post(BASE + "/chat/completions").mock(
        side_effect=[sse("初始回答"), sse("新回答"), sse("第三条")]
    )
    mid = add(client)
    assert client.patch(
        "/api/settings", json={"system_prompt": "简洁作答", "max_tokens": 4096, "temperature": 0.4}
    ).is_success
    first = run(client, model_id=mid, text="第一个问题")
    assert first["output"] == "初始回答"
    cid = first["conversation_id"]
    second = run(client, model_id=mid, text=first["text"], conversation_id=cid, replaces_id=first["id"])
    assert second["output"] == "新回答"
    assert len(json.loads(route.calls.last.request.content)["messages"]) == 2
    row = run(client, model_id=mid, text="追问", conversation_id=cid)
    assert row["status"] == "success"
    body = json.loads(route.calls.last.request.content)
    assert body["messages"][0]["content"].startswith("简洁作答")
    assert body["messages"][1:] == [
        {"role": "user", "content": "第一个问题"},
        {"role": "assistant", "content": "新回答"},
        {"role": "user", "content": "追问"},
    ]
    assert (
        body["temperature"] == 0.4
        and body["max_tokens"] == 4096
        and body["stream_options"]["include_usage"]
    )
    assert body["model"] == "unit"
    totals = client.get("/api/usage").json()["total"]
    assert totals["input"] == 300 and totals["output"] == 600
    assert totals["cost"] == pytest.approx(0.00165)
    assert totals["external"] == totals["success"] == 3


@respx.mock
def test_attachment_context_removal_and_tool_isolation(client):
    route = respx.post(BASE + "/chat/completions").mock(
        side_effect=[sse("收到"), sse("追问回答"), sse("新的文本")]
    )
    doc = client.post("/api/documents", files={"file": ("sample.txt", "个人记录")}).json()
    mid = add(client)
    row = run(client, text="请阅读", file_ids=[doc["id"]], model_id=mid)
    assert "个人记录" in json.loads(route.calls.last.request.content)["messages"][-1]["content"]
    assert client.delete("/api/documents/" + doc["id"]).is_success
    run(client, text="除此以外呢", conversation_id=row["conversation_id"], model_id=mid)
    messages = json.loads(route.calls.last.request.content)["messages"]
    assert "已删除" in messages[1]["content"] and "个人记录" not in messages[1]["content"]
    run(client, text="润色一下", model_id=mid, tool_id="polish", params={"风格": "正式专业"})
    messages = json.loads(route.calls.last.request.content)["messages"]
    assert len(messages) == 2 and "正式专业" in messages[1]["content"]


@respx.mock
def test_failure_safety_and_limit_not_bypassed_by_deletion(client):
    route = respx.post(BASE + "/chat/completions").respond(429, text="sensitive: " + TOKEN)
    mid = add(client)
    assert client.patch("/api/settings", json={"daily_limit": 1}).is_success
    item = run(client, model_id=mid, text="test")
    assert item["status"] == "error" and "429" in item["error"] and TOKEN not in item["error"]
    assert client.delete("/api/conversations/" + item["conversation_id"]).is_success
    assert (
        client.post("/api/runs", json={"id": uid(), "text": "another", "model_id": mid}).status_code
        == 429
    )
    assert route.call_count == 1
    assert run(client, tool_id="count", text="离线工具")["status"] == "success"


@respx.mock
@pytest.mark.parametrize(
    "payload,output",
    [
        ("data: broken\n\n", ""),
        ("data: [DONE]\n\n", ""),
        ('data: {"choices":[{"delta":{"content":"部分"}}]}\n\n', "部分"),
        ('data: {"choices":[{"finish_reason":"length","delta":{"content":"受限"}}]}\n\n', "受限"),
    ],
)
def test_partial_failures_are_preserved(client, payload, output):
    respx.post(BASE + "/chat/completions").respond(text=payload)
    item = run(client, model_id=add(client), text="test")
    assert item["status"] == "error" and item["output"] == output
    assert client.get("/api/usage").json()["total"]["unmetered"] == 1


def test_missing_workspace_key_fails_closed(config):
    with connect(config) as client:
        mid = add(client)
    with connect(replace(config, secret="")) as client:
        assert client.get("/api/workspace").json()["models"][-1]["id"] == mid
    (config.data / "workspace.key").rename(config.data / "old.key")
    with connect(config) as client:
        r = client.post("/api/runs", json={"id": uid(), "text": "test", "model_id": mid})
        assert r.status_code == 409 and TOKEN not in r.text


@respx.mock
def test_retry_chain_skips_failed_versions_without_repeating_old_answers(client):
    route = respx.post(BASE + "/chat/completions").mock(
        side_effect=[sse("初次"), httpx.Response(429), sse("成功重试"), sse("下一个答案")]
    )
    mid = add(client)
    first = run(client, model_id=mid, text="问题")
    cid = first["conversation_id"]
    retry = {"model_id": mid, "text": "问题", "conversation_id": cid}
    failed = run(client, **retry, replaces_id=first["id"])
    assert failed["status"] == "error"
    run(client, **retry, replaces_id=failed["id"])
    assert len(json.loads(route.calls.last.request.content)["messages"]) == 2
    run(client, text="下一条", model_id=mid, conversation_id=cid)
    messages = json.loads(route.calls.last.request.content)["messages"]
    assert [m["content"] for m in messages[1:]] == ["问题", "成功重试", "下一条"]


@pytest.mark.parametrize(
    "base",
    [
        "https://me:secret@example.org",
        "https://ex.test/?key=secret",
        "https://ex.test:bad",
        "http://example.org",
        "https://[bad",
    ],
)
def test_invalid_provider_environment_is_not_published(config, base):
    with (
        pytest.raises(RuntimeError, match="YUNYU_PROVIDERS") as problem,
        connect(replace(config, providers=(base,))),
    ):
        pass
    assert "secret" not in str(problem.value)


@respx.mock
def test_reasoning_uses_output_budget_without_temperature(client):
    model = client.post(
        "/api/models", json={**MODEL, "protocol": "openai_reasoning", "send_usage": False}
    ).json()
    endpoint = respx.post(BASE + "/chat/completions").mock(
        side_effect=[
            httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]}),
            sse("回复"),
        ]
    )
    payload = {**MODEL, "protocol": "openai_reasoning", "existing_id": model["id"], "api_key": ""}
    assert client.post("/api/models/probe", json=payload).is_success
    assert json.loads(endpoint.calls.last.request.content)["max_completion_tokens"] == 8
    row = run(client, text="测试", model_id=model["id"])
    assert row["output"] == "回复"
    body = json.loads(endpoint.calls.last.request.content)
    assert body["max_completion_tokens"] == 2048
    assert {"stream_options", "temperature", "max_tokens"}.isdisjoint(body)


def anthropic_stream(reason="end_turn"):
    packets = [
        {"type": "message_start", "message": {"usage": {"input_tokens": 42, "output_tokens": 1}}},
        {"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "ignored"}},
        {"type": "content_block_start", "content_block": {"type": "text", "text": "第一句"}},
        {"type": "ping"},
        {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "第二句"}},
        {"type": "message_delta", "delta": {"stop_reason": reason}, "usage": {"output_tokens": 16}},
        {"type": "message_stop"},
    ]
    return httpx.Response(
        200, text="".join("event: " + p["type"] + "\ndata: " + json.dumps(p) + "\n\n" for p in packets)
    )


@respx.mock
@pytest.mark.parametrize("reason", ["end_turn", "max_tokens"])
def test_native_messages_probe_generation_and_accounting(client, reason):
    row = client.post("/api/models", json={**MODEL, "protocol": "anthropic"}).json()
    assert row["protocol"] == "anthropic"
    endpoint = respx.post(BASE + "/messages").mock(
        side_effect=[
            httpx.Response(200, json={"content": [{"type": "text", "text": "OK"}]}),
            anthropic_stream(reason),
        ]
    )
    payload = {**MODEL, "existing_id": row["id"], "protocol": "anthropic", "api_key": ""}
    assert client.post("/api/models/probe", json=payload).is_success
    generation = run(client, text="阅读测试", model_id=row["id"])
    assert generation["output"] == "第一句第二句"
    assert generation["status"] == ("success" if reason == "end_turn" else "error")
    for req, _ in endpoint.calls:
        assert req.headers["x-api-key"] == TOKEN
        assert "Authorization" not in req.headers and req.headers["anthropic-version"] == "2023-06-01"
    body = json.loads(endpoint.calls.last.request.content)
    assert body["system"] and body["messages"] == [{"role": "user", "content": "阅读测试"}]
    assert "stream_options" not in body and "temperature" not in body
    total = client.get("/api/usage").json()["total"]
    assert total["input"] == 42 and total["output"] == 16


@respx.mock
def test_model_target_changes_require_explicit_resubmission(client):
    mid = add(client)
    endpoint = respx.post(BASE + "/chat/completions").mock(return_value=sse("完成"))
    original = {"api_base": BASE, "model": MODEL["model"], "protocol": "openai"}
    assert client.put("/api/models/" + mid, json={**MODEL, "model": "updated"}).is_success
    payload = {
        "id": uid(),
        "model_id": mid,
        "text": "只发给指定接收方",
        "expected_models": {mid: original},
    }
    r = client.post("/api/runs", json=payload)
    assert r.status_code == 409 and "接收方" in r.text
    assert not endpoint.called
    assert client.get("/api/usage").json()["total"]["external"] == 0
    payload["expected_models"][mid]["model"] = "updated"
    assert client.post("/api/runs", json=payload).is_success and endpoint.called
