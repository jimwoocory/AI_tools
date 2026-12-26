"""First-party tool definitions and the same safe placeholder syntax used by custom tools."""

import re

from fastapi import HTTPException

VARIABLE = re.compile(r"\{\{\s*([^{}\n]{1,32}?)\s*\}\}")


def variables(template: str) -> list[str]:
    scrubbed = VARIABLE.sub("", template)
    names = [v.strip() for v in VARIABLE.findall(template)]
    if "{{" in scrubbed or "}}" in scrubbed or "" in names or len(set(names)) > 9:
        raise HTTPException(422, "请检查变量，每个名称为 1–32 个字符，最多使用 9 个不同的变量。")
    return list(dict.fromkeys(names))


def render(template: str, values: dict[str, str]) -> str:
    # Replace captured placeholders once. Input strings are never evaluated as templates.
    length = len(template)

    def replace(match):
        nonlocal length
        value = values[match[1].strip()]
        length += len(value) - len(match[0])
        if length > 160_000:
            raise HTTPException(422, "模板展开后过长，请减少重复变量。")
        return value

    return VARIABLE.sub(replace, template)


def choice(name: str, *options: str) -> dict:
    return {"name": name, "options": list(options)}


def tool(key, name, description, category, template, placeholder, example, *fields, mode="ai"):
    return {
        "id": key,
        "name": name,
        "description": description,
        "category": category,
        "template": template,
        "fields": list(fields),
        "placeholder": placeholder,
        "example": example,
        "mode": mode,
        "version": 1,
        "builtin": True,
    }


