"""Local lexical retrieval over immutable document text, with code-point offsets."""

import math
import re
from collections import Counter
from dataclasses import dataclass

from fastapi import HTTPException

from .models import Document
from .schemas import Excerpt

SPAN = 480
MAX_HITS = 8
HAN = re.compile("[\u3400-\u9fff]+")
WORDS = re.compile("[a-z0-9]+(?:[-_.][a-z0-9]+)*")
STOP = set(
    [
        "什么",
        "哪些",
        "哪个",
        "如何",
        "告诉",
        "多少",
        "谁来",
        "怎么",
        "时候",
        "为什么",
        "请问",
        "一下",
        "关于",
        "这个",
        "是否",
        "可以",
        "the",
        "is",
        "for",
        "in",
        "a",
        "what",
        "who",
        "when",
        "and",
        "to",
    ]
)


def terms(text: str):
    lower = text.casefold()
    tokens = WORDS.findall(lower)
    for word in HAN.findall(lower):
        if len(word) == 1:
            tokens.append(word)
        else:
            tokens.extend(word[i : i + 2] for i in range(len(word) - 1))
    return [t for t in tokens if t not in STOP and (len(t) > 1 or t.isdigit())]


def passages(text: str):
    """Break at newlines so an unrelated paragraph cannot be silently joined to a hit."""
    start = 0
    while start < len(text):
        while start < len(text) and text[start].isspace():
            start += 1
        if start >= len(text):
            break
        end = min(len(text), start + SPAN)
        # Never merge different paragraphs, even in very long documents.
        first_break = min(
            (p for p in (text.find("\n", start, end), text.find("\r", start, end)) if p >= 0), default=-1
        )
        if first_break != -1:
            end = first_break
        elif end < len(text):
            boundary = max(
                text.rfind(c, start + SPAN // 2, end) for c in ("\n", "。", "！", "？", ". ", "; ")
            )
            if boundary >= 0:
                end = boundary + 1
        segment = text[start:end].rstrip()
        if segment:
            yield start, start + len(segment), segment
        # Do not split a search phrase at an arbitrary hard length limit.
        start = end - 32 if end < len(text) and end - start == SPAN else end


@dataclass
class Candidate:
    item: Document
    start: int
    end: int
    text: str
    counts: Counter
    length: int


def retrieve(documents: list[Document], question: str):
    wanted = set(terms(question))
    if not wanted:
        wanted = {c for c in question.lower() if c.isalnum() and c not in "的是在了我吗呢谁和"}
    if not wanted:
        return []
    singles = {t for t in wanted if len(t) == 1}
    candidates = []
    document_frequency = Counter()
    total = 0
    length_sum = 0
    # BM25 over short passages. Store counts for query terms only.
    seen = set()
    for item in documents:
        for start, end, text in passages(item.text):
            # Meeting notes may contain the same sentence as both a bullet and a task.
            key = (item.id, re.sub(r"^[-*+] +(?:\[[ xX]\] +)?", "", text))
            if key in seen:
                continue
            seen.add(key)
            tokens = terms(text)
            counts = Counter(t for t in tokens if t in wanted)
            for t in singles.intersection(text.lower()):
                if not counts[t]:
                    count = text.lower().count(t)
                    if count:
                        counts[t] = count
            length = max(1, len(tokens))
            total += 1
            length_sum += length
            if counts:
                document_frequency.update(counts.keys())
                candidates.append(Candidate(item, start, end, text, counts, length))
    if not candidates:
        return []
    avg = length_sum / total

    def score(c: Candidate):
        length_norm = 1.2 * (0.25 + 0.75 * c.length / avg)
        value = 0.0
        for term, n in c.counts.items():
            frequency = document_frequency[term]
            weight = math.log(1 + (total - frequency + 0.5) / (frequency + 0.5))
            value += weight * n * 2.2 / (n + length_norm)
        return value

    hits = sorted(candidates, key=score, reverse=True)[:MAX_HITS]
    return [
        {"file_id": c.item.id, "name": c.item.name, "start": c.start, "end": c.end, "text": c.text}
        for c in hits
    ]


def evidence(documents: list[Document], refs: list[dict], excerpts: list[Excerpt]) -> str:
    by_id = {d.id: (d, ref) for d, ref in zip(documents, refs, strict=True)}
    if set(by_id) != {x.file_id for x in excerpts}:
        raise HTTPException(422, "选段来源与附件不匹配，请重新检索。")
    parts = []
    seen = set()
    for index, quote in enumerate(excerpts, 1):
        doc, ref = by_id[quote.file_id]
        start, end = quote.start, quote.end
        tag = (doc.id, start, end)
        if end > len(doc.text) or not 0 < end - start <= SPAN or tag in seen:
            raise HTTPException(422, "选段位置无效，请重新检索。")
        seen.add(tag)
        ref.setdefault("excerpts", []).append({"index": index, "start": start, "end": end})
        parts.append(f"[{index}] {doc.name}\n{doc.text[start:end]}")
    return "\n\n".join(parts)
