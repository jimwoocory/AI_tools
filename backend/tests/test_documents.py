import io
import json
from zipfile import ZipFile

import pytest
from conftest import run
from docx import Document
from pypdf import PdfWriter
from reportlab.pdfgen.canvas import Canvas

from app.config import MAX_FILE_SIZE, MAX_TEXT
from app.models import uid


def upload(c, name, data):
    return c.post("/api/documents", files={"file": (name, data)})


def test_word_table_file_flow_and_export(client):
    raw = io.BytesIO()
    doc = Document()
    doc.add_heading("工作计划")
    doc.add_paragraph("小余周五前提交文档。")
    table = doc.add_table(rows=1, cols=1)
    table.rows[0].cells[0].text = "确定的日期"
    doc.save(raw)
    data = raw.getvalue()
    response = upload(client, "测试文档.docx", data)
    assert response.status_code == 200, response.text
    item = response.json()
    assert "text" not in item and item["size"] == len(data)
    path = "/api/documents/" + item["id"]
    body = client.get(path).json()["text"]
    assert "小余" in body and "确定的日期" in body
    assert client.get(path + "/download").content == data
    result = run(client, tool_id="meeting", file_ids=[item["id"]])
    assert "- [ ] 小余周五前提交文档。" in result["output"]
    params = {"text": result["output"], "name": "会议纪要", "source_id": result["id"]}
    saved = client.post("/api/documents/draft", json=params).json()
    assert saved["source_id"] == result["id"] and saved["name"] == "会议纪要.md"
    export = client.post("/api/export/docx", json=params)
    assert export.is_success
    word = Document(io.BytesIO(export.content))
    assert any("小余" in p.text for p in word.paragraphs)
    with ZipFile(io.BytesIO(client.get("/api/export").content)) as z:
        docs = [json.loads(line) for line in z.read("documents.jsonl").splitlines()]
        assert len(docs) == 2 and z.read("files/" + item["id"] + "/测试文档.docx") == data
        assert z.read("files/" + saved["id"] + "/会议纪要.md").decode() == result["output"]


def test_pdf(client):
    raw = io.BytesIO()
    pdf = Canvas(raw)
    pdf.drawString(40, 700, "A useful idea")
    pdf.showPage()
    pdf.drawString(40, 700, "We should read today.")
    pdf.save()
    item = upload(client, "example.PDF", raw.getvalue()).json()
    extracted = client.get("/api/documents/" + item["id"]).json()["text"]
    assert "A useful idea" in extracted and "We should read today." in extracted


def test_encrypted_pdf(client):
    raw = io.BytesIO()
    pdf = PdfWriter()
    pdf.add_blank_page(width=400, height=240)
    pdf.encrypt("fixture")
    pdf.write(raw)
    r = upload(client, "locked.pdf", raw.getvalue())
    assert r.status_code == 422 and "加密" in r.text


@pytest.mark.parametrize(
    "suffix,text,code",
    [
        ("bin", b"test", 415),
        ("md", b"\x00hello", 422),
        ("docx", b"not word", 422),
        ("pdf", b"not pdf", 422),
        ("txt", b"\n   ", 422),
        ("txt", b"a" * (MAX_TEXT + 1), 422),
        ("txt", b"X" * (MAX_FILE_SIZE + 1), 413),
    ],
)
def test_bad_files(client, suffix, text, code):
    assert upload(client, "x." + suffix, text).status_code == code
    assert not client.get("/api/workspace").json()["documents"]


@pytest.mark.parametrize("encoding", ["gb18030", "utf-8-sig"])
def test_text_local_encoding_and_safe_name(client, encoding):
    body = "这是需要统计的文本。"
    item = upload(client, "../../外部文档.txt", body.encode(encoding)).json()
    assert "/" not in item["name"] and item["chars"] == len(body)
    row = run(client, tool_id="count", file_ids=[item["id"]])
    assert "| 汉字 | 9 |" in row["output"]


