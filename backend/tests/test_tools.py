import pytest
from conftest import run

from app import catalog, local
from app.models import uid


def test_no_fake_activity(client):
    workspace = client.get("/api/workspace").json()
    assert workspace["profile"]["default_model"] == "demo"
    assert len(workspace["tools"]) >= 14
    assert workspace["recent"] == workspace["documents"] == workspace["conversations"] == []
    assert client.get("/api/usage").json()["total"]["count"] == 0


@pytest.mark.parametrize("spec", catalog.TOOLS, ids=lambda t: t["id"])
def test_examples(spec):
    params = {p["name"]: (p["options"] or ["负责人"])[0] for p in spec["fields"]}
    catalog.validate_fields(spec, params)
    if spec["mode"] == "local":
        assert local.run_native(spec["id"], spec["example"], params)
    else:
        assert set(catalog.variables(spec["template"])) == {"内容", *params}
        rendered = catalog.render(spec["template"], {"内容": spec["example"], **params})
        assert spec["example"] in rendered
        assert local.preview(spec["id"], spec["example"], params)


def test_meeting_deadline():
    result = local.preview("meeting", "小叶负责评审。小余周五前提交文档。日期尚未确定。", {})
    assert "- [ ] 小余周五前提交文档。" in result
    assert "- [ ] 小叶负责评审。" in result


@pytest.mark.parametrize("text", ['{"missing":}', "[NaN]", "1e9999", r'"\ud800"'])
def test_invalid_json_does_not_create_run(client, text):
    r = client.post(
        "/api/runs", json={"id": uid(), "tool_id": "json", "text": text, "params": {"格式": "压缩"}}
    )
    assert r.status_code == 422
    assert client.get("/api/runs").json()["total"] == 0


def test_native_and_search(client):
    row = run(client, text=' { "words" : "100%_abc你好" } ', tool_id="json", params={"格式": "压缩"})
    assert row["output"] == '{"words":"100%_abc你好"}'
    assert row["model_id"] == "local"
    assert client.get("/api/runs", params={"q": "100%_abc"}).json()["total"] == 1
    assert client.get("/api/runs", params={"q": "__zzz"}).json()["total"] == 0
    assert client.patch("/api/runs/" + row["id"], json={"favorite": True}).is_success
    assert client.get("/api/runs?scope=favorite").json()["items"][0]["id"] == row["id"]
    assert client.post("/api/runs", json={"id": row["id"], "text": "same"}).status_code == 409
    again = run(client, source_id=row["id"], text=row["output"], tool_id="count")
    assert again["source_id"] == row["id"]
    assert "汉字 | 2" in again["output"]
    assert client.delete("/api/runs/" + row["id"]).is_success
    assert client.get("/api/usage").json()["total"]["count"] == 2
    assert client.get("/api/runs").json()["total"] == 1


def test_custom_template_versions_and_literal_variables(client):
    payload = {
        "name": "投递",
        "description": "翻译",
        "template": "请用{{ 语气 }}改写{{内容}}，仍然保持{{语气}}。",
    }
    t = client.post("/api/tools", json=payload).json()
    assert t["fields"] == [{"name": "语气", "options": []}]
    assert client.patch("/api/settings", json={"favorite_tools": [t["id"], t["id"]]}).json()[
        "favorite_tools"
    ] == [t["id"]]
    row = run(client, tool_id=t["id"], text="正文含{{语气}}。", params={"语气": "委婉"})
    assert "请用委婉改写正文含{{语气}}。" in row["output"]
    assert row["tool_version"] == 1
    assert client.put("/api/tools/" + t["id"], json=payload).json()["version"] == 2
    assert client.delete("/api/tools/" + t["id"]).is_success
    assert not client.get("/api/workspace").json()["profile"]["favorite_tools"]
    assert client.get("/api/runs/" + row["id"]).json()["output"] == row["output"]


@pytest.mark.parametrize(
    "template",
    [
        "文本",
        "{{内容}} {{ }}",
        "{{内容}}{{姓名",
        "{{内容}}" + "".join("{{" + str(i) + "}}" for i in range(9)),
    ],
)
def test_invalid_custom_templates(client, template):
    response = client.post(
        "/api/tools", json={"name": "测试", "description": "测试", "template": template}
    )
    assert response.status_code == 422


def test_tool_validation(client):
    for body in [
        {"tool_id": "translate", "text": "test"},
        {"tool_id": "polish", "text": "test", "params": {"风格": "?!"}},
        {"tool_id": "count", "conversation_id": "abc", "text": "hi"},
        {"params": {"bad": "bad"}, "text": "hi"},
        {"text": " "},
    ]:
        r = client.post("/api/runs", json={"id": uid(), **body})
        assert r.status_code == 422
    assert client.get("/api/workspace").json()["recent"] == []


def test_prompt_crud(client):
    body = {"title": "周报", "category": "工作", "body": "整理{{内容}}"}
    row = client.post("/api/prompts", json=body).json()
    assert client.put("/api/prompts/" + row["id"], json={**body, "favorite": True}).json()["favorite"]
    assert client.get("/api/workspace").json()["prompts"][0]["favorite"]
    assert client.delete("/api/prompts/" + row["id"]).is_success
    assert not client.get("/api/workspace").json()["prompts"]


def test_conversation_management(client):
    row = run(client, text="测试一下")
    url = "/api/conversations/" + row["conversation_id"]
    assert client.patch(url, json={"pinned": True, "title": "新对话"}).json()["pinned"]
    assert client.get("/api/runs", params={"q": "新对话"}).json()["total"] == 1
    assert client.get(url).json()["runs"] == [row]
    assert client.delete("/api/runs/" + row["id"]).status_code == 409
    assert client.delete(url).is_success
    assert client.get("/api/runs/" + row["id"]).status_code == 404
    assert client.get("/api/usage").json()["total"]["external"] == 0


def test_oversized_expansions_and_duplicate_json_keys():
    from fastapi import HTTPException

    with pytest.raises(HTTPException, match="过长"):
        catalog.render("{{内容}}" * 1000, {"内容": "示" * 90000})
    with pytest.raises(HTTPException, match="重复字段"):
        local.run_native("json", '{"a":1,"a":2}', {"格式": "压缩"})
    with pytest.raises(HTTPException, match="过长"):
        local.run_native("json", "[" * 250 + "0," * 1000 + "0" + "]" * 250, {"格式": "缩进 4 格"})
