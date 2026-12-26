"""Deterministic utilities & clearly labelled offline previews. No external requests."""

import json
import re
from collections import Counter

from fastapi import HTTPException


def run_native(key: str, text: str, params: dict) -> str:
    if key == "json":

        def invalid_number(_):
            raise ValueError

        def unique_fields(pairs):
            result = dict(pairs)
            if len(result) != len(pairs):
                raise HTTPException(422, "JSON 对象中存在重复字段，请先修改以避免丢失数据。")
            return result

        try:
            obj = json.loads(text, parse_constant=invalid_number, object_pairs_hook=unique_fields)
            indent = {"缩进 2 格": 2, "缩进 4 格": 4}.get(params["格式"])
            encoder = json.JSONEncoder(
                ensure_ascii=False,
                indent=indent,
                separators=None if indent else (",", ":"),
                allow_nan=False,
            )
            length = 0
            parts = []
            for part in encoder.iterencode(obj):
                length += len(part)
                if length > 300_000:
                    raise HTTPException(422, "格式化后文本过长，请减少嵌套层级或选择压缩。")
                parts.append(part)
            result = "".join(parts)
            result.encode("utf-8")
        except json.JSONDecodeError as err:
            raise HTTPException(422, f"JSON 格式错误，第 {err.lineno} 行第 {err.colno} 列。") from None
        except (ValueError, RecursionError, UnicodeError):
            raise HTTPException(422, "无法格式化，请检查数字、字符编码或嵌套层级。") from None
        return result
    if key == "count":
        metrics = (
            ("字符（含空白）", len(text)),
            ("字符（不含空白）", len(re.sub(r"\s", "", text))),
            ("汉字", len(re.findall(r"[\u3400-\u4dbf\u4e00-\u9fff]", text))),
            ("英文单词", len(re.findall(r"[A-Za-z]+(?:['’-][A-Za-z]+)*", text))),
            ("数字字符", len(re.findall(r"\d", text))),
            ("行数", len(text.splitlines())),
            ("非空段落", len([x for x in re.split(r"\n\s*\n", text) if x.strip()])),
        )
        return "| 统计项 | 数量 |\n| --- | ---: |\n" + "\n".join(f"| {k} | {v} |" for k, v in metrics)
    lines = [line.strip() for line in text.splitlines()]
    match params["操作"]:
        case "整理多余空白":
            return re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", "\n".join(lines))).strip()
        case "移除空行":
            return "\n".join(line for line in lines if line)
        case _:
            return "\n".join(dict.fromkeys(lines)).strip()


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[。！？；!?])|(?<=\.)\s+|\n+", text)
    return list(dict.fromkeys(s.strip()[:450] for s in parts if s.strip()))


def _terms(line: str):
    en = re.findall("[a-zA-Z]{3,}", line.lower())
    zh = re.findall("[一-鿿]+", line)
    return set(en + [word[i : i + 2] for word in zh for i in range(len(word) - 1)])


def _important(lines: list[str], count: int, query: str = ""):
    if not lines:
        return []
    terms = [_terms(x) for x in lines]
    frequency = Counter(t for ts in terms for t in ts)
    target = _terms(query)

    def score(i):
        ts = terms[i]
        if target:
            return len(target & ts)
        return sum(min(5, frequency[t]) for t in ts) / max(1, len(ts)) ** 0.65 + (
            2 if re.search("决定|计划|负责|需要|结论|建议|[0-9]", lines[i]) else 0
        )

    ranked = sorted(range(len(lines)), key=score, reverse=True)
    return [lines[i] for i in sorted(ranked[:count]) if not target or score(i)]


def _bullets(lines):
    return "\n".join("- " + line for line in lines)


def _translation(text, params):
    # A small fixture is preferable to presenting fabricated translations as authentic ones.
    sample = {
        "简体中文": "你好，欢迎来到这座小岛！",
        "英语": "Hello, welcome to the island!",
        "日语": "こんにちは、島へようこそ！",
        "韩语": "안녕하세요, 섬에 오신 것을 환영합니다!",
        "法语": "Bonjour, bienvenue sur l’île !",
        "德语": "Hallo, willkommen auf der Insel!",
        "西班牙语": "¡Hola, te damos la bienvenida a la isla!",
        "繁体中文": "你好，歡迎來到這座小島！",
    }
    if text.strip() not in sample.values():
        return (
            "本地演示只支持示例句的翻译。请点「填入示例」试用，"
            "或在「模型管理」中连接实际模型来翻译自己的内容。"
        )
    translated = sample[params["目标语言"]]
    return (text + "\n\n" if params["输出方式"] == "双语对照" else "") + translated