NOTES = (
    "产品组周会记录\n本周完成了阅读器的暗色模式，内测用户希望能调整行间距。"
    "团队决定先优化移动端排版，再增加字体选项。\n"
    "林晨负责在周三前提交移动端设计稿。小余需要周五前邀请 8 位读者测试。"
    "书签同步的具体上线日期尚未确定。"
)
TEXT = (
    "我觉得我们可以在下周的时候，进行一次关于这个项目进度情况的讨论，"
    "然后大家一起看一下有没有什么问题需要解决。"
)
TOOLS = [
    tool(
        "polish",
        "文本润色",
        "优化表达与行文风格",
        "写作",
        "在不增添事实的前提下，用{{风格}}的风格润色下文。只输出修改后的文字。\n\n{{内容}}",
        "粘贴想要润色的文字…",
        TEXT,
        choice("风格", "简洁自然", "正式专业", "轻松口语", "生动细腻"),
    ),
    tool(
        "translate",
        "智能翻译",
        "多语言互译与对照",
        "翻译",
        "将下文准确翻译成{{目标语言}}，保留术语和格式。输出方式为{{输出方式}}。\n\n{{内容}}",
        "输入要翻译的文字，自动识别原语言…",
        "Hello, welcome to the island!",
        choice("目标语言", "简体中文", "英语", "日语", "韩语", "法语", "德语", "西班牙语", "繁体中文"),
        choice("输出方式", "仅译文", "双语对照"),
    ),
    tool(
        "summary",
        "文档总结",
        "快速梳理文档重点",
        "文档",
        "阅读提供的内容，按{{格式}}总结关键事实、结论与尚未解决的问题，无依据请注明。\n\n{{内容}}",
        "上传一份文档，或直接粘贴正文…",
        NOTES,
        choice("格式", "要点列表", "简短摘要", "详细大纲"),
    ),
    tool(
        "write",
        "写作助手",
        "从灵感到完整文章",
        "写作",
        "根据以下主题与要求，写一篇{{篇幅}}的{{文体}}。标题具体，结构清晰，不捏造数据。\n\n{{内容}}",
        "描述主题、读者和写作要求…",
        "给忙碌的上班族写一篇如何养成睡前阅读习惯的文章",
        choice("文体", "博客文章", "社交媒体文案", "产品介绍", "演讲稿", "短视频脚本"),
        choice("篇幅", "约 500 字", "约 200 字", "约 1000 字", "约 2000 字"),
    ),
    tool(
        "meeting",
        "会议纪要",
        "整理决议与待办事项",
        "办公",
        "整理会议记录，依次列出议题、决定、待办（负责人、时间）、未决事项。不要杜撰缺失信息。\n\n{{内容}}",
        "粘贴会议记录或上传文字稿…",
        NOTES,
    ),
    tool(
        "code",
        "代码助手",
        "解释与优化代码",
        "开发",
        "请为以下代码做{{任务}}，说明依据与注意事项，代码使用带语言标记的 Markdown 代码块。\n\n{{内容}}",
        "粘贴代码片段和想解决的问题…",
        "def unique(items):\n    return list(dict.fromkeys(items))",
        choice("任务", "逐步解释", "排查错误", "性能优化", "编写测试"),
    ),
    tool(
        "extract",
        "提取要点",
        "提炼关键信息",
        "文档",
        "从原文提取不超过{{条数}}条重要信息，分条列出，保留关键数字、人名和时间。\n\n{{内容}}",
        "粘贴需要提炼的信息…",
        NOTES,
        choice("条数", "5", "3", "8", "10"),
    ),
    tool(
        "email",
        "邮件撰写",
        "起草专业邮件",
        "办公",
        "根据需求写一封{{语气}}的邮件，包含主题、称呼、正文和落款。不确定的信息保留占位符。\n\n{{内容}}",
        "描述收件人、邮件目的和要点…",
        "邀请设计小组参加周五下午两点的原型评审会，请提前阅读附件。",
        choice("语气", "礼貌专业", "简洁直接", "亲切友好"),
    ),
    tool(
        "title",
        "标题生成",
        "为文章构思多种标题",
        "写作",
        "为下文生成 5 个角度不同的中文标题，避免夸张表述。\n\n{{内容}}",
        "输入文章内容或主题…",
        "城市里的周末徒步路线",
    ),
    tool(
        "todo",
        "待办提取",
        "把记录变成任务清单",
        "办公",
        "仅根据下文，把确定的任务输出为 Markdown 待办列表，保留时间与负责人。\n\n{{内容}}",
        "粘贴聊天记录、笔记或工作安排…",
        NOTES,
    ),
    tool(
        "qa",
        "文档问答",
        "结合原文回答问题",
        "文档",
        "根据文档回答「{{问题}}」。标注依据，若不能从原文回答请说明。\n\n{{内容}}",
        "上传文档或粘贴内容，然后填写问题…",
        NOTES,
        {"name": "问题", "options": []},
    ),
    tool(
        "json",
        "JSON 格式化",
        "校验、格式化与压缩",
        "开发",
        "{{内容}}",
        "输入 JSON 数据…",
        '{"name":"云屿","items":[1,2,3],"ready":true}',
        choice("格式", "缩进 2 格", "缩进 4 格", "压缩"),
        mode="local",
    ),
    tool(
        "count",
        "字数统计",
        "统计字符、单词与段落",
        "文本",
        "{{内容}}",
        "输入要统计的文本，或选择文件…",
        NOTES,
        mode="local",
    ),
    tool(
        "clean",
        "文本清理",
        "整理空白与重复行",
        "文本",
        "{{内容}}",
        "粘贴需要清理的文字…",
        "灵感笔记   \n  第一项\n\n第一项\n  第二项",
        choice("操作", "整理多余空白", "移除空行", "去除重复行"),
        mode="local",
    ),
]
BUILTINS = {item["id"]: item for item in TOOLS}


def custom(record):
    return {
        "id": record.id,
        "name": record.name,
        "description": record.description,
        "template": record.template,
        "fields": record.fields,
        "category": "自定义",
        "version": record.version,
        "builtin": False,
        "mode": "ai",
        "placeholder": "输入主要内容，或选择文件…",
        "example": "",
    }


def validate_fields(spec: dict, params: dict[str, str]):
    fields = spec["fields"]
    if set(params) != {f["name"] for f in fields}:
        raise HTTPException(422, "工具参数已变化，请重新打开工具。")
    for f in fields:
        v = params[f["name"]]
        if not v.strip() or len(v) > 2000 or (f["options"] and v not in f["options"]):
            raise HTTPException(422, f"请正确填写「{f['name']}」。")