@pytest.mark.parametrize("name", ["x" * 200 + ".md", "调研😀" * 60 + ".TXT"])
def test_long_names_keep_the_extension_and_fit_zip_download(client, name):
    response = upload(client, name, b"text")
    assert response.is_success
    saved = response.json()["name"]
    assert len(saved) <= 140 and len(saved.encode("utf-8")) <= 240
    assert saved.endswith(name[name.rfind(".") :])
    assert "\ufffd" not in saved


def test_missing_duplicates_and_large_context(client):
    info = upload(client, "large.txt", "a" * 95000).json()
    for ids, status in [([info["id"], info["id"]], 422), (["missing"], 404), ([info["id"]], 422)]:
        result = client.post("/api/runs", json={"id": uid(), "file_ids": ids})
        assert result.status_code == status
    assert "95000" in run(client, tool_id="count", file_ids=[info["id"]])["output"]


def test_search_matches_body_and_name_without_exposing_full_text(client):
    a = upload(
        client, "开发记录.txt", "内文不应整段返回。" * 60 + "本周完成 50%_Approved，周三发布。"
    ).json()
    b = upload(client, "周三计划.md", "仅在文件名中匹配").json()
    c = run(client, tool_id="count", text="周三开会")
    client.post("/api/documents/draft", json={"name": "结果", "text": "周三交付", "source_id": c["id"]})

    def search(q, **params):
        return client.get("/api/documents/search", params={"q": q, **params}).json()

    hits = search("周三")
    assert hits["total"] == 3 and hits["items"][0]["id"] == b["id"]
    assert hits["items"][0]["excerpt"] == ""
    assert search("周三", scope="saved")["total"] == 1
    assert search("周三", scope="uploaded")["total"] == 2
    assert search("周三", limit=1, offset=1)["items"] == hits["items"][1:2]
    [hit] = search("50%_approved")["items"]
    assert hit["id"] == a["id"] and "周三" in hit["excerpt"]
    assert "text" not in hit and len(hit["excerpt"]) < 100
    assert search("___")["total"] == 0
    client.delete("/api/documents/" + a["id"])
    assert search("50%_approved")["total"] == 0


def test_export_word_native_lists_table_and_safe_external_content(client):
    source = """# 周报

**重点** 与 *注释* 和 ~~过期~~。

- [ ] 明天复核
- [x] 已完成
- 这是普通项目

| 项目 | 数量 |
| --- | ---: |
| 计划 | 3 |
| **完成** | 1 |

~~~python
print('hello')
~~~

[说明](https://example.invalid/doc) ![外部图片](https://example.invalid/image.png)
"""
    res = client.post("/api/export/docx", json={"name": "周报", "text": source})
    assert res.status_code == 200
    document = Document(io.BytesIO(res.content))
    paragraphs = document.paragraphs
    assert document.core_properties.title == "周报"
    assert paragraphs[0].style.name == "Heading 1" and paragraphs[0].text == "周报"
    assert any(r.bold for r in paragraphs[1].runs) and any(r.italic for r in paragraphs[1].runs)
    assert any(r.font.strike for r in paragraphs[1].runs)
    assert paragraphs[2].text == "☐ 明天复核" and paragraphs[3].text == "☑ 已完成"
    assert paragraphs[4].style.name == "List Bullet"
    assert len(document.tables) == 1
    table = document.tables[0]
    assert table.cell(2, 0).text == "完成" and table.cell(2, 1).text == "1"
    assert table.cell(2, 0).paragraphs[0].runs[0].bold
    assert any(p.text == "print('hello')" for p in paragraphs)
    assert all(not rel.is_external for rel in document.part.rels.values())
    assert not document.inline_shapes
    assert "说明 (https://example.invalid/doc)" in paragraphs[-1].text
    assert "外部图片" in paragraphs[-1].text


def test_word_preserves_plain_text_and_rejects_giant_tables(client):
    original = "# 不是标题\n- **不改变**\n缩进    四格"
    response = client.post("/api/export/docx", json={"name": "纯文本", "text": original, "plain": True})
    assert Document(io.BytesIO(response.content)).paragraphs[0].text == original
    for text in ("a\n" * 10001, "|A|B|\n|---|---|\n" + "|1|2|\n" * 1201):
        res = client.post("/api/export/docx", json={"name": "测试", "text": text})
        assert res.status_code == 422 and "Word" in res.json()["detail"]