def preview(key: str | None, text: str, params: dict, *, prompt="", question="", has_files=False) -> str:
    """Useful local transformations, without pretending there is a language model."""
    if key == "translate":
        return _translation(text, params)
    lines = _sentences(text)
    if key == "qa" or (
        key is None and has_files and question and not re.search("总结|概要|摘要|概括|提炼", question)
    ):
        relevant = _important(lines, 3, params.get("问题", question))
        if relevant:
            return (
                "### 与问题相关的原文\n\n"
                + _bullets(relevant)
                + "\n\n本地演示按关键词检索，未进行语义推理。"
            )
        return "没有匹配到问题中的关键词。请使用文档中的词语提问，或切换到真实模型。"
    if key in ("summary", "extract") or (key is None and has_files):
        top = _important(lines, int(params.get("条数", 5)))
        if params.get("格式") == "简短摘要":
            return " ".join(top[:3])
        if params.get("格式") == "详细大纲":
            return "\n\n".join(f"### {i}. {s[:16]}\n\n{s}" for i, s in enumerate(top, 1))
        return "### 原文要点\n\n" + _bullets(top)
    if key in ("meeting", "todo"):
        todos = [
            s
            for s in lines
            if re.search(
                "负责|需要|待办|安排|跟进|务必|请|TODO|需在|前提交|前完成|前交付|前发[送布]|前邀请", s
            )
        ][:15]
        tasks = "\n".join("- [ ] " + task for task in todos) or "未检测到明确待办。"
        if key == "todo":
            return tasks
        decisions = [s for s in lines if re.search("决定|确认|通过|同意|结论", s)][:8]
        open_items = [s for s in lines if re.search("未定|尚未|待定|待确认|问题|未解决", s)][:8]
        return (
            f"### 会议要点\n{_bullets(_important(lines, 3))}\n\n### 决议\n"
            f"{_bullets(decisions) or '未检测到明确决议。'}\n\n### 待办事项\n{tasks}\n\n"
            f"### 未决事项\n{_bullets(open_items) or '未检测到未决事项。'}"
        )
    if key == "polish":
        out = re.sub("我觉得|的情况|的时候|然后|一下|其实|这个|那个", "", text)
        out = re.sub(r"进行一次关于([^，。]{1,50})的讨论", r"讨论\1", out)
        out = out.replace("进度情况", "进度").replace(
            "大家一起看有没有什么问题需要解决", "一起梳理待解决的问题"
        )
        out = re.sub(r"([，。！？])\1+", r"\1", out).strip()
        return out if out and out != text else "本地规则未找到可精简的词句。切换真实模型可按风格改写。"
    if key == "email":
        return f"**主题：{text[:26]}**\n\n您好，\n\n{text[:2000]}\n\n如有疑问，欢迎随时与我联系。感谢您的时间！\n\n祝好，\n\n[署名]"
    if key == "title":
        topic = lines[0][:35].rstrip("。！")
        return _bullets(
            [
                topic,
                f"第一次尝试{topic}，从哪里开始？",
                f"关于{topic}的三个常见问题",
                f"{topic}：准备、实践与复盘",
                f"换个角度看{topic}",
            ]
        )
    if key == "write":
        return (
            f"# {text[:40]}\n\n**{params['文体']} · {params['篇幅']} · 写作提纲**\n\n"
            "1. 开场：用一个读者熟悉的场景引出主题。\n"
            "2. 正文：结合下面的素材展开，给出做法和例子。\n"
            "3. 结尾：用一个读者今天就能完成的行动收束。\n\n### 素材\n" + _bullets(_important(lines, 4))
        )
    if key == "code":
        definitions = re.findall(r"\b(?:def|class|function|const|let)\s+([\w$]+)", text)
        return (
            f"### 代码概览\n\n共 {len(text.splitlines())} 行，{len(text)} 个字符。\n\n"
            f"检测到的声明：{', '.join(definitions[:16]) or '无'}。\n\n未执行代码。切换真实模型可进行{params['任务']}。"
        )
    if key:
        return (
            "### 工具提示词预览\n\n变量已填入。切换到已连接的模型后可以执行这条提示词。\n\n"
            + prompt[:8000]
        )
    return (
        "你好！当前使用的是**本地演示**，没有向外部模型发送数据。\n\n"
        "你可以上传文档并输入「总结这份文档」来体验要点提取，"
        "也可以在工具箱里试试字数统计、文本清理和 JSON 格式化。\n\n"
        "如需真实对话，请前往「模型管理」添加模型并在输入框下方选中它。"
    )
