"""Render a constrained Markdown subset to editable DOCX without loading external resources."""

import io
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from markdown_it import MarkdownIt
from markdown_it.token import Token

MAX_CELLS = 2400
TOO_LARGE = "Word 格式过于复杂，请拆分内容或使用 Markdown 下载。"
TASK = re.compile(r"^\[([xX ])\]\s+")


class WordLimit(ValueError):
    """An actionable export limit that can be shown to the user."""


def element(tag, **attrs):
    node = OxmlElement("w:" + tag)
    for key, value in attrs.items():
        node.set(qn("w:" + key), value)
    return node


def new_document(name):
    doc = Document()
    section = doc.sections[0]
    section.page_height, section.page_width = Mm(297), Mm(210)
    section.left_margin = section.right_margin = Mm(24)
    section.top_margin = section.bottom_margin = Mm(22)
    doc.core_properties.title = name
    doc.core_properties.author = ""
    doc.core_properties.comments = ""
    for index in range(7):
        style = doc.styles["Heading " + str(index) if index else "Normal"]
        style.font.name = "Calibri"
        style.font.size = Pt([11, 21, 17, 14, 13, 12, 11][index])
        style.font.color.rgb = RGBColor.from_string("1E4296" if index else "24334B")
        style.element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
        style.paragraph_format.line_spacing = 1.3
        style.paragraph_format.space_after = Pt(7)
        if index:
            style.paragraph_format.keep_with_next = True
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer._p.append(element("fldSimple", instr="PAGE"))
    return doc


def inline(paragraph, token: Token, *, header=False, checkbox=False):
    styles = set()
    link = ""
    for index, child in enumerate(token.children or []):
        kind = child.type
        content = child.content
        if kind == "link_open":
            link = child.attrGet("href") or ""
            continue
        if kind == "link_close":
            if link.startswith(("http://", "https://")) and not paragraph.text.endswith(link):
                paragraph.add_run(" (" + link + ")")
            link = ""
            continue
        if kind.endswith("_open"):
            styles.add(kind.removesuffix("_open"))
            continue
        if kind.endswith("_close"):
            styles.discard(kind.removesuffix("_close"))
            continue
        if kind in ("hardbreak", "softbreak"):
            paragraph.add_run().add_break()
            continue
        if kind == "image":
            content = "［图片 · " + (content or "外部资源") + "］"
        if checkbox and index == 0:
            content = TASK.sub(lambda m: "☐ " if m[1] == " " else "☑ ", content)
        if not content:
            continue
        part = paragraph.add_run(content)
        if "strong" in styles or header:
            part.bold = True
        if "em" in styles:
            part.italic = True
        if "s" in styles:
            part.font.strike = True
        if kind == "code_inline":
            part.font.name = "Consolas"
            part.font.color.rgb = RGBColor.from_string("294F9B")


def table(doc, tokens):
    rows = []
    align = None
    for token in tokens:
        if token.type == "tr_open":
            rows.append([])
        elif token.type in ("th_open", "td_open"):
            align = {
                "text-align:right": WD_ALIGN_PARAGRAPH.RIGHT,
                "text-align:center": WD_ALIGN_PARAGRAPH.CENTER,
            }.get(token.attrGet("style"))
        elif token.type == "inline":
            rows[-1].append((token, align))
    if not rows or not rows[0]:
        return
    if len(rows[0]) > 24 or len(rows) * len(rows[0]) > MAX_CELLS:
        raise WordLimit(TOO_LARGE)
    obj = doc.add_table(rows=len(rows), cols=len(rows[0]))
    obj.style = "Table Grid"
    for i, (row, values) in enumerate(zip(obj.rows, rows, strict=True)):
        if i == 0:
            row._tr.get_or_add_trPr().append(element("tblHeader", val="1"))
        for cell, (value, align) in zip(row.cells, values, strict=True):
            if i == 0 or i % 2 == 0:
                cell._tc.get_or_add_tcPr().append(element("shd", fill="E3EDFF" if i == 0 else "F5F8FE"))
            paragraph = cell.paragraphs[0]
            paragraph.alignment = align
            paragraph.paragraph_format.space_before = Pt(4)
            paragraph.paragraph_format.space_after = Pt(4)
            inline(paragraph, value, header=i == 0)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def markdown(doc, text):
    parser = MarkdownIt("commonmark", {"html": False, "maxNesting": 24}).enable(
        ["table", "strikethrough"]
    )
    tokens = parser.parse(text)
    if (
        sum(1 + len(t.children or []) for t in tokens) > 50000
        or sum(t.type in ("td_open", "th_open") for t in tokens) > MAX_CELLS
    ):
        raise WordLimit(TOO_LARGE)
    heading = 0
    quote_depth = 0
    lists = []
    item = False
    blocks = iter(tokens)
    for token in blocks:
        match token.type:
            case "heading_open":
                heading = int(token.tag[1:])
            case "heading_close":
                heading = 0
            case "blockquote_open":
                quote_depth += 1
            case "blockquote_close":
                quote_depth -= 1
            case "ordered_list_open":
                lists.append(int(token.attrGet("start") or 1))
            case "bullet_list_open":
                lists.append(None)
            case "ordered_list_close" | "bullet_list_close":
                lists.pop()
            case "list_item_open":
                item = True
            case "list_item_close":
                item = False
            case "fence" | "code_block":
                paragraph = doc.add_paragraph()
                paragraph._p.get_or_add_pPr().append(element("shd", fill="F1F5F9"))
                paragraph.paragraph_format.left_indent = Mm(4)
                run = paragraph.add_run(token.content.removesuffix("\n"))
                run.font.name = "Consolas"
                run.font.size = Pt(10)
            case "hr":
                paragraph = doc.add_paragraph()
                border = element("pBdr")
                border.append(element("bottom", val="single", sz="6", color="D1DDF2"))
                paragraph._p.get_or_add_pPr().append(border)
            case "table_open":
                cells = []
                for node in blocks:
                    if node.type == "table_close":
                        break
                    cells.append(node)
                table(doc, cells)
            case "inline":
                task = bool(item and TASK.match(token.content))
                if heading:
                    paragraph = doc.add_heading(level=heading)
                elif item and lists and lists[-1] is None and not task:
                    paragraph = doc.add_paragraph(style="List Bullet")
                else:
                    paragraph = doc.add_paragraph(style="Quote" if quote_depth else "Normal")
                if lists:
                    paragraph.paragraph_format.left_indent = Mm(6 * len(lists))
                    if item and lists[-1] is not None:
                        paragraph.add_run(f"{lists[-1]}. ")
                        lists[-1] += 1
                inline(paragraph, token, checkbox=task)
                item = False


def render(name: str, text: str, plain: bool = False) -> bytes:
    if len(text.splitlines()) > 10_000:
        raise WordLimit("行数超过 Word 导出限制，请使用 Markdown 格式。")
    clean = re.sub("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", text)
    doc = new_document(re.sub("[\x00-\x1f\ufffe\uffff]", "", name))
    if plain:
        doc.add_paragraph(clean)
    else:
        markdown(doc, clean)
    result = io.BytesIO()
    doc.save(result)
    return result.getvalue()
