import json

import pytest
import respx
from conftest import run
from test_gateway import BASE, add, sse

from app.models import uid
from app.retrieval import passages


def doc(client, filename, text):
    return client.post("/api/documents", files={"file": (filename, text)}).json()["id"]


def query(client, ids, question):
    return client.post("/api/documents/retrieve", json={"file_ids": ids, "question": question}).json()[
        "items"
    ]


@respx.mock
def test_user_previews_then_sends_one_excerpt_only(client):
    endpoint = respx.post(BASE + "/chat/completions").mock(return_value=sse("周三 [1]"))
    mid = add(client)
    a = doc(
        client,
        "计划.md",
        ("🛶不应发送的句子。\n" * 10000) + "林晨负责在周三前提交第一份设计稿，请准备排期评审。",
    )
    b = doc(client, "补充.md", "林晨负责确认另一份不应发送的资料，周五归档。")
    question = "林晨何时提交设计稿？"
    hits = query(client, [a, b], question)
    assert hits[0]["file_id"] == a and len(hits) == 2
    assert not endpoint.called
    assert client.get("/api/usage").json()["total"]["count"] == 0
    text = client.get("/api/documents/" + a).json()["text"]
    assert len(text) > 90000 and text[hits[0]["start"] : hits[0]["end"]] == hits[0]["text"]
    selected = {k: hits[0][k] for k in ("file_id", "start", "end")}
    payload = {"tool_id": "qa", "params": {"问题": question}, "model_id": mid, "file_ids": [a]}
    assert client.post("/api/runs", json={**payload, "id": uid()}).status_code == 422
    answer = run(client, **payload, excerpts=[selected])
    prompt = json.loads(endpoint.calls.last.request.content)["messages"][-1]["content"]
    assert "[1] 计划.md" in prompt and "第一份设计稿" in prompt
    assert "不应发送" not in prompt and "补充.md" not in prompt
    assert answer["attachments"][0]["excerpts"][0]["index"] == 1
    assert answer["output"] == "周三 [1]"
    assert client.delete("/api/documents/" + a).is_success
    assert "第一份设计稿" not in client.get("/api/runs/" + answer["id"]).text


def test_multiple_results_and_empty_search(client):
    a = doc(client, "计划.txt", "第一张图展示🍵 茶园布局。\n计划在周五发布产品。\n例行讨论。")
    b = doc(client, "评审.txt", "周五优化第二张图。")
    assert not query(client, [a, b], "航空公司")
    found = query(client, [a, b], "周五计划")
    assert len(found) == 2 and found[0]["file_id"] == a
    quotes = [{k: x[k] for k in ("file_id", "start", "end")} for x in found]
    item = run(client, tool_id="qa", params={"问题": "周五计划"}, file_ids=[a, b], excerpts=quotes)
    assert "[1]" in item["output"] and "[2]" in item["output"]
    assert "茶园" not in item["output"]


@pytest.mark.parametrize("start,end", [(0, 0), (5, 4), (-1, 1), (0, 500), (9, 99999)])
def test_bad_excerpts_never_trigger_full_text_fallback(client, start, end):
    fid = doc(client, "敏感.txt", "禁止回退到全文。" * 100)
    payload = {
        "id": uid(),
        "tool_id": "qa",
        "params": {"问题": "全文"},
        "file_ids": [fid],
        "excerpts": [{"file_id": fid, "start": start, "end": end}],
    }
    assert client.post("/api/runs", json=payload).status_code == 422
    assert client.get("/api/usage").json()["total"]["count"] == 0


def test_overlap_handles_keyword_crossing_boundary():
    parts = list(passages("甲" * 478 + "一词跨段" + "乙" * 800))
    assert any("一词跨段" in word for _, _, word in parts)
    assert all(0 < end - start <= 480 for start, end, _ in parts)


def test_repeated_checklist_lines_are_shown_only_once(client):
    text = "- 林晨完成移动端设计稿。\n- [ ] 林晨完成移动端设计稿。"
    fid = doc(client, "重复的任务.md", text)
    hits = query(client, [fid], "林晨的任务")
    assert len(hits) == 1 and hits[0]["text"] == "- 林晨完成移动端设计稿。"
